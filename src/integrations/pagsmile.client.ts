import { z } from "zod";
import { ProviderError } from "../shared/provider-error";
import { createHash } from "crypto";
import { centsToDecimal, decimalToCents } from "../shared/money";
import { PaymentProvider } from "./payment.provider";
const configSchema = z.object({
	baseUrl: z.literal("https://gateway-test.pagsmile.com"),
	appId: z.string().min(1),
	securityKey: z.string().min(1),
	notifyUrl: z.url().refine(value => new URL(value).protocol === "https:"),
	timeZone: z.string().min(1),
});
type Config = z.infer<typeof configSchema>;
type ConfigInput = Omit<Config, "baseUrl"> & {
  baseUrl: string;
};
const envelope = z.looseObject({
	code: z.string(),
	msg: z.string().optional(),
	sub_code: z.string().optional()
});
const createdSchema = z.object({
	out_trade_no: z.string().min(1).max(64),
	trade_no: z.string().min(1).max(100),
	trade_status: z.string().min(1).max(40),
	qr_code: z.string().optional(),
	pay_url: z.string().optional(),
});
const queriedSchema = createdSchema.extend({
  order_amount: z
    .union([
      z.string(),
      z.number().finite().nonnegative(),
    ])
    .transform(value => String(value))
    .pipe(z.string().regex(/^\d+(?:\.\d{1,2})?$/)),

  order_currency: z.string().length(3),
});
export async function postPagsmile(
	path: "/trade/pay" | "/trade/query",
	payload: object,
	config: Pick<Config, "baseUrl" | "appId" | "securityKey">,
) {
	if (config.baseUrl !== "https://gateway-test.pagsmile.com") {
		throw new Error("Somente sandbox é permitido");
	}
	const token = Buffer.from(`${config.appId}:${config.securityKey}`).toString("base64");
	const signal = AbortSignal.timeout(10_000);
	let response: Response;
	let text: string;
	try {
		response = await fetch(config.baseUrl + path, {
			method: "POST", redirect: "error", signal,
			headers: { "Content-Type": "application/json", Authorization: `Basic ${token}` },
			body: JSON.stringify(payload),
		});
		text = await response.text();
	} catch {
		throw new ProviderError(signal.aborted ? "TIMEOUT" : "TRANSPORT");
	}
	if (!response.ok) {
		throw new ProviderError("HTTP", undefined, undefined, response.status);
	}
	let raw: unknown;
	try { raw = JSON.parse(text); }
	catch { throw new ProviderError("INVALID_RESPONSE", undefined, undefined, response.status); }
	const parsed = envelope.safeParse(raw);
	if (!parsed.success) {
		throw new ProviderError("INVALID_RESPONSE", undefined, undefined, response.status);
	}
	if (parsed.data.code !== "10000") {
		throw new ProviderError("BUSINESS", parsed.data.code, parsed.data.sub_code, response.status);
	}
	return parsed.data;
}

export function makePagsmileProvider(rawConfig: ConfigInput): PaymentProvider {
  // Validar antes de receber pedidos, para não criar registros com config ausente.
  const config = configSchema.parse(rawConfig);
  const clock = new Intl.DateTimeFormat("en-GB", {
    timeZone: config.timeZone, year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23",
  });
  return {
	  async queryPayment(outTradeNo) {
      const parts = Object.fromEntries(clock.formatToParts(new Date()).map(p => [p.type, p.value]));
      const timestamp = `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}:${parts.second}`;
      const raw = await postPagsmile("/trade/query", {
        app_id: config.appId, timestamp, out_trade_no: outTradeNo,
      }, config);
      const result = queriedSchema.safeParse(raw);
      if (!result.success) throw new ProviderError("INVALID_RESPONSE");
      const data = result.data;
      let amountCents: number;
      try { amountCents = decimalToCents(data.order_amount); }
      catch { throw new ProviderError("INVALID_RESPONSE"); }
      return {
        outTradeNo: data.out_trade_no, tradeNo: data.trade_no,
        providerStatus: data.trade_status, amountCents,
        currency: data.order_currency,
        pixCode: data.qr_code || undefined,
        paymentUrl: data.pay_url || undefined,
      };
    },
    async createPix(input) {
      const parts = Object.fromEntries(clock.formatToParts(new Date()).map(p => [p.type, p.value]));
      const timestamp = `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}:${parts.second}`;
      // Identificador estável neste exercício sem cadastro de usuários.
      // O hash não torna um CPF anônimo; não o registre em logs.
      const buyerId = createHash("sha256").update(input.customer.document).digest("hex").slice(0, 32);
      const raw = await postPagsmile("/trade/pay", {
        app_id: config.appId, timestamp, out_trade_no: input.outTradeNo,
        method: "PIX", order_amount: centsToDecimal(input.amountCents), order_currency: "BRL",
        subject: input.description, notify_url: config.notifyUrl, buyer_id: buyerId,
        customer: {
          name: input.customer.name, email: input.customer.email,
          identify: { type: "CPF", number: input.customer.document },
        },
      }, config);
      const result = createdSchema.safeParse(raw);
      if (!result.success) throw new ProviderError("INVALID_RESPONSE");
      const data = result.data;
      return {
        outTradeNo: data.out_trade_no, tradeNo: data.trade_no,
        providerStatus: data.trade_status,
        pixCode: data.qr_code || null, paymentUrl: data.pay_url || null,
      };
    },
  };
}