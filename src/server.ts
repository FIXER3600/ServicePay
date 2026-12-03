import "reflect-metadata";

import { env } from "./config/env";
import { app } from "./app";
import { dataSource } from "./database/data-source";
async function main() {
  await dataSource.initialize();
  app.listen(env.PORT, "127.0.0.1", () => {
    console.log(JSON.stringify({ level: "info", event: "server_started", port: env.PORT }));
  });
}
main().catch(() => {
  console.error("Não foi possível iniciar a aplicação.");
  process.exitCode = 1;
});