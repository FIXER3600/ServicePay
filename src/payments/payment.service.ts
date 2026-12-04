import { decideTransition } from "./payment-state";
import { createHash, randomUUID } from "node:crypto";
import { QueryFailedError, type Repository } from "typeorm";
import { Payment } from "./payment.entity";
import {
  createPaymentSchema, idempotencyKeySchema, listPaymentsSchema, paymentIdSchema,
  type CreatePaymentInput,
} from "./payment.schema";
import type { PaymentProvider, QueriedPayment } from "../integrations/payment.provider";
import { AppError } from "../shared/app-error";
import { ProviderError } from "../shared/provider-error";

// Só estes campos saem do service. Nunca devolva a entidade inteira.
export function toPaymentDTO(payment: Payment) {
  return {
    id: payment.id,
    description: payment.description,
    amountCents: payment.amountCents,
    currency: payment.currency,
    status: payment.status,
    pix: { copyPaste: payment.pixCode, paymentUrl: payment.paymentUrl },
    createdAt: payment.createdAt,
    lastSyncedAt: payment.lastSyncedAt,
  };
}

function hashInput(input: CreatePaymentInput): string {
  // Ordem fixa: objetos equivalentes produzem o mesmo hash.
  const canonical = {
    description: input.description,
    amountCents: input.amountCents,
    customer: {
      name: input.customer.name,
      email: input.customer.email,
      document: input.customer.document,
    },
  };
  return createHash("sha256")
    .update(JSON.stringify(canonical))
    .digest("hex");
}

export class PaymentService {
  constructor(
    private readonly repository: Repository<Payment>,
    private readonly provider: PaymentProvider,
  ) {}

  private result(payment: Payment, isNew = false) {
    const unresolved = ["CREATING", "UNKNOWN"].includes(payment.status);
    return {
      httpStatus: unresolved ? 202 : isNew ? 201 : 200,
      payment: toPaymentDTO(payment),
    };
  }

  private replay(payment: Payment, requestHash: string) {
    if (payment.requestHash !== requestHash) {
      throw new AppError(
        409, "IDEMPOTENCY_CONFLICT",
        "Esta chave já foi usada com outros dados."
      );
    }
    return this.result(payment);
  }

  private isIdempotencyConflict(error: unknown): boolean {
    if (!(error instanceof QueryFailedError)) return false;
    // Não confunda outro índice UNIQUE com a chave de idempotência.
    const constraint = this.repository.metadata.uniques.find(
      unique => unique.columns.length === 1 &&
        unique.columns[0].propertyName === "idempotencyKey"
    );
    const driver = error.driverError as { code?: string; constraint?: string };
    return constraint !== undefined && driver.code === "23505" &&
      driver.constraint === constraint.name;
  }

  private async findPayment(id: string, ownerId?: string): Promise<Payment> {
    const payment = await this.repository.findOneBy(ownerId ? { id, ownerId } : { id });
    if (!payment) {
      throw new AppError(404, "PAYMENT_NOT_FOUND", "Cobrança não encontrada.");
    }
    return payment;
  }

    async list(rawQuery: unknown, ownerId?: string) {
    const { page, limit } = listPaymentsSchema.parse(rawQuery);
    const [payments, total] = await this.repository.findAndCount({
      where: ownerId ? { ownerId } : {},
      order: { createdAt: "DESC", id: "DESC" },
      skip: (page - 1) * limit,
      take: limit,
    });
    return {
      data: payments.map(toPaymentDTO),
      pagination: { page, limit, total, totalPages: Math.ceil(total / limit) },
    };
  }

  async getById(id: string, ownerId?: string) {
    return toPaymentDTO(await this.findPayment(paymentIdSchema.parse(id), ownerId));
  }

  private assertMatching(payment: Payment, queried: QueriedPayment, expectedTradeNo?: string) {
    if (queried.outTradeNo !== payment.id ||
        queried.amountCents !== payment.amountCents || queried.currency !== payment.currency ||
        (payment.providerTradeNo !== null && queried.tradeNo !== payment.providerTradeNo) ||
        (expectedTradeNo !== undefined && queried.tradeNo !== expectedTradeNo)) {
      throw new AppError(502, "PROVIDER_DATA_MISMATCH",
        "A resposta do provedor não corresponde à cobrança salva.");
    }
  }

  async sync(rawId: string, expectedTradeNo?: string, ownerId?: string) {
    const id = paymentIdSchema.parse(rawId);
    const snapshot = await this.findPayment(id, ownerId);
    let queried: QueriedPayment;
    try {
      // A espera da rede fica FORA da transação SQL.
      queried = await this.provider.queryPayment(id);
    } catch (error) {
      if (!(error instanceof ProviderError)) throw error;
      throw new AppError(error.kind === "TIMEOUT" ? 504 : 502,
        "PROVIDER_QUERY_FAILED", "Não foi possível atualizar. O estado salvo foi mantido.");
    }
    this.assertMatching(snapshot, queried, expectedTradeNo);
    const outcome = await this.repository.manager.transaction(async manager => {
      // Dentro da transação, use o repository desse manager, não this.repository.
      const repo = manager.getRepository(Payment);
      const current = await repo.findOne({
        where: ownerId ? { id, ownerId } : { id }, lock: { mode: "pessimistic_write" },
      });
      if (!current) throw new AppError(404, "PAYMENT_NOT_FOUND", "Cobrança não encontrada.");
      this.assertMatching(current, queried, expectedTradeNo);
      const decision = decideTransition(current.status, queried.providerStatus);
      current.lastErrorCode = decision.issue;
      if (decision.apply) {
        current.status = decision.status;
        current.providerStatus = queried.providerStatus;
      } else if (decision.issue === "UNSUPPORTED_PROVIDER_STATUS") {
        // Guardar o valor externo ajuda a investigar um estado novo.
        current.providerStatus = queried.providerStatus;
      }
      current.providerTradeNo ??= queried.tradeNo;
      // A consulta pode não repetir os dados PIX. Não apague os anteriores.
      current.pixCode = queried.pixCode ?? current.pixCode;
      current.paymentUrl = queried.paymentUrl ?? current.paymentUrl;
      if (!decision.issue) current.lastSyncedAt = new Date();
      const saved = await repo.save(current);
      return { payment: saved, issue: decision.issue };
    });
    // Lançar só após o commit permite registrar o motivo da revisão no banco.
    if (outcome.issue) {
      throw new AppError(outcome.issue === "PAYMENT_STATE_CONFLICT" ? 409 : 502,
        outcome.issue, "O estado recebido exige revisão; a confirmação anterior foi preservada.");
    }
    return toPaymentDTO(outcome.payment);
  }

  async create(rawInput: CreatePaymentInput, rawKey: string, ownerId?: string) {
    const input = createPaymentSchema.parse(rawInput);
    const validatedKey = idempotencyKeySchema.parse(rawKey);
    const key = ownerId ? createHash("sha256").update(`${ownerId}:${validatedKey}`).digest("hex") : validatedKey;
    const requestHash = hashInput(input);

    // 1. O caminho rápido para um pedido repetido.
    const existing = await this.repository.findOneBy({ idempotencyKey: key });
    if (existing) return this.replay(existing, requestHash);

    // 2. Persistir ANTES de enviar o pedido externo.
    const payment = this.repository.create({
      id: randomUUID(), ownerId: ownerId ?? null, idempotencyKey: key, requestHash,
      description: input.description, amountCents: input.amountCents,
      currency: "BRL", status: "CREATING", providerStatus: null,
      providerTradeNo: null, pixCode: null, paymentUrl: null,
      lastErrorCode: null, lastSyncedAt: null,
    });
    try {
      await this.repository.insert(payment);
    } catch (error) {
      // Outra requisição pode ter inserido a mesma chave nesse intervalo.
      if (!this.isIdempotencyConflict(error)) throw error;
      const winner = await this.repository.findOneBy({ idempotencyKey: key });
      if (!winner) throw error;
      return this.replay(winner, requestHash);
    }

    // 3. Apenas quem conseguiu inserir chama a Pagsmile.
    let created;
    try {
      created = await this.provider.createPix({ ...input, outTradeNo: payment.id });
      if (created.outTradeNo !== payment.id || !created.tradeNo) {
        throw new ProviderError("INVALID_RESPONSE");
      }
    } catch (error) {
      // UNKNOWN preserva a tentativa. Não existe retry de criação aqui.
      const kind = error instanceof ProviderError ? error.kind : "UNEXPECTED";
      await this.repository.update(
        { id: payment.id, status: "CREATING" },
        { status: "UNKNOWN", lastErrorCode: `PROVIDER_${kind}` }
      );
      if (!(error instanceof ProviderError)) throw error;
      return this.result(await this.findPayment(payment.id));
    }

    // 4. A criação não traz valor/moeda confirmados na resposta documentada.
    // SUCCESS também precisará de consulta antes de virar PAID (etapa 14).
    const pending = ["INITIAL", "PROCESSING"].includes(created.providerStatus);
    const status = pending ? "PENDING" : "UNKNOWN";
    await this.repository.update(
      { id: payment.id, status: "CREATING" },
      {
        status, providerStatus: created.providerStatus,
        providerTradeNo: created.tradeNo,
        pixCode: created.pixCode, paymentUrl: created.paymentUrl,
        lastErrorCode: pending ? null : "REQUIRES_RECONCILIATION",
      }
    );
    // O filtro CREATING evita sobrescrever uma atualização mais recente.
    // Relê o banco para devolver o estado que realmente ficou salvo.
    return this.result(await this.findPayment(payment.id), true);
  }
}