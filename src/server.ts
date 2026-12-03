import "reflect-metadata";

import { env } from "./config/env";
import { app } from "./app";
async function main() {
  // Depois de criar o DataSource, inicialize-o aqui antes de listen.
  app.listen(env.PORT, "127.0.0.1", () => {
    console.log(JSON.stringify({ level: "info", event: "server_started", port: env.PORT }));
  });
}
main().catch(() => {
  console.error("Não foi possível iniciar a aplicação.");
  process.exitCode = 1;
});