import { createHmac, timingSafeEqual } from "node:crypto";
import { AppError } from "../shared/app-error";

export function verifyPagsmileSignature(
  rawBody: Buffer, header: string | undefined, secret: string,
  toleranceSeconds: number, nowSeconds = Math.floor(Date.now() / 1000),
) {
  const invalid = () => new AppError(401, "INVALID_SIGNATURE", "Assinatura ou timestamp inválido.");
  if (!header || header.length > 2048) throw invalid();
  const entries = header.split(",").map(part => part.trim().split("="));
  const timestamps = entries.filter(([key]) => key === "t");
  const signatures = entries.filter(([key]) => key === "v2");
  if (timestamps.length !== 1 || signatures.length !== 1) throw invalid();
  const timestamp = timestamps[0][1];
  const signature = signatures[0][1];
  if (!timestamp || !/^\d{10}$/.test(timestamp) ||
      !signature || !/^[0-9a-fA-F]{64}$/.test(signature)) throw invalid();
  const age = nowSeconds - Number(timestamp);
  // Margem de 5 minutos para relógios adiantados; tolerância passada por configuração.
  if (age < -300 || age > toleranceSeconds) throw invalid();
  const expected = createHmac("sha256", secret).update(rawBody).digest();
  const received = Buffer.from(signature, "hex");
  if (received.length !== expected.length || !timingSafeEqual(received, expected)) throw invalid();
}