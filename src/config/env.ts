import { z } from "zod";
const schema = z.object({
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  DB_HOST: z.string().min(1),
  DB_PORT: z.coerce.number().int().positive(),
  POSTGRES_USER: z.string().min(1),
  POSTGRES_PASSWORD: z.string().min(1),
  POSTGRES_DB: z.string().min(1)
});
const result = schema.safeParse(process.env);
if (!result.success) {
  const fields = result.error.issues.map(i => i.path.join("."));
  throw new Error(`Configuração inválida: ${fields.join(", ")}`);
}
export const env = result.data;