const known: Record<string, string> = {
  INITIAL: "PENDING", PROCESSING: "PENDING", SUCCESS: "PAID",
  REFUSED: "REFUSED", EXPIRED: "EXPIRED", CANCEL: "CANCELED",
};
const finalStates = new Set(["PAID", "REFUSED", "EXPIRED", "CANCELED"]);

export function decideTransition(current: string, incoming: string) {
  const next = known[incoming];
  if (!next) return { status: current, issue: "UNSUPPORTED_PROVIDER_STATUS", apply: false };
  if (finalStates.has(current) && next !== current) {
    if (next === "PENDING") return { status: current, issue: null, apply: false };
    return { status: current, issue: "PAYMENT_STATE_CONFLICT", apply: false };
  }
  return { status: next, issue: null, apply: true };
}