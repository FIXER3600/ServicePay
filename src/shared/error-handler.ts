import type { ErrorRequestHandler } from "express";
import { ZodError } from "zod";
import { AppError } from "./app-error";

export const errorHandler: ErrorRequestHandler = (error, _req, res, next) => {
  if (res.headersSent) { next(error); return; }
  if (error instanceof ZodError) {
    res.status(422).json({ error: {
      code: "VALIDATION_ERROR", message: "Confira os campos enviados.",
      fields: [...new Set(error.issues.map(issue => issue.path.join(".") || "body"))],
    } });
    return;
  }
  // Erros produzidos pelos parsers do Express/body-parser.
  const parserType = typeof error === "object" && error !== null && "type" in error
    ? error.type : undefined;
  if (parserType === "entity.parse.failed") {
    res.status(400).json({ error: { code: "INVALID_JSON", message: "O JSON enviado está malformado." } });
    return;
  }
  if (parserType === "entity.too.large") {
    res.status(413).json({ error: { code: "BODY_TOO_LARGE", message: "O corpo excede 100 KB." } });
    return;
  }
  if (parserType === "encoding.unsupported" || parserType === "charset.unsupported") {
    res.status(415).json({ error: { code: "UNSUPPORTED_ENCODING", message: "Codificação não suportada." } });
    return;
  }
  if (error instanceof AppError) {
    res.status(error.statusCode).json({ error: { code: error.code, message: error.message } });
    return;
  }
  console.error(JSON.stringify({ level: "error", event: "unexpected_error" }));
  res.status(500).json({ error: { code: "INTERNAL_ERROR", message: "Ocorreu um erro interno." } });
};