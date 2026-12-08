import "server-only";
import postgres from "postgres";
import { env } from "./env";

/**
 * One pool per server instance. `prepare: false` keeps us compatible with
 * transaction-mode poolers (Supabase Supavisor, Neon pooler, PgBouncer),
 * which serverless deployments need.
 */
type Sql = postgres.Sql<{ bigint: number }>;

const globalForDb = globalThis as unknown as { __dunesdaySql?: Sql };

function create(): Sql {
  return postgres(env().DATABASE_URL, {
    max: Number(process.env.DB_POOL_MAX ?? 5),
    prepare: false,
    idle_timeout: 20,
    connect_timeout: 10,
    onnotice: () => {},
    transform: postgres.camel,
    types: {
      // Money is stored in kobo as int8. Max value here is a few million, well
      // inside Number's safe range, so parse to number for ergonomic JSON.
      bigint: {
        to: 20,
        from: [20],
        serialize: (x: number) => String(x),
        parse: (x: string) => Number(x),
      },
    },
  }) as unknown as Sql;
}

export function db(): Sql {
  if (!globalForDb.__dunesdaySql) globalForDb.__dunesdaySql = create();
  return globalForDb.__dunesdaySql;
}

export type Tx = postgres.TransactionSql<{ bigint: number }>;
