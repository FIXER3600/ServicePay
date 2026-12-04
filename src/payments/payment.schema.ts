import { z } from "zod";
export const createPaymentSchema = z.strictObject({
  description: z.string().trim().min(3).max(128),
  amountCents: z.number().int().min(10).max(5_000_000),
  customer: z.strictObject({
    name: z.string().trim().min(3).max(120),
    email: z.email(),
    document: z.string().regex(/^\d{11}$/)
  })
});
export const paymentIdSchema = z.uuid();
export const idempotencyKeySchema = z.string().trim().min(8).max(100);
export type CreatePaymentInput = z.infer<typeof createPaymentSchema>;

const positiveIntegerQuery = (fallback: string, maximum: number) =>
  z.string().regex(/^[1-9]\d*$/).default(fallback)
    .transform(Number).pipe(z.number().int().min(1).max(maximum));

export const listPaymentsSchema = z.strictObject({
  page: positiveIntegerQuery("1", 1_000_000),
  limit: positiveIntegerQuery("20", 100),
});