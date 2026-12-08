import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import postgres from "postgres";

/** Rebuilds the test database from the real migrations before the run. */
export default async function setup() {
  const url = process.env.TEST_DATABASE_URL ?? "postgres://postgres@localhost:5433/dunesday_test";
  const sql = postgres(url, { max: 1, onnotice: () => {} });
  await sql.unsafe("drop schema public cascade; create schema public;");
  const dir = path.resolve(import.meta.dirname, "..", "db", "migrations");
  for (const f of readdirSync(dir).filter((x) => x.endsWith(".sql")).sort()) {
    const body = readFileSync(path.join(dir, f), "utf8");
    await sql.begin((tx) => tx.unsafe(body));
  }
  await sql.end();
}
