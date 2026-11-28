import fs from "node:fs";
import path from "node:path";
import pg from "pg";

function loadDotEnv(filePath) {
  if (!fs.existsSync(filePath)) return {};
  const out = {};
  for (const line of fs.readFileSync(filePath, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq < 0) continue;
    const key = trimmed.slice(0, eq).trim();
    const val = trimmed
      .slice(eq + 1)
      .trim()
      .replace(/^["']|["']$/g, "");
    out[key] = val;
  }
  return out;
}

const env = { ...loadDotEnv(path.resolve(".env")), ...process.env };
const projectUrl = env.SUPABASE_PROJECT_URL || env.SUPABASE_URL || "";
const dbPassword = env.DB_PASSWORD || env.SUPABASE_DB_PASSWORD || "";
const explicitDbUrl = env.DATABASE_URL || "";

const projectRefMatch = projectUrl.match(/^https?:\/\/([a-z0-9-]+)\.supabase\.co/i);
const projectRef = projectRefMatch ? projectRefMatch[1] : "";

if (!explicitDbUrl && (!projectRef || !dbPassword)) {
  console.error("Missing DATABASE_URL or SUPABASE_PROJECT_URL + DB_PASSWORD in .env");
  process.exit(1);
}

const sql = fs.readFileSync(path.resolve("supabase/schema.sql"), "utf8");

const POOLER_REGIONS = [
  "ap-southeast-1",
  "us-east-1",
  "eu-west-1",
  "eu-central-1",
  "us-west-1",
  "us-east-2",
  "ap-northeast-1",
  "ap-south-1",
  "eu-west-2",
  "ap-southeast-2",
];

const candidates = explicitDbUrl
  ? [{ label: "DATABASE_URL", connectionString: explicitDbUrl }]
  : [
      {
        label: "Direct Postgres (5432)",
        host: `db.${projectRef}.supabase.co`,
        port: 5432,
        user: "postgres",
        password: dbPassword,
        database: "postgres",
        ssl: { rejectUnauthorized: false },
        connectionTimeoutMillis: 4000,
      },
      ...POOLER_REGIONS.flatMap((region) => [
        {
          label: `Supavisor aws-0-${region} (5432)`,
          host: `aws-0-${region}.pooler.supabase.com`,
          port: 5432,
          user: `postgres.${projectRef}`,
          password: dbPassword,
          database: "postgres",
          ssl: { rejectUnauthorized: false },
          connectionTimeoutMillis: 4000,
        },
        {
          label: `Supavisor aws-1-${region} (5432)`,
          host: `aws-1-${region}.pooler.supabase.com`,
          port: 5432,
          user: `postgres.${projectRef}`,
          password: dbPassword,
          database: "postgres",
          ssl: { rejectUnauthorized: false },
          connectionTimeoutMillis: 4000,
        },
      ]),
    ];

let succeeded = false;
for (const cfg of candidates) {
  const client = new pg.Client(cfg);
  try {
    await client.connect();
    await client.query(sql);
    await client.query("NOTIFY pgrst, 'reload schema';");
    console.log(`Migration applied successfully via ${cfg.label}`);
    succeeded = true;
    break;
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    if (!/Tenant or user not found|ENOTFOUND/i.test(msg)) {
      console.error(`Connection failed (${cfg.label}):`, msg);
    }
  } finally {
    await client.end().catch(() => {});
  }
}

if (!succeeded) {
  console.error(
    "Could not connect to Postgres. Paste supabase/schema.sql into the Supabase SQL Editor or set DATABASE_URL."
  );
  process.exit(1);
}
