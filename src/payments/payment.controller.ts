import type { RequestHandler } from "express";
import type { PaymentService } from "./payment.service";
import { createPaymentSchema, idempotencyKeySchema, paymentIdSchema } from "./payment.schema";

// Contrato pequeno para permitir testes HTTP sem banco ou chamadas externas.
export type PaymentActions = Pick<PaymentService, "create" | "getById" | "sync" | "list">;

export function makePaymentController(service: PaymentActions) {
	const create: RequestHandler = async (req, res) => {
		const input = createPaymentSchema.parse(req.body);
		const key = idempotencyKeySchema.parse(req.get("Idempotency-Key"));
		const result = await service.create(input, key, res.locals.userId);
		res.status(result.httpStatus)
			.location(`/api/payments/${result.payment.id}`)
			.json(result.payment);
	};
	const list: RequestHandler = async (req, res) => {
		res.json(await service.list(req.query, res.locals.userId));
	};
	const getById: RequestHandler = async (req, res) => {
		const id = paymentIdSchema.parse(req.params.id);
		res.json(await service.getById(id, res.locals.userId));
	};
	const sync: RequestHandler = async (req, res) => {
		const id = paymentIdSchema.parse(req.params.id);
		res.json(await service.sync(id, undefined, res.locals.userId));
	};
	return { create, getById, sync, list };
}