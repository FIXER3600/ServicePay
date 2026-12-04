import { randomBytes, randomUUID, createHash, scrypt, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { z } from "zod";
import { AppError } from "../shared/app-error";

const derive = promisify(scrypt);
const credentials = z.strictObject({
  email: z.string().trim().toLowerCase().pipe(z.email()).pipe(z.string().max(254)),
  password: z.string().min(12).max(128),
});
const registration = credentials.extend({ name: z.string().trim().min(2).max(120) });
type Database = { query(sql: string, parameters?: any[]): Promise<any> };
const tokenHash = (token: string) => createHash("sha256").update(token).digest("hex");
const unauthorized = () => new AppError(401, "UNAUTHORIZED", "Credenciais ou sessão inválidas.");

export class AuthService {
  constructor(private readonly db: Database) {}
  async register(raw: unknown) {
    const input = registration.parse(raw);
    const salt = randomBytes(16).toString("hex");
    const hash = (await derive(input.password, salt, 64) as Buffer).toString("hex");
    try {
      const [user] = await this.db.query(
        'INSERT INTO users (id,name,email,"passwordHash") VALUES ($1,$2,$3,$4) RETURNING id,name,email',
        [randomUUID(), input.name, input.email, `${salt}:${hash}`]);
      return user;
    } catch (error: any) {
      if ((error.driverError?.code ?? error.code) === "23505") {
        throw new AppError(409, "EMAIL_IN_USE", "Não foi possível cadastrar este e-mail.");
      }
      throw error;
    }
  }
  async login(raw: unknown) {
    const input = credentials.parse(raw);
    const [user] = await this.db.query('SELECT id,name,email,"passwordHash" FROM users WHERE email=$1', [input.email]);
    const [salt, expected] = (user?.passwordHash ?? `${"0".repeat(32)}:${"0".repeat(128)}`).split(":");
    const actual = await derive(input.password, salt, 64) as Buffer;
    const stored = Buffer.from(expected, "hex");
    if (actual.length !== stored.length || !timingSafeEqual(actual, stored) || !user) throw unauthorized();
    const token = randomBytes(32).toString("hex");
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);
    await this.db.query('INSERT INTO auth_sessions ("tokenHash","userId","expiresAt") VALUES ($1,$2,$3)',
      [tokenHash(token), user.id, expiresAt]);
    return { accessToken: token, tokenType: "Bearer", expiresAt, user: { id: user.id, name: user.name, email: user.email } };
  }
  async authenticate(token: string) {
    if (!/^[a-f0-9]{64}$/.test(token)) throw unauthorized();
    const [session] = await this.db.query('SELECT "userId" FROM auth_sessions WHERE "tokenHash"=$1 AND "expiresAt">CURRENT_TIMESTAMP', [tokenHash(token)]);
    if (!session) throw unauthorized();
    return session.userId as string;
  }
  async logout(token: string) {
    await this.db.query('DELETE FROM auth_sessions WHERE "tokenHash"=$1', [tokenHash(token)]);
  }
}
export type AuthActions = Pick<AuthService, "register" | "login" | "authenticate" | "logout">;
