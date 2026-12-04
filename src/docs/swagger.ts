import path from "node:path";
import swaggerJsdoc from "swagger-jsdoc";

const jsonRef = (name: string) => ({
  "application/json": { schema: { $ref: `#/components/schemas/${name}` } },
});

export function makeOpenapi(webhookEnabled = false) {
  const files = ["payments.openapi.js"];
  if (webhookEnabled) files.push("webhook.openapi.js");
  const document = swaggerJsdoc({
    failOnErrors: true,
    definition: {
      openapi: "3.0.3",
      info: { title: "ServicePay API", version: "1.0.0" },
      servers: [{ url: "/" }],
      tags: [
        { name: "Auth", description: "Cadastro, login e encerramento de sessão." },
        { name: "Payments", description: "Cobranças do usuário autenticado." },
        ...(webhookEnabled ? [{ name: "Webhooks", description: "Notificações assinadas da Pagsmile." }] : []),
      ],
      components: {
        securitySchemes: { bearerAuth: { type: "http", scheme: "bearer", description: "Token de sessão recebido no login; validade de 24 horas." } },
        parameters: {
          PaymentId: { in: "path", name: "id", required: true,
            schema: { type: "string", format: "uuid" } },
          IdempotencyKey: { in: "header", name: "Idempotency-Key", required: true,
            description: "Reutilize para repetir a mesma intenção; outra entrada com essa chave causa 409.",
            schema: { type: "string", minLength: 8, maxLength: 100 }, example: "aula-pix-001" },
        },
        schemas: {
          PaymentList: { type: "object", required: ["data", "pagination"], properties: {
            data: { type: "array", items: { $ref: "#/components/schemas/Payment" } },
            pagination: { type: "object", required: ["page", "limit", "total", "totalPages"], properties: {
              page: { type: "integer", minimum: 1 }, limit: { type: "integer", minimum: 1, maximum: 100 },
              total: { type: "integer", minimum: 0 }, totalPages: { type: "integer", minimum: 0 },
            } },
          } },
          CreatePaymentInput: {
            type: "object", additionalProperties: false,
            required: ["description", "amountCents", "customer"],
            properties: {
              description: { type: "string", minLength: 3, maxLength: 128, example: "Consultoria" },
              amountCents: { type: "integer", minimum: 10, maximum: 5000000, example: 1201 },
              customer: { type: "object", additionalProperties: false,
                required: ["name", "email", "document"], properties: {
                  name: { type: "string", minLength: 3, maxLength: 120, example: "Test User Name" },
                  email: { type: "string", format: "email", example: "test@example.com" },
                  document: { type: "string", pattern: "^[0-9]{11}$", example: "11032341882",
                    description: "CPF fictício do sandbox, somente dígitos; validação de formato." },
                } },
            },
          },
          Payment: {
            type: "object", required: ["id", "description", "amountCents", "currency", "status", "pix", "createdAt", "lastSyncedAt"],
            properties: {
              id: { type: "string", format: "uuid" }, description: { type: "string" },
              amountCents: { type: "integer", example: 1201 }, currency: { type: "string", example: "BRL" },
              status: { type: "string", enum: ["CREATING", "UNKNOWN", "PENDING", "PAID", "REFUSED", "EXPIRED", "CANCELED"] },
              pix: { type: "object", required: ["copyPaste", "paymentUrl"], properties: {
                copyPaste: { type: "string", nullable: true }, paymentUrl: { type: "string", nullable: true },
              } },
              createdAt: { type: "string", format: "date-time" },
              lastSyncedAt: { type: "string", format: "date-time", nullable: true },
            },
          },
          ErrorResponse: { type: "object", required: ["error"], properties: {
            error: { type: "object", required: ["code", "message"], properties: {
              code: { type: "string", example: "PAYMENT_NOT_FOUND" },
              message: { type: "string", example: "Cobrança não encontrada." },
              fields: { type: "array", items: { type: "string" } },
            } },
          } },
          Notification: { type: "object",
            required: ["app_id", "out_trade_no", "trade_no", "trade_status", "amount", "currency", "method", "timestamp"],
            properties: {
              app_id: { type: "string" }, out_trade_no: { type: "string", format: "uuid" },
              trade_no: { type: "string" }, trade_status: { type: "string" },
              amount: { type: "string", example: "12.01" }, currency: { type: "string", enum: ["BRL"] },
              method: { type: "string", enum: ["PIX"] }, timestamp: { type: "string" },
            } },
        },
        responses: {
          Payment: { description: "Cobrança consultada ou pedido repetido.", content: jsonRef("Payment") },
          Created: { description: "Nova cobrança criada.", headers: { Location: { schema: { type: "string" } } }, content: jsonRef("Payment") },
          Accepted: { description: "Tentativa salva, resultado inconclusivo. Guarde o ID e use sync; não crie outra chave.", content: jsonRef("Payment") },
          BadRequest: { description: "JSON malformado.", content: jsonRef("ErrorResponse") },
          Unauthorized: { description: "Assinatura ou timestamp inválido.", content: jsonRef("ErrorResponse") },
          NotFound: { description: "Cobrança não encontrada.", content: jsonRef("ErrorResponse") },
          Conflict: { description: "Chave com outros dados ou conflito entre estados finais.", content: jsonRef("ErrorResponse") },
          TooLarge: { description: "Corpo maior que 100 KB.", content: jsonRef("ErrorResponse") },
          UnsupportedMedia: { description: "Envie JSON sem compressão no webhook.", content: jsonRef("ErrorResponse") },
          Invalid: { description: "Dados inválidos ou notificação divergente.", content: jsonRef("ErrorResponse") },
          Internal: { description: "Falha interna.", content: jsonRef("ErrorResponse") },
          Provider: { description: "Consulta externa falhou, divergiu ou retornou estado não suportado.", content: jsonRef("ErrorResponse") },
          Timeout: { description: "Consulta externa excedeu o tempo; estado conhecido preservado.", content: jsonRef("ErrorResponse") },
        },
      },
    },
    apis: files.map(file => path.join(__dirname, file).replace(/\\/g, "/")),
  }) as any;
  for (const [pathName, methods] of Object.entries(document.paths) as [string, any][]) {
    if (pathName.startsWith("/api/payments")) {
      for (const operation of Object.values(methods) as any[]) {
        operation.security = [{ bearerAuth: [] }];
        operation.responses["401"] = { description: "Token ausente, inválido ou expirado." };
      }
    }
  }
  const body = (register = false) => ({ required: true, content: { "application/json": { schema: {
    type: "object", additionalProperties: false, required: register ? ["name", "email", "password"] : ["email", "password"],
    properties: { ...(register ? { name: { type: "string", minLength: 2, maxLength: 120 } } : {}),
      email: { type: "string", format: "email" }, password: { type: "string", format: "password", minLength: 12, maxLength: 128 } },
  } } } });
  document.paths["/api/auth/register"] = { post: { tags: ["Auth"], summary: "Cadastrar usuário", requestBody: body(true), responses: {
    "201": { description: "Usuário criado (id, name, email); faça login para obter o token." }, "409": { description: "E-mail já cadastrado." }, "422": { description: "Dados inválidos." }, "429": { description: "Muitas tentativas." },
  } } };
  document.paths["/api/auth/login"] = { post: { tags: ["Auth"], summary: "Obter sessão Bearer por 24 horas", requestBody: body(), responses: {
    "200": { description: "accessToken, tokenType, expiresAt e user.", content: { "application/json": { schema: { type: "object", properties: {
      accessToken: { type: "string" }, tokenType: { type: "string", example: "Bearer" }, expiresAt: { type: "string", format: "date-time" },
      user: { type: "object", properties: { id: { type: "string", format: "uuid" }, name: { type: "string" }, email: { type: "string" } } },
    } } } } }, "401": { description: "Credenciais inválidas." }, "422": { description: "Dados inválidos." }, "429": { description: "Muitas tentativas." },
  } } };
  document.paths["/api/auth/logout"] = { post: { tags: ["Auth"], summary: "Revogar a sessão atual", security: [{ bearerAuth: [] }], responses: {
    "204": { description: "Sessão revogada." }, "401": { description: "Sessão inválida." },
  } } };
  return document;
}