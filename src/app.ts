import swaggerUi from "swagger-ui-express";
import { makeOpenapi } from "./docs/swagger";
import express from "express";
import { randomUUID } from "node:crypto";
import type { PaymentActions } from "./payments/payment.controller";
import { makePaymentRouter } from "./payments/payment.routes";
import { errorHandler } from "./shared/error-handler";

export function createApp(service: PaymentActions) {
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
  const openapi = makeOpenapi();
  app.get("/openapi.json", (_req, res) => res.json(openapi));
  app.use("/docs", swaggerUi.serve, swaggerUi.setup(openapi));
  app.use(express.json({ limit: "100kb" }));
  app.get("/health", (_req, res) => res.json({ status: "ok" }));
  app.use("/api/payments", makePaymentRouter(service));
  app.use((_req, res) => {
    res.status(404).json({ error: { code: "ROUTE_NOT_FOUND", message: "Rota não encontrada." } });
  });
  app.use(errorHandler);
  return app;
}