import "reflect-metadata";
import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { createHmac } from "node:crypto";
import type { AddressInfo } from "node:net";
import { DataSource } from "typeorm";
import { AuthService } from "../auth/auth.service";
import { Payment } from "../payments/payment.entity";
import { PaymentService } from "../payments/payment.service";
import { createApp } from "../app";
import { CreatePayments1796333847071 } from "../database/migrations/1796333847071-CreatePayments";
import { AddUsersAndSessions1796400000000 } from "../database/migrations/1796400000000-AddUsersAndSessions";

const url = process.env.AUTH_TEST_DATABASE_URL;
test("PostgreSQL e HTTP: autenticação, isolamento, expiração, logout e webhook", { skip: !url }, async () => {
  assert.equal(new URL(url!).pathname, "/servicepay_auth_test");
  const db = new DataSource({ type: "postgres", url, entities: [Payment], migrations: [CreatePayments1796333847071, AddUsersAndSessions1796400000000], synchronize: false });
  await db.initialize();
  await db.runMigrations();
  const amounts = new Map<string, number>();
  let queries = 0;
  const payments = new PaymentService(db.getRepository(Payment), {
    async createPix(input) {
      amounts.set(input.outTradeNo, input.amountCents);
      return { outTradeNo: input.outTradeNo, tradeNo: "ext-" + input.outTradeNo, providerStatus: "PROCESSING", pixCode: "pix-test", paymentUrl: null };
    },
    async queryPayment(id) {
      queries++;
      return { outTradeNo: id, tradeNo: "ext-" + id, providerStatus: "SUCCESS", amountCents: amounts.get(id)!, currency: "BRL" };
    },
  });
  const config = { appId: "test-app", secret: "test-webhook-secret", toleranceSeconds: 86400 };
  const server = createApp(payments, new AuthService(db), config).listen(0, "127.0.0.1");
  await once(server, "listening");
  const base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  const send = (path: string, method = "GET", body?: unknown, token?: string, extra = {}) => fetch(base + path, {
    method, headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}), ...extra },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  try {
    assert.equal((await send('/api/payments')).status, 401);
    assert.equal((await send('/api/payments', 'POST', {})).status, 401);
    const suffix = Date.now();
    const a = { name: 'Usuário A', email: `a${suffix}@example.com`, password: 'senha-longa-de-teste' };
    const b = { ...a, name: 'Usuário B', email: `b${suffix}@example.com` };
    const reg = await send('/api/auth/register', 'POST', a); assert.equal(reg.status, 201);
    const user = await reg.json() as any; assert.equal(user.passwordHash, undefined);
    assert.equal((await send('/api/auth/register', 'POST', b)).status, 201);
    assert.equal((await send('/api/auth/register', 'POST', a)).status, 409);
    const login = { email: a.email, password: a.password };
    assert.equal((await send('/api/auth/login', 'POST', { ...login, password: 'senha-incorreta-longa' })).status, 401);
    const authA = await (await send('/api/auth/login', 'POST', login)).json() as any;
    const authB = await (await send('/api/auth/login', 'POST', { email: b.email, password: b.password })).json() as any;
    assert.ok(authA.accessToken); assert.ok(authB.accessToken);
    const [{ passwordHash }] = await db.query('SELECT "passwordHash" FROM users WHERE id=$1', [user.id]);
    assert.ok(!passwordHash.includes(a.password));
    const sessions = await db.query('SELECT "tokenHash" FROM auth_sessions');
    assert.ok(sessions.every((s: any) => s.tokenHash !== authA.accessToken));
    const payload = { description: 'Teste isolado', amountCents: 1201, customer: { name: 'Test User Name', email: 'test@example.com', document: '11032341882' } };
    const create = (token: string) => send('/api/payments', 'POST', payload, token, { 'Idempotency-Key': 'mesma-chave-entre-usuarios' });
    const one = await (await create(authA.accessToken)).json() as any;
    const again = await (await create(authA.accessToken)).json() as any;
    const two = await (await create(authB.accessToken)).json() as any;
    assert.equal(one.id, again.id); assert.notEqual(one.id, two.id);
    const list = await (await send('/api/payments', 'GET', undefined, authA.accessToken)).json() as any;
    assert.equal(list.data.length, 1); assert.equal(list.data[0].id, one.id);
    assert.equal((await send('/api/payments/' + two.id, 'GET', undefined, authA.accessToken)).status, 404);
    assert.equal((await send('/api/payments/' + two.id + '/sync', 'POST', undefined, authA.accessToken)).status, 404);
    assert.equal(queries, 0);
    const event = { app_id: config.appId, out_trade_no: one.id, trade_no: 'ext-' + one.id, trade_status: 'SUCCESS', amount: '12.01', method: 'PIX', currency: 'BRL', timestamp: String(Math.floor(Date.now()/1000)) };
    const signature = `t=${event.timestamp},v2=${createHmac('sha256', config.secret).update(JSON.stringify(event)).digest('hex')}`;
    assert.equal((await send('/api/webhooks/pagsmile', 'POST', event)).status, 401);
    for (let i = 0; i < 2; i++) {
      const response = await send('/api/webhooks/pagsmile', 'POST', event, undefined, { 'Pagsmile-Signature': signature });
      assert.equal(response.status, 200); assert.equal(await response.text(), 'success');
    }
    assert.equal((await db.getRepository(Payment).findOneByOrFail({ id: one.id })).status, 'PAID');
    assert.equal((await send('/api/auth/logout', 'POST', undefined, authA.accessToken)).status, 204);
    assert.equal((await send('/api/payments', 'GET', undefined, authA.accessToken)).status, 401);
    await db.query('UPDATE auth_sessions SET "expiresAt"=now()-interval \'1 second\'');
    assert.equal((await send('/api/payments', 'GET', undefined, authB.accessToken)).status, 401);
    const spec = await (await send('/openapi.json')).json() as any;
    assert.ok(spec.paths['/api/payments'].get.security);
    assert.ok(spec.paths['/api/auth/login']);
    assert.equal(spec.paths['/api/webhooks/pagsmile'].post.security, undefined);
  } finally {
    await new Promise<void>((resolve, reject) => server.close(e => e ? reject(e) : resolve()));
    await db.destroy();
  }
});
