import { dataSource } from "../database/data-source";
import { makePagsmileProvider } from "../integrations/pagsmile.client";
import { Payment } from "./payment.entity";
import { PaymentService } from "./payment.service";

const provider = makePagsmileProvider({
  baseUrl: process.env.PAGSMILE_BASE_URL ?? "",
  appId: process.env.PAGSMILE_APP_ID ?? "",
  securityKey: process.env.PAGSMILE_SECURITY_KEY ?? "",
  notifyUrl: process.env.PAGSMILE_NOTIFY_URL ?? "",
  timeZone: process.env.PAGSMILE_TIMEZONE ?? "UTC",
});

export const paymentService = new PaymentService(
  dataSource.getRepository(Payment),
  provider,
);