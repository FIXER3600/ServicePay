import type { AuthActions } from "./auth/auth.service";
import { makeAuthRouter, requireAuth } from "./auth/auth.routes";
import { makeWebhookController } from "./webhooks/pagsmile.controller";
import type { WebhookConfig } from "./webhooks/webhook.config";
import { requireJson } from "./shared/require-json";
import swaggerUi from "swagger-ui-express";
import { makeOpenapi } from "./docs/swagger";
import express from "express";
import { randomUUID } from "node:crypto";
import type { PaymentActions } from "./payments/payment.controller";
import { makePaymentRouter } from "./payments/payment.routes";
import { errorHandler } from "./shared/error-handler";

export function createApp(service: PaymentActions, auth: AuthActions, webhook?: WebhookConfig) {
  const app = express();
  app.disable("x-powered-by");
  app.use((_req, res, next) => {
    const requestId = randomUUID();
    const start = Date.now();
    res.setHeader("X-Request-Id", requestId);
    res.on("finish", () => console.log(JSON.stringify({
      event: "http_response", requestId, status: res.statusCode,
      durationMs: Date.now() - start,
    })));
    next();
  });
  const openapi = makeOpenapi(Boolean(webhook));
  app.get("/openapi.json", (_req, res) => res.json(openapi));
  app.use("/docs", swaggerUi.serve, swaggerUi.setup(openapi));
  if (webhook) {
    app.post("/api/webhooks/pagsmile", requireJson,
      express.raw({ type: "application/json", limit: "100kb", inflate: false }),
      makeWebhookController(service, webhook));
  }
  app.use(express.json({ limit: "100kb" }));
  app.get("/health", (_req, res) => res.json({ status: "ok" }));
  app.use("/api/auth", makeAuthRouter(auth));
  app.use("/api/payments", requireAuth(auth), makePaymentRouter(service));
  app.use((_req, res) => {
    res.status(404).json({ error: { code: "ROUTE_NOT_FOUND", message: "Rota não encontrada." } });
  });
  app.use(errorHandler);
  return app;
}