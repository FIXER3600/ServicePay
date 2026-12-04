import { Router, type RequestHandler } from "express";
import type { AuthActions } from "./auth.service";
import { AppError } from "../shared/app-error";
import { requireJson } from "../shared/require-json";

export function requireAuth(auth: AuthActions): RequestHandler {
  return async (req, res, next) => {
    const match = /^Bearer ([a-f0-9]{64})$/i.exec(req.get("Authorization") ?? "");
    if (!match) throw new AppError(401, "UNAUTHORIZED", "Envie um token Bearer válido.");
    res.locals.userId = await auth.authenticate(match[1]);
    res.locals.accessToken = match[1];
    next();
  };
}
export function makeAuthRouter(auth: AuthActions) {
  const router = Router();
  // Limite local por IP. Sem trust proxy, não confiamos em X-Forwarded-For.
  const attempts = new Map<string, { count: number; until: number }>();
  const limit: RequestHandler = (req, res, next) => {
    const now = Date.now();
    for (const [key, value] of attempts) if (value.until <= now) attempts.delete(key);
    const key = req.ip ?? "unknown";
    const entry = attempts.get(key) ?? { count: 0, until: now + 60000 };
    if (entry.count >= 10 || (!attempts.has(key) && attempts.size >= 10000)) {
      res.setHeader("Retry-After", "60");
      throw new AppError(429, "TOO_MANY_ATTEMPTS", "Aguarde um minuto antes de tentar novamente.");
    }
    entry.count++; attempts.set(key, entry); next();
  };
  router.use((_req, res, next) => { res.setHeader("Cache-Control", "no-store"); next(); });
  router.post("/register", limit, requireJson, async (req, res) => res.status(201).json(await auth.register(req.body)));
  router.post("/login", limit, requireJson, async (req, res) => res.json(await auth.login(req.body)));
  router.post("/logout", requireAuth(auth), async (_req, res) => {
    await auth.logout(res.locals.accessToken); res.sendStatus(204);
  });
  return router;
}
