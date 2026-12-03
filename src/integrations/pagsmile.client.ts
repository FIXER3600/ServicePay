import { z } from "zod";
const envelope = z.looseObject({
  code: z.string(),
  msg: z.string().optional(),
  sub_code: z.string().optional()
});

export async function postPagsmile(
  path: "/trade/pay" | "/trade/query",
  payload: object,
  config: { baseUrl: string; appId: string; securityKey: string }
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
      body: JSON.stringify(payload)
    });
    text = await response.text();
  } catch {
    throw new Error(signal.aborted ? "PROVIDER_TIMEOUT" : "PROVIDER_TRANSPORT");
  }
  if (!response.ok) throw new Error("PROVIDER_HTTP");
  let raw: unknown;
  try { raw = JSON.parse(text); }
  catch { throw new Error("PROVIDER_INVALID_RESPONSE"); }
  const parsed = envelope.safeParse(raw);
  if (!parsed.success) throw new Error("PROVIDER_INVALID_RESPONSE");
  // Complete: ProviderError tipado quando code não for 10000.
  return parsed.data;
}