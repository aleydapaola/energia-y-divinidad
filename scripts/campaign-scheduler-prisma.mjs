import { AsyncLocalStorage } from "node:async_hooks";

import { PrismaNeon } from "@prisma/adapter-neon";
import { PrismaClient } from "@prisma/client";

import { assertCampaignWorkerDatabase } from "./campaign-scheduler-environment.mjs";

const currentDatabase = new AsyncLocalStorage();

// Cloudflare sockets and pools belong to the alarm invocation that opened them.
export const prisma = new Proxy(
  {},
  {
    get(_target, property) {
      const db = currentDatabase.getStore();
      if (!db) {
        throw new Error("Acceso fuera de una ejecución del despachador de campañas.");
      }
      const value = Reflect.get(db, property, db);
      return typeof value === "function" ? value.bind(db) : value;
    },
  }
);

export async function withCampaignPrisma(env, run, options) {
  const expectedRole = assertCampaignWorkerDatabase(env, options);
  const adapter = new PrismaNeon({ connectionString: env.DATABASE_URL });
  const db = new PrismaClient({ adapter });
  try {
    return await currentDatabase.run(db, run, expectedRole);
  } finally {
    await db.$disconnect();
  }
}
