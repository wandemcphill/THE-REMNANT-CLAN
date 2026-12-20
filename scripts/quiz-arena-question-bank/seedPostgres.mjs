/**
 * Idempotent PostgreSQL seeder for the 13 private TRC Quiz Arena question shards
 * (`data/trc-quiz-arena/shards/*.json`).
 *
 * Refuses non-loopback databases unless `--allow-remote` is explicitly supplied.
 *
 * Usage:
 *   TRC_TEST_DATABASE_URL=postgresql://postgres:...@127.0.0.1:5432/trc_replay node scripts/quiz-arena-question-bank/seedPostgres.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { isIP } from "node:net";
import pg from "pg";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..");
const SHARDS_DIR = path.join(ROOT, "data", "trc-quiz-arena", "shards");
const ALLOW_REMOTE = process.argv.includes("--allow-remote");

function parseSafePgConfig(raw) {
  if (!raw) throw new Error("Set TRC_TEST_DATABASE_URL or DATABASE_URL.");
  const url = new URL(raw);
  const host = url.hostname.replace(/^\[|\]$/g, "");
  const isLoopback = host === "localhost" || (isIP(host) === 4 && host.startsWith("127.")) || host === "::1";
  if (!isLoopback && !ALLOW_REMOTE) {
    throw new Error(`Refusing non-loopback target host "${host}" without --allow-remote.`);
  }
  return {
    host,
    port: url.port ? Number(url.port) : 5432,
    user: decodeURIComponent(url.username || "postgres"),
    password: decodeURIComponent(url.password || ""),
    database: decodeURIComponent(url.pathname.replace(/^\//, "")) || "postgres",
    ssl: isLoopback ? false : { rejectUnauthorized: true },
  };
}

export async function seedQuizArenaQuestionsToPg(client, shardsDir = SHARDS_DIR) {
  const files = fs.readdirSync(shardsDir).filter((f) => f.endsWith(".json")).sort();
  let inserted = 0;

  await client.query("begin");
  try {
    for (const file of files) {
      const records = JSON.parse(fs.readFileSync(path.join(shardsDir, file), "utf8"));
      const chunkSize = 400;
      for (let i = 0; i < records.length; i += chunkSize) {
        const chunk = records.slice(i, i + chunkSize).map((q) => ({
          id: q.id,
          canonical_fact_id: q.canonicalFactId || q.id,
          category: q.category,
          subcategory: q.subcategory || q.category,
          topic: q.topic || "",
          difficulty: q.difficulty,
          country_iso2: q.countryCode ?? null,
          flag_asset_path: q.flagAssetPath ?? null,
          prompt: q.prompt,
          options: q.options,
          correct_index: q.correctIndex,
          explanation: q.explanation,
          source_id: q.sourceRef?.sourceId || "verified-reference",
          source_record_id: q.sourceRef?.recordId || q.id,
          reference_year: typeof q.sourceRef?.referenceYear === "number" ? q.sourceRef.referenceYear : null,
          licence: q.licence || "Open Reference",
          attribution: q.attribution || "TRC Quiz Arena Editorial",
          verification_status: q.verificationStatus || "verified",
          published: q.published !== false,
          version: "2.0.0",
        }));

        await client.query(
          `insert into public.trc_quiz_arena_questions (
            id, canonical_fact_id, category, subcategory, topic, difficulty,
            country_iso2, flag_asset_path, prompt, options, correct_index, explanation,
            source_id, source_record_id, reference_year, licence, attribution,
            verification_status, published, version
          )
          select
            r.id, r.canonical_fact_id, r.category, r.subcategory, r.topic, r.difficulty,
            r.country_iso2, r.flag_asset_path, r.prompt, r.options, r.correct_index, r.explanation,
            r.source_id, r.source_record_id, r.reference_year, r.licence, r.attribution,
            r.verification_status, r.published, r.version
          from jsonb_to_recordset($1::jsonb) as r(
            id text,
            canonical_fact_id text,
            category text,
            subcategory text,
            topic text,
            difficulty text,
            country_iso2 text,
            flag_asset_path text,
            prompt text,
            options jsonb,
            correct_index smallint,
            explanation text,
            source_id text,
            source_record_id text,
            reference_year integer,
            licence text,
            attribution text,
            verification_status text,
            published boolean,
            version text
          )
          on conflict (id) do update set
            prompt = excluded.prompt,
            options = excluded.options,
            correct_index = excluded.correct_index,
            explanation = excluded.explanation,
            published = excluded.published,
            version = excluded.version`,
          [JSON.stringify(chunk)]
        );
        inserted += chunk.length;
      }
    }
    await client.query("commit");
  } catch (err) {
    await client.query("rollback");
    throw err;
  }

  return inserted;
}

const isMain = process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const url = process.env.TRC_TEST_DATABASE_URL || process.env.DATABASE_URL;
  const client = new pg.Client(parseSafePgConfig(url));
  await client.connect();
  try {
    const count = await seedQuizArenaQuestionsToPg(client);
    console.log(`Seeded/verified ${count} Quiz Arena questions into PostgreSQL.`);
  } finally {
    await client.end();
  }
}
