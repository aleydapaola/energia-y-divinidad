import { spawnSync } from "node:child_process";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { fileURLToPath } from "node:url";

const root = new URL("../", import.meta.url);
const output = new URL("node_modules/.cache/eyd-campaign-scheduler/", root);
const schema = await readFile(new URL("prisma/schema.prisma", root), "utf8");
const generator = /generator client \{\n[^}]+\}/;
if (!generator.test(schema)) {
  throw new Error("No se encontró el generador de Prisma del proyecto.");
}
await mkdir(output, { recursive: true });
await writeFile(
  new URL("schema.prisma", output),
  schema.replace(
    generator,
    `generator client {
  provider = "prisma-client-js"
  output = "./prisma"
  engineType = "client"
}`
  )
);
const generated = spawnSync(
  process.execPath,
  [
    fileURLToPath(new URL("node_modules/prisma/build/index.js", root)),
    "generate",
    "--schema",
    "schema.prisma",
  ],
  { cwd: output, stdio: "inherit" }
);
if (generated.error) {
  throw generated.error;
}
process.exitCode = generated.status ?? 1;
