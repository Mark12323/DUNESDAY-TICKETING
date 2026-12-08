/**
 * Applies db/migrations/*.sql in order, each inside its own transaction,
 * and records them in schema_migrations. Safe to run repeatedly.
 *
 * Uses DIRECT_DATABASE_URL when set (migrations should not go through a
 * transaction-mode pooler), otherwise DATABASE_URL.
 *
 *   npm run db:migrate
 *   npm run db:migrate -- --seed-partners   (also loads the launch partner logos)
 */
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import postgres from "postgres";

const url = process.env.DIRECT_DATABASE_URL || process.env.DATABASE_URL;
if (!url) {
  console.error("DATABASE_URL (or DIRECT_DATABASE_URL) is not set");
  process.exit(1);
}

const sql = postgres(url, { max: 1, onnotice: () => {} });
const root = path.resolve(import.meta.dirname, "..");

async function main() {
  await sql`create table if not exists schema_migrations (
    name text primary key,
    applied_at timestamptz not null default now()
  )`;
  // Only one migrator at a time.
  await sql`select pg_advisory_lock(727274)`;

  const dir = path.join(root, "db", "migrations");
  const files = (await readdir(dir)).filter((f) => f.endsWith(".sql")).sort();
  const applied = new Set((await sql<{ name: string }[]>`select name from schema_migrations`).map((r) => r.name));

  for (const file of files) {
    if (applied.has(file)) continue;
    const body = await readFile(path.join(dir, file), "utf8");
    await sql.begin(async (tx) => {
      await tx.unsafe(body);
      await tx`insert into schema_migrations (name) values (${file})`;
    });
    console.log(`applied ${file}`);
  }

  if (process.argv.includes("--seed-partners")) {
    const launch = [
      { name: "Genesis Cinemas", file: "genesis-cinemas.png", url: null, sort: 1 },
      { name: "Spavecraft", file: "spavecraft.png", url: null, sort: 2 },
      { name: "Inspace", file: "inspace.png", url: null, sort: 3 },
    ];
    for (const p of launch) {
      const [exists] = await sql`select 1 from partners where name = ${p.name}`;
      if (exists) continue;
      const logo = await readFile(path.join(root, "db", "seed-logos", p.file));
      await sql`insert into partners (name, website_url, logo, logo_mime, sort_order)
                values (${p.name}, ${p.url}, ${logo}, 'image/png', ${p.sort})`;
      console.log(`seeded partner ${p.name}`);
    }
  }

  await sql`select pg_advisory_unlock(727274)`;
  console.log("database is up to date");
}

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => sql.end());
