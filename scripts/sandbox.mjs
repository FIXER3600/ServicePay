import { randomUUID } from "node:crypto";
import { readFile, writeFile } from "node:fs/promises";
const mode = process.argv[2];
if (!["create", "query"].includes(mode)) throw new Error("Use create ou query");
const { PAGSMILE_BASE_URL: base, PAGSMILE_APP_ID: appId,
  PAGSMILE_SECURITY_KEY: key, PAGSMILE_NOTIFY_URL: notifyUrl } = process.env;
if (base !== "https://gateway-test.pagsmile.com" || !appId || !key) {
  throw new Error("Configure base sandbox, app ID e chave no .env");
}
function timestamp() {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone: process.env.PAGSMILE_TIMEZONE || "UTC",
    year: "numeric", month: "2-digit", day: "2-digit",
    hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23"
  }).formatToParts(new Date());
  const p = Object.fromEntries(parts.map(v => [v.type, v.value]));
  return `${p.year}-${p.month}-${p.day} ${p.hour}:${p.minute}:${p.second}`;
}
const journal = new URL("../sandbox-attempt.json", import.meta.url);
let payload;
if (mode === "create") {
  if (!notifyUrl || new URL(notifyUrl).protocol !== "https:") {
    throw new Error("Configure notify_url HTTPS sob seu controle");
  }
  payload = {
    app_id: appId, out_trade_no: randomUUID(), method: "PIX",
    order_amount: "12.01", order_currency: "BRL", region: "BRA",
    subject: "Servico de teste", content: "Cobranca de laboratorio",
    buyer_id: "sandbox-student", notify_url: notifyUrl, timestamp: timestamp(),
    customer: {
      name: "Test User Name", email: "test@example.com", phone: "5511987654321",
      identify: { type: "CPF", number: "11032341882" }
    }
  };
  await writeFile(journal, JSON.stringify(payload, null, 2), { flag: "wx" });
} else {
  const saved = JSON.parse(await readFile(journal, "utf8"));
  if (saved.app_id !== appId) throw new Error("App ID mudou desde a criação");
  payload = { app_id: appId, out_trade_no: saved.out_trade_no, timestamp: timestamp() };
}
try {
  const response = await fetch(base + (mode === "create" ? "/trade/pay" : "/trade/query"), {
    method: "POST", redirect: "error",
    headers: {
      "Content-Type": "application/json",
      Authorization: "Basic " + Buffer.from(`${appId}:${key}`).toString("base64")
    },
    body: JSON.stringify(payload), signal: AbortSignal.timeout(10_000)
  });
  const text = await response.text();
  const data = JSON.parse(text);
  if (!data || typeof data !== "object") throw new Error("Resposta inválida");
  console.log(JSON.stringify({
    httpStatus: response.status, code: data.code, subCode: data.sub_code,
    outTradeNo: payload.out_trade_no, tradeNo: data.trade_no,
    providerStatus: data.trade_status, hasPixCode: Boolean(data.qr_code)
  }, null, 2));
  if (!response.ok || data.code !== "10000") process.exitCode = 1;
} catch {
  console.error("Resultado não confirmado. Preserve o arquivo e consulte a referência.");
  process.exitCode = 1;
}