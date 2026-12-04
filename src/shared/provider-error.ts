type ProviderErrorKind =
  | "TIMEOUT"
  | "TRANSPORT"
  | "HTTP"
  | "INVALID_RESPONSE"
  | "BUSINESS";

export class ProviderError extends Error {
  constructor(
    public readonly kind: ProviderErrorKind,
    public readonly providerCode?: string,
    public readonly providerSubCode?: string,
    public readonly providerHttpStatus?: number,
  ) {
    super("Falha na comunicação com o provedor de pagamento");
    this.name = "ProviderError";
  }
}