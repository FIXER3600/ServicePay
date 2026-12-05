import { rm, lstat } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { dirname, resolve } from "node:path";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const target = resolve(root, "dist");
if (dirname(target) !== root) throw new Error("Diretório de build inválido.");
const info = await lstat(target).catch(error => {
  if (error.code === "ENOENT") return undefined;
  throw error;
});
if (info?.isSymbolicLink()) throw new Error("dist não pode ser um link simbólico.");
await rm(target, { recursive: true, force: true });
