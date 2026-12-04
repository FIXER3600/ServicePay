import { z } from "zod";

const schema = z.object({
  appId: z.string().min(1),
  secret: z.string().min(1),
  toleranceSeconds: z.coerce.number().int().min(60).max(86400).default(86400),
});
export type WebhookConfig = z.infer<typeof schema>;

export function readWebhookConfig(env: NodeJS.ProcessEnv): WebhookConfig | undefined {
  const enabled = z.enum(["true", "false"]).default("false").parse(env.PAGSMILE_WEBHOOK_ENABLED);
  if (enabled === "false") return undefined;
  return schema.parse({
    appId: env.PAGSMILE_APP_ID,
    secret: env.PAGSMILE_WEBHOOK_SECRET,
    toleranceSeconds: env.PAGSMILE_WEBHOOK_TOLERANCE_SECONDS,
  });
}