import type { RequestHandler } from "express";
import { z } from "zod";
import { AppError } from "../shared/app-error";
import { decimalToCents } from "../shared/money";
import type { PaymentActions } from "../payments/payment.controller";
import type { WebhookConfig } from "./webhook.config";
import { verifyPagsmileSignature } from "./pagsmile-signature";

const notificationSchema = z.object({
  app_id: z.string().min(1), out_trade_no: z.uuid(), trade_no: z.string().min(1).max(100),
  trade_status: z.string().min(1).max(40), amount: z.string().regex(/^\d+(?:\.\d{1,2})?$/),
  currency: z.literal("BRL"), method: z.literal("PIX"), timestamp: z.string().min(1),
});

export function makeWebhookController(service: PaymentActions, config: WebhookConfig): RequestHandler {
  return async (req, res) => {
    if (!Buffer.isBuffer(req.body)) {
      throw new AppError(400, "RAW_BODY_REQUIRED", "Corpo bruto não disponível.");
    }
    verifyPagsmileSignature(req.body, req.get("Pagsmile-Signature"), config.secret, config.toleranceSeconds);
    let raw: unknown;
    try { raw = JSON.parse(req.body.toString("utf8")); }
    catch { throw new AppError(400, "INVALID_JSON", "O JSON enviado está malformado."); }
    const event = notificationSchema.parse(raw);
    let amountCents: number;
    try { amountCents = decimalToCents(event.amount); }
    catch { throw new AppError(422, "INVALID_AMOUNT", "Valor inválido na notificação."); }
    if (event.app_id !== config.appId) {
      throw new AppError(422, "WEBHOOK_APP_MISMATCH", "Aplicação divergente.");
    }
    const local = await service.getById(event.out_trade_no);
    if (amountCents !== local.amountCents || event.currency !== local.currency) {
      throw new AppError(422, "WEBHOOK_PAYMENT_MISMATCH", "Dados divergentes da cobrança salva.");
    }
    // O aviso é só um gatilho. A fonte do novo estado é a consulta autenticada.
    // sync também compara o trade_no da consulta com o da notificação.
    await service.sync(event.out_trade_no, event.trade_no);
    res.status(200).type("text/plain").send("success");
  };
}