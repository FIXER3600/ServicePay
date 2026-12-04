import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import type { AddressInfo } from "node:net";
import { createHmac } from "node:crypto";
import { createApp } from "../app";
import type { PaymentActions } from "../payments/payment.controller";
import type { WebhookConfig } from "../webhooks/webhook.config";
import { AppError } from "../shared/app-error";

const nativeFetch = globalThis.fetch;
const fetch: typeof globalThis.fetch = (url, options = {}) => {
  const headers = new Headers(options.headers);
  headers.set("Authorization", "Bearer " + "a".repeat(64));
  return nativeFetch(url, { ...options, headers });
};
const id = "550e8400-e29b-41d4-a716-446655440000";
const payment = { id, description: "Consultoria", amountCents: 1201, currency: "BRL", status: "PENDING",
  pix: { copyPaste: "PIX-test", paymentUrl: null }, createdAt: new Date(), lastSyncedAt: null };
const input = { description: "Consultoria", amountCents: 1201,
  customer: { name: "Test User Name", email: "test@example.com", document: "11032341882" } };
const actions: PaymentActions = {
  async list() { return { data: [payment], pagination: { page: 1, limit: 20, total: 1, totalPages: 1 } }; },
  async create() { return { httpStatus: 201, payment }; },
  async getById() { return payment; },
  async sync() { return { ...payment, status: "PAID" }; },
};
async function withServer(
  service: PaymentActions, webhook: WebhookConfig | undefined,
  run: (url: string) => Promise<void>,
) {
  const server = createApp(service, { async register() { return {}; }, async login() { return { accessToken: "test", tokenType: "Bearer", expiresAt: new Date(), user: { id: "test-user", name: "Test", email: "test@example.com" } }; }, async authenticate() { return "test-user"; }, async logout() {} }, webhook).listen(0, "127.0.0.1");
  await once(server, "listening");
  try { await run(`http://127.0.0.1:${(server.address() as AddressInfo).port}`); }
  finally { await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())); }
}

test("HTTP: criar, consultar, validar e tratar erros sem Supertest", async () => {
  let createCalls = 0;
  await withServer({ ...actions, async create() { createCalls++; return { httpStatus: 201, payment }; } }, undefined, async url => {
    const headers = { "Content-Type": "application/json", "Idempotency-Key": "aula-pix-001" };
    const created = await fetch(url + '/api/payments', { method: 'POST', headers, body: JSON.stringify(input) });
    assert.equal(created.status, 201); assert.equal(created.headers.get('Location'), '/api/payments/' + id);
    assert.equal((await fetch(url + '/api/payments/' + id)).status, 200);
    assert.equal((await fetch(url + '/api/payments/' + id + '/sync', { method: 'POST' })).status, 200);
    assert.equal((await fetch(url + '/api/payments/nao-e-uuid')).status, 422);
    assert.equal((await fetch(url + '/api/payments', { method: 'POST', headers, body: '{' })).status, 400);
    assert.equal((await fetch(url + '/api/payments', { method: 'POST', body: '{}' })).status, 415);
    assert.equal((await fetch(url + '/api/payments', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(input) })).status, 422);
    assert.equal((await fetch(url + '/api/payments', { method: 'POST', headers, body: JSON.stringify({ ...input, amountCents: -1 }) })).status, 422);
    assert.equal((await fetch(url + '/api/payments', { method: 'POST', headers, body: JSON.stringify({ text: 'x'.repeat(110000) }) })).status, 413);
    assert.equal((await fetch(url + '/nao-existe')).status, 404);
    assert.equal(createCalls, 1);
    const spec = await (await fetch(url + '/openapi.json')).json() as { paths: Record<string, unknown> };
    assert.ok(spec.paths['/api/payments/{id}/sync']);
    assert.equal(spec.paths['/api/webhooks/pagsmile'], undefined);
    assert.equal((await fetch(url + '/docs/')).status, 200);
  });
});

test("HTTP: AppError mantém o contrato e erro inesperado não vaza detalhes", async () => {
  await withServer({ ...actions, async getById() { throw new AppError(404, 'PAYMENT_NOT_FOUND', 'Cobrança não encontrada.'); } }, undefined, async url => {
    const result = await fetch(url + '/api/payments/' + id);
    assert.equal(result.status, 404);
  });
  await withServer({ ...actions, async sync() { throw new Error('SENHA_QUE_NAO_PODE_VAZAR'); } }, undefined, async url => {
    const result = await fetch(url + '/api/payments/' + id + '/sync', { method: 'POST' });
    assert.equal(result.status, 500); assert.ok(!(await result.text()).includes('SENHA_QUE_NAO_PODE_VAZAR'));
  });
});

test("webhook: assinatura, repetição, divergência e falha de sincronização", async () => {
  const config = { appId: 'app-teste', secret: 'segredo-ficticio-do-teste', toleranceSeconds: 86400 };
  let calls = 0;
  let fail = false;
  const service = { ...actions, async sync(localId: string, tradeNo?: string) {
    calls++; assert.equal(localId, id); assert.equal(tradeNo, 'externa');
    if (fail) throw new AppError(504, 'PROVIDER_QUERY_FAILED', 'Consulta indisponível.');
    return { ...payment, status: 'PAID' };
  } };
  await withServer(service, config, async url => {
    const timestamp = String(Math.floor(Date.now() / 1000));
    const event = { app_id: config.appId, out_trade_no: id, trade_no: 'externa',
      trade_status: 'SUCCESS', amount: '12.01', currency: 'BRL', method: 'PIX', timestamp };
    const body = JSON.stringify(event);
    const sign = (text: string) => `t=${timestamp},v2=${createHmac('sha256', config.secret).update(text).digest('hex')}`;
    const send = (text: string, signature = sign(text)) => fetch(url + '/api/webhooks/pagsmile', {
      method: 'POST', headers: { 'Content-Type': 'application/json', 'Pagsmile-Signature': signature }, body: text,
    });
    const first = await send(body);
    assert.equal(first.status, 200); assert.equal(await first.text(), 'success');
    assert.equal((await send(body)).status, 200); assert.equal(calls, 2);
    assert.equal((await send(body + ' ', sign(body))).status, 401); assert.equal(calls, 2);
    assert.equal((await send(JSON.stringify({ ...event, amount: '99.00' }))).status, 422); assert.equal(calls, 2);
    assert.equal((await send(JSON.stringify({ ...event, app_id: 'outro' }))).status, 422);
    fail = true;
    assert.equal((await send(body)).status, 504);
    const spec = await (await fetch(url + '/openapi.json')).json() as { paths: Record<string, unknown> };
    assert.ok(spec.paths['/api/webhooks/pagsmile']);
  });
});
