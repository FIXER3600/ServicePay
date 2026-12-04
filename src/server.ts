import { AuthService } from "./auth/auth.service";
import { readWebhookConfig } from "./webhooks/webhook.config";
import "reflect-metadata";
import { env } from "./config/env";
import { dataSource } from "./database/data-source";
import { paymentService } from "./payments/payment.module";
import { createApp } from "./app";

async function main() {
  const webhook = readWebhookConfig(process.env);
  await dataSource.initialize();
  const app = createApp(paymentService, new AuthService(dataSource), webhook);
  const server = app.listen(env.PORT, "127.0.0.1", () => {
    console.log(JSON.stringify({ event: "server_started", port: env.PORT }));
  });
  let stopping = false;
  function shutdown() {
    if (stopping) return;
    stopping = true;
    const deadline = setTimeout(() => process.exit(1), 15_000);
    deadline.unref();
    server.close(() => {
      dataSource.destroy().then(() => clearTimeout(deadline)).catch(() => {
        console.error("Não foi possível encerrar o banco.");
        process.exitCode = 1;
      });
    });
  }
  process.once("SIGINT", shutdown);
  process.once("SIGTERM", shutdown);
  server.on("error", () => {
    console.error("Não foi possível abrir a porta HTTP.");
    process.exitCode = 1;
    shutdown();
  });
}
main().catch(() => {
  console.error("Não foi possível iniciar a aplicação.");
  process.exitCode = 1;
});