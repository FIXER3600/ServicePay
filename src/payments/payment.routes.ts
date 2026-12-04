import { Router } from "express";
import { makePaymentController, type PaymentActions } from "./payment.controller";
import { requireJson } from "../shared/require-json";

export function makePaymentRouter(service: PaymentActions) {
  const router = Router();
  const controller = makePaymentController(service);
  router.post("/", requireJson, controller.create);
  router.get("/", controller.list);
  router.get("/:id", controller.getById);
  router.post("/:id/sync", controller.sync);
  return router;
}