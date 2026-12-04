import test from "node:test";
import assert from "node:assert/strict";
import { QueryFailedError, type Repository } from "typeorm";
import { Payment } from "../payments/payment.entity";
import { PaymentService } from "../payments/payment.service";
import type { PaymentProvider, CreatePixRequest, CreatedPix } from "../integrations/payment.provider";
import { AppError } from "../shared/app-error";
import { ProviderError } from "../shared/provider-error";

const input = {
  description: "Consultoria", amountCents: 1201,
  customer: { name: "Test User Name", email: "test@example.com", document: "11032341882" },
};

function setup(behavior?: (request: CreatePixRequest) => Promise<CreatedPix>) {
  const rows = new Map<string, Payment>();
  let calls = 0;
  const fakeRepository = {
    metadata: { uniques: [{ name: "uq_test_key", columns: [{ propertyName: "idempotencyKey" }] }] },
    create: (data: Partial<Payment>) => Object.assign(new Payment(), data),
    async findOneBy(where: Partial<Payment>) {
      const found = [...rows.values()].find(row =>
        Object.entries(where).every(([key, value]) => row[key as keyof Payment] === value)
      );
      return found ? Object.assign(new Payment(), found) : null;
    },
    async insert(payment: Payment) {
      if ([...rows.values()].some(row => row.idempotencyKey === payment.idempotencyKey)) {
        throw new QueryFailedError("INSERT", [], Object.assign(new Error("unique"), {
          code: "23505", constraint: "uq_test_key",
        }));
      }
      rows.set(payment.id, Object.assign(new Payment(), payment, {
        createdAt: new Date(), updatedAt: new Date(),
      }));
    },
    async update(where: Partial<Payment>, patch: Partial<Payment>) {
      const row = [...rows.values()].find(row =>
        Object.entries(where).every(([key, value]) => row[key as keyof Payment] === value)
      );
      if (row) Object.assign(row, patch);
      return { affected: row ? 1 : 0 };
    },
  };
  const provider: PaymentProvider = {
    async queryPayment() { throw new Error("Este teste não usa consulta externa"); },
    async createPix(request) {
      calls++;
      // A tentativa precisa existir ANTES da chamada externa.
      assert.ok(rows.has(request.outTradeNo));
      return behavior ? behavior(request) : {
        outTradeNo: request.outTradeNo, tradeNo: "sandbox-test",
        providerStatus: "PROCESSING", pixCode: "pix-ficticio", paymentUrl: null,
      };
    },
  };
  // Conversão restrita ao teste: este objeto implementa só os métodos usados.
  const service = new PaymentService(fakeRepository as unknown as Repository<Payment>, provider);
  return { service, rows, fakeRepository, calls: () => calls };
}

test("cria, persiste e repete sem outra chamada externa", async () => {
  const t = setup();
  const first = await t.service.create(input, "chave-001");
  const again = await t.service.create(input, "chave-001");
  assert.equal(first.httpStatus, 201);
  assert.equal(first.payment.status, "PENDING");
  assert.equal(again.httpStatus, 200);
  assert.equal(again.payment.id, first.payment.id);
  assert.equal(t.calls(), 1);
  assert.equal("requestHash" in first.payment, false);
  assert.equal("idempotencyKey" in first.payment, false);
});

test("mesma chave com outro valor resulta em 409", async () => {
  const t = setup();
  await t.service.create(input, "chave-002");
  await assert.rejects(t.service.create({ ...input, amountCents: 1500 }, "chave-002"),
    error => error instanceof AppError && error.statusCode === 409);
  assert.equal(t.calls(), 1);
});

test("duas criações concorrentes usam uma referência", async () => {
  const t = setup();
  const results = await Promise.all([
    t.service.create(input, "chave-003"), t.service.create(input, "chave-003"),
  ]);
  assert.equal(results[0].payment.id, results[1].payment.id);
  assert.equal(t.calls(), 1);
  assert.equal(t.rows.size, 1);
});

test("timeout conserva a tentativa e repetir não recria", async () => {
  const t = setup(async () => { throw new ProviderError("TIMEOUT"); });
  const first = await t.service.create(input, "chave-004");
  const again = await t.service.create(input, "chave-004");
  assert.equal(first.httpStatus, 202);
  assert.equal(first.payment.status, "UNKNOWN");
  assert.equal(again.payment.id, first.payment.id);
  assert.equal(t.calls(), 1);
});

test("banco falha antes do envio: provedor não é chamado", async () => {
  const t = setup();
  t.fakeRepository.insert = async () => { throw new Error("Banco indisponível"); };
  await assert.rejects(t.service.create(input, "chave-005"), /Banco indisponível/);
  assert.equal(t.calls(), 0);
});

test("entrada inválida não cria registro nem chama provedor", async () => {
  const t = setup();
  await assert.rejects(t.service.create({ ...input, amountCents: -1 }, "chave-006"));
  assert.equal(t.rows.size, 0);
  assert.equal(t.calls(), 0);
});

test("referência divergente deixa resultado desconhecido", async () => {
  const t = setup(async () => ({
    outTradeNo: "outra-cobranca", tradeNo: "externa", providerStatus: "PROCESSING",
    pixCode: "codigo", paymentUrl: null,
  }));
  assert.equal((await t.service.create(input, "chave-007")).payment.status, "UNKNOWN");
});

test("consulta local devolve DTO e usa 404 para UUID inexistente", async () => {
  const t = setup();
  const created = await t.service.create(input, "chave-008");
  assert.equal((await t.service.getById(created.payment.id)).id, created.payment.id);
  await assert.rejects(t.service.getById("550e8400-e29b-41d4-a716-446655440000"),
    error => error instanceof AppError && error.statusCode === 404);
});

test("falha ao salvar resposta mantém a referência e não recria", async () => {
  const t = setup();
  t.fakeRepository.update = async () => { throw new Error("Falha na atualização"); };
  await assert.rejects(t.service.create(input, "chave-009"), /Falha na atualização/);
  const replay = await t.service.create(input, "chave-009");
  assert.equal(replay.payment.status, "CREATING");
  assert.equal(replay.httpStatus, 202);
  assert.equal(t.calls(), 1);
});

test("resposta de criação não sobrescreve estado mais recente", async () => {
  const t = setup(async request => {
    t.rows.get(request.outTradeNo)!.status = "PAID";
    return { outTradeNo: request.outTradeNo, tradeNo: "externa",
      providerStatus: "PROCESSING", pixCode: "codigo", paymentUrl: null };
  });
  assert.equal((await t.service.create(input, "chave-010")).payment.status, "PAID");
});