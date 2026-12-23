import { drizzle, type LibSQLDatabase } from "drizzle-orm/libsql";
import * as schema from "./schema";

type Db = LibSQLDatabase<typeof schema>;

// On Cloudflare Workers, secrets are bindings. They are usually mirrored onto
// process.env, but read them from the Workers env module as a fallback. The
// specifier is a variable so the bundler and local Node dev leave it alone.
async function readWorkerEnv(): Promise<Record<string, string | undefined>> {
  try {
    const specifier = "cloudflare:workers";
    const mod = (await import(/* @vite-ignore */ specifier)) as {
      env?: Record<string, string | undefined>;
    };
    return mod.env ?? {};
  } catch {
    return {};
  }
}

export async function readSecret(name: string): Promise<string | undefined> {
  return process.env[name] ?? (await readWorkerEnv())[name];
}

async function createDb(): Promise<Db> {
  const url = (await readSecret("TURSO_DATABASE_URL")) ?? "file:./.data/venn.db";
  const authToken = await readSecret("TURSO_AUTH_TOKEN");

  const { createClient } = url.startsWith("file:")
    ? await import("@libsql/client")
    : await import("@libsql/client/web");
  const client = createClient(authToken ? { url, authToken } : { url });
  return drizzle(client, { schema });
}

let dbPromise: Promise<Db> | undefined;

// Created on first use, inside a request, so Worker secrets are available.
export function getDb(): Promise<Db> {
  dbPromise ??= createDb().catch((error) => {
    dbPromise = undefined;
    throw error;
  });
  return dbPromise;
}

export { schema };
