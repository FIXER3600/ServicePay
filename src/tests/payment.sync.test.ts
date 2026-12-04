import test from "node:test";
import assert from "node:assert/strict";
import { Payment } from "../payments/payment.entity";
import { PaymentService } from "../payments/payment.service";
import { AppError } from "../shared/app-error";
import { ProviderError } from "../shared/provider-error";
import type { Repository } from "typeorm";
import type { PaymentProvider, QueriedPayment } from "../integrations/payment.provider";

const id = "550e8400-e29b-41d4-a716-446655440000";
function setup() {
  let row: Payment = Object.assign(new Payment(), {
    id, description: "Consultoria", amountCents: 1201, currency: "BRL", status: "PENDING",
    providerStatus: "PROCESSING", providerTradeNo: "externa", pixCode: "PIX-original",
    paymentUrl: null, lastErrorCode: null, lastSyncedAt: null, createdAt: new Date(),
  });
  let answer: QueriedPayment = { outTradeNo: id, tradeNo: "externa", providerStatus: "SUCCESS", amountCents: 1201, currency: "BRL" };
  let fail: Error | undefined;
  let beforeLock = () => {};
  let saves = 0;
  const provider: PaymentProvider = {
    async createPix() { throw new Error("Sync não pode criar pagamento"); },
    async queryPayment() { if (fail) throw fail; return answer; },
  };
  const transactionalRepository = {
    async findOne(options: { lock: { mode: string } }) {
      assert.equal(options.lock.mode, "pessimistic_write");
      beforeLock();
      return Object.assign(new Payment(), row);
    },
    async save(value: Payment) { saves++; row = Object.assign(new Payment(), value); return row; },
  };
  const repository = {
    async findOneBy() { return Object.assign(new Payment(), row); },
    manager: { async transaction(fn: (manager: unknown) => Promise<unknown>) {
      return fn({ getRepository: () => transactionalRepository });
    } },
  };
  const service = new PaymentService(repository as unknown as Repository<Payment>, provider);
  return { service, row: () => row, saves: () => saves,
    answer: (patch: Partial<QueriedPayment>) => Object.assign(answer, patch),
    fail: (error: Error) => { fail = error; }, beforeLock: (fn: () => void) => { beforeLock = fn; } };
}

test("sync confirma valor e moeda, mantém QR ausente e atualiza data", async () => {
  const t = setup();
  const result = await t.service.sync(id);
  assert.equal(result.status, "PAID");
  assert.equal(result.pix.copyPaste, "PIX-original");
  assert.ok(result.lastSyncedAt instanceof Date);
});
for (const patch of [{ amountCents: 999 }, { currency: "USD" }, { tradeNo: "outra" }, { outTradeNo: "outra" }]) {
  test(`sync rejeita divergência: ${Object.keys(patch)[0]}`, async () => {
    const t = setup(); t.answer(patch);
    await assert.rejects(t.service.sync(id), error => error instanceof AppError && error.code === "PROVIDER_DATA_MISMATCH");
    assert.equal(t.saves(), 0);
    assert.equal(t.row().status, "PENDING");
  });
}
test("timeout da consulta mantém estado e data, retornando 504", async () => {
  const t = setup(); t.fail(new ProviderError("TIMEOUT"));
  await assert.rejects(t.service.sync(id), error => error instanceof AppError && error.statusCode === 504);
  assert.equal(t.saves(), 0); assert.equal(t.row().lastSyncedAt, null);
});
test("relê estado atual dentro da transação e impede regressão", async () => {
  const t = setup(); t.answer({ providerStatus: "PROCESSING" });
  t.beforeLock(() => { t.row().status = "PAID"; t.row().providerStatus = "SUCCESS"; });
  const result = await t.service.sync(id);
  assert.equal(result.status, "PAID"); assert.equal(t.row().providerStatus, "SUCCESS");
});
test("conflito final preserva confirmação e registra motivo antes do erro", async () => {
  const t = setup(); t.row().status = "PAID"; t.answer({ providerStatus: "EXPIRED" });
  await assert.rejects(t.service.sync(id), error => error instanceof AppError && error.statusCode === 409);
  assert.equal(t.row().status, "PAID"); assert.equal(t.row().lastErrorCode, "PAYMENT_STATE_CONFLICT");
});
test("estado externo desconhecido fica registrado e exige revisão", async () => {
  const t = setup(); t.answer({ providerStatus: "REFUSE_FAILED" });
  await assert.rejects(t.service.sync(id), error => error instanceof AppError && error.statusCode === 502);
  assert.equal(t.row().status, "PENDING"); assert.equal(t.row().providerStatus, "REFUSE_FAILED");
});
test("trade_no do webhook deve corresponder à consulta antes de persistir", async () => {
  const t = setup();
  await assert.rejects(t.service.sync(id, "outra")); assert.equal(t.saves(), 0);
});
test("duas consultas iguais não duplicam efeitos de estado", async () => {
  const t = setup(); await t.service.sync(id); await t.service.sync(id);
  assert.equal(t.row().status, "PAID"); assert.equal(t.row().pixCode, "PIX-original");
});