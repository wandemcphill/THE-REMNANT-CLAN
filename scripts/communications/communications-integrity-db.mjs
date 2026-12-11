/**
 * Communications integrity checks against a disposable local database.
 * The apply script must have run first. This file never opens a remote database.
 */
import pg from "pg";
import { createHmac, randomInt } from "node:crypto";
import { isIP } from "node:net";
import { metaSignatureValid, termiiSignatureValid, sharedSecretValid } from "../../src/lib/communications/provider-guards.mjs";

const PRODUCTION_REF = "jjpuqygbteoqeutgvuab";
const url = process.env.TRC_LOCAL_DATABASE_URL?.trim();
if (!url || (process.env.TRC_HARNESS_ENV || "").toLowerCase() !== "local" || url.includes(PRODUCTION_REF)) {
  console.error("Refusing communications harness without a local disposable database");
  process.exit(1);
}
const parsed = new URL(url);
const host = parsed.hostname.replace(/^\[|\]$/g, "").toLowerCase();
const dbName = decodeURIComponent(parsed.pathname.replace(/^\/+/, ""));
if (!["localhost", "127.0.0.1", "::1"].includes(host) || !["trc_test", "trc_comm_test"].includes(dbName)) {
  console.error("Refusing non-local communications harness target");
  process.exit(1);
}

const pool = new pg.Pool({ connectionString: url, max: 4 });
const db = await pool.connect();
const failures = [];
function check(name, condition, detail = "") {
  if (condition) {
    console.log("PASS", name);
    return;
  }
  failures.push(name);
  console.error("FAIL", name, detail);
}

async function serviceQuery(sql, params = []) {
  return db.query(sql, params);
}

async function asService() {
  await serviceQuery("select set_config('request.jwt.claim.role', 'service_role', false)");
  await serviceQuery("select set_config('request.jwt.claim.sub', '', false)");
}

function hmac(code) {
  return createHmac("sha256", "test-pepper").update(code).digest("hex");
}

async function userId(role = "member") {
  const id = (await serviceQuery(
    "insert into public.profiles (id, role, loyalty_points, raffle_tickets) values (gen_random_uuid(), $1, 0, 0) returning id",
    [role]
  )).rows[0].id;
  return id;
}

async function prefer(user, category, channel) {
  const client = await pool.connect();
  try {
    await client.query("begin");
    await client.query("select set_config('request.jwt.claim.sub', $1, true)", [user]);
    await client.query("select set_config('request.jwt.claim.role', 'authenticated', true)");
    await client.query("select public.trc_comm_set_preference($1, $2, true, 'test')", [category, channel]);
    await client.query("commit");
  } finally {
    client.release();
  }
}

await asService();
const endpoint = await serviceQuery("select inet_server_addr()::text as server, current_database() as db");
const server = String(endpoint.rows[0].server || "").replace(/^::ffff:/, "").split("/")[0];
if (!(server === "::1" || (isIP(server) === 4 && server.startsWith("127.")))) {
  console.error("Refusing non-loopback server", server);
  process.exit(1);
}
await serviceQuery(`
  update public.trc_comm_settings
  set test_mode = false,
      quiet_start = '00:00',
      quiet_end = '00:00',
      max_per_user_per_day = 100,
      daily_budget_minor = 100000,
      test_allowlist = '{}'
  where id = 'trc'
`);

const member = await userId();
const column = await serviceQuery(`
  select column_default from information_schema.columns
  where table_name = 'trc_comm_preferences' and column_name = 'opted_in'
`);
check("1 new consent defaults off", String(column.rows[0].column_default).includes("false"));

await serviceQuery(
  `insert into public.member_audience_crm (user_id, opt_in_whatsapp, opt_in_email, phone_e164, phone_verified_at, email)
   values ($1, true, true, '+2348011111111', now(), 'legacy@example.com')`,
  [member]
);
await serviceQuery(
  `select public.trc_comm_enqueue($1, 'host_live', 'live_alerts', 'whatsapp', 'trc_host_live', '{"title":"Live","url":"/live"}'::jsonb, '/live', $2, $3, null)`,
  [member, `legacy:${member}`, member]
);
const legacy = await serviceQuery(
  "select status, last_error from public.trc_comm_messages where idempotency_key = $1",
  [`legacy:${member}`]
);
check("2 legacy CRM opt-in cannot authorise delivery", legacy.rows[0].status === "suppressed" && String(legacy.rows[0].last_error || "").includes("consent"));

await prefer(member, "live_alerts", "in_app");
const audits = await serviceQuery(
  "select count(*)::int as total, bool_and(consent_text is not null and consent_version is not null) as complete from public.trc_comm_consent_events where user_id = $1",
  [member]
);
check("3 explicit consent creates an audit record", audits.rows[0].total >= 1 && audits.rows[0].complete === true);

const opted = await userId();
await prefer(opted, "live_alerts", "whatsapp");
await prefer(opted, "live_alerts", "sms");
await serviceQuery(
  `insert into public.member_audience_crm (user_id, phone_e164, phone_verified_at)
   values ($1, '+2348022222222', now())
   on conflict (user_id) do update set phone_e164 = excluded.phone_e164, phone_verified_at = excluded.phone_verified_at`,
  [opted]
);
await serviceQuery(
  `select public.trc_comm_enqueue($1, 'host_live', 'live_alerts', 'whatsapp', 'trc_host_live', '{"title":"Live","url":"/live"}'::jsonb, '/live', $2, $1, null)`,
  [opted, `wa:${opted}`]
);
await serviceQuery(
  `select public.trc_comm_enqueue($1, 'host_live', 'live_alerts', 'sms', 'trc_host_live', '{"title":"Live","url":"/live"}'::jsonb, '/live', $2, $1, null)`,
  [opted, `sms:${opted}`]
);
await serviceQuery("select public.trc_comm_apply_channel_opt_out($1, 'whatsapp', 'whatsapp_stop')", [opted]);
const wa = await serviceQuery("select status from public.trc_comm_messages where idempotency_key = $1", [`wa:${opted}`]);
const sms = await serviceQuery("select status from public.trc_comm_messages where idempotency_key = $1", [`sms:${opted}`]);
const smsPref = await serviceQuery(
  "select opted_in from public.trc_comm_preferences where user_id = $1 and channel = 'sms' and category = 'live_alerts'",
  [opted]
);
check("4 WhatsApp opt-out suppresses WhatsApp and leaves SMS", wa.rows[0].status === "suppressed" && sms.rows[0].status === "pending" && smsPref.rows[0].opted_in === true);

const reader = await pool.connect();
try {
  await reader.query("begin");
  await reader.query("set local role authenticated");
  await reader.query("select set_config('request.jwt.claim.sub', $1, true)", [member]);
  let denied = false;
  await reader.query("savepoint member_reads");
  try {
    await reader.query("select code_hash from public.trc_comm_phone_challenges");
  } catch (error) {
    denied = /permission denied/i.test(error.message);
    await reader.query("rollback to savepoint member_reads");
  }
  let insertDenied = false;
  let insertError = "";
  await reader.query("savepoint member_writes");
  try {
    await reader.query(
      "insert into public.trc_comm_preferences (user_id, category, channel, opted_in) values ($1, 'live_alerts', 'email', true)",
      [member]
    );
  } catch (error) {
    insertError = error.message;
    insertDenied = /permission denied|row-level security/i.test(error.message);
    await reader.query("rollback to savepoint member_writes");
  }
  await reader.query("rollback");
  check("5 OTP cannot be read by the member", denied);
  check("11b members cannot write preferences directly", insertDenied, insertError);
} finally {
  reader.release();
}

const phoneUser = await userId();
const code = randomInt(0, 1000000).toString().padStart(6, "0");
const reserved = await serviceQuery("select public.trc_comm_phone_otp_reserve($1, $2) as result", [phoneUser, "08033333333"]);
check("8a reserve does not verify the phone", reserved.rows[0].result.ok === true && reserved.rows[0].result.verified === false);
const beforeStore = await serviceQuery("select phone_verified_at from public.member_audience_crm where user_id = $1", [phoneUser]);
check("8b a rejected provider stores nothing that can confirm", beforeStore.rowCount === 0);
const missing = await serviceQuery("select public.trc_comm_phone_otp_confirm($1, $2, $3) as result", [phoneUser, "+2348033333333", hmac(code)]);
check("8c confirmation fails before a stored challenge", missing.rows[0].result.verified === false);
const stored = await serviceQuery("select public.trc_comm_phone_otp_store($1, $2, $3) as result", [phoneUser, "+2348033333333", hmac(code)]);
check("8d store response hides the HMAC", stored.rows[0].result.stored === true && !JSON.stringify(stored.rows[0].result).includes(hmac(code)));
const unverified = await serviceQuery("select phone_verified_at from public.member_audience_crm where user_id = $1", [phoneUser]);
check("8e saving the number does not mark it verified", unverified.rows[0].phone_verified_at == null);
await serviceQuery("update public.trc_comm_phone_challenges set expires_at = now() - interval '1 minute' where user_id = $1", [phoneUser]);
const expired = await serviceQuery("select public.trc_comm_phone_otp_confirm($1, $2, $3) as result", [phoneUser, "+2348033333333", hmac(code)]);
check("6 OTP expiry is enforced", expired.rows[0].result.reason === "expired");

const limited = await userId();
await serviceQuery("select public.trc_comm_phone_otp_store($1, '+2348044444444', $2)", [limited, hmac("111111")]);
let lastReason = "";
for (let attempt = 0; attempt < 5; attempt += 1) {
  const result = await serviceQuery("select public.trc_comm_phone_otp_confirm($1, '+2348044444444', $2) as result", [limited, hmac("000000")]);
  lastReason = result.rows[0].result.reason;
}
const locked = await serviceQuery("select public.trc_comm_phone_otp_confirm($1, '+2348044444444', $2) as result", [limited, hmac("111111")]);
check("6b OTP attempt limit invalidates the code", lastReason === "mismatch" && locked.rows[0].result.verified === false);

const once = await userId();
await serviceQuery("select public.trc_comm_phone_otp_store($1, '+2348055555555', $2)", [once, hmac("222222")]);
const first = await serviceQuery("select public.trc_comm_phone_otp_confirm($1, '+2348055555555', $2) as result", [once, hmac("222222")]);
const second = await serviceQuery("select public.trc_comm_phone_otp_confirm($1, '+2348055555555', $2) as result", [once, hmac("222222")]);
const verified = await serviceQuery("select phone_verified_at is not null as ok from public.member_audience_crm where user_id = $1", [once]);
check("7 OTP cannot be reused and verifies only after confirmation", first.rows[0].result.verified === true && second.rows[0].result.verified === false && verified.rows[0].ok === true);

await serviceQuery("update public.trc_comm_messages set next_attempt_at = now() + interval '2 days' where status = 'pending'");
const claimedUser = await userId();
await prefer(claimedUser, "competition_raffle", "in_app");
await serviceQuery(
  `select public.trc_comm_enqueue($1, 'voting_open', 'competition_raffle', 'in_app', 'trc_voting_open', '{"title":"Vote","url":"/battles"}'::jsonb, '/battles', $2, $1, null)`,
  [claimedUser, `claim:${claimedUser}`]
);
const message = await serviceQuery("select id from public.trc_comm_messages where idempotency_key = $1", [`claim:${claimedUser}`]);
const left = await pool.connect();
const right = await pool.connect();
try {
  await left.query("select set_config('request.jwt.claim.role', 'service_role', false)");
  await right.query("select set_config('request.jwt.claim.role', 'service_role', false)");
  await left.query("begin");
  await right.query("begin");
  const [a, b] = await Promise.all([
    left.query("select message_id from public.trc_comm_claim_due(5, 'left')"),
    right.query("select message_id from public.trc_comm_claim_due(5, 'right')"),
  ]);
  await left.query("commit");
  await right.query("commit");
  const ids = [...a.rows, ...b.rows].map((row) => row.message_id).filter((id) => id === message.rows[0].id);
  check("9 concurrent workers claim a message once", ids.length === 1);
} finally {
  left.release();
  right.release();
}

const retryUser = await userId();
await prefer(retryUser, "competition_raffle", "in_app");
await serviceQuery(
  `select public.trc_comm_enqueue($1, 'voting_open', 'competition_raffle', 'in_app', 'trc_voting_open', '{"title":"Vote","url":"/battles"}'::jsonb, '/battles', $2, $1, null)`,
  [retryUser, `retry:${retryUser}`]
);
const retryId = (await serviceQuery("select id from public.trc_comm_messages where idempotency_key = $1", [`retry:${retryUser}`])).rows[0].id;
await serviceQuery("update public.trc_comm_messages set next_attempt_at = now() + interval '2 days' where status = 'pending' and id <> $1", [retryId]);
await serviceQuery("update public.trc_comm_messages set status = 'processing', locked_until = now() + interval '2 minutes' where id = $1", [retryId]);
await serviceQuery("select public.trc_comm_mark_result($1, 'failed', null, 'temporary', false, null)", [retryId]);
const tooSoon = await serviceQuery("select message_id from public.trc_comm_claim_due(20, 'retry') where message_id = $1", [retryId]);
await serviceQuery("update public.trc_comm_messages set next_attempt_at = now() - interval '1 second' where id = $1", [retryId]);
const due = await serviceQuery("select message_id from public.trc_comm_claim_due(20, 'retry-due') where message_id = $1", [retryId]);
check("10 retry scheduling is honoured", tooSoon.rowCount === 0 && due.rowCount === 1);

const permanentUser = await userId();
await prefer(permanentUser, "competition_raffle", "in_app");
await serviceQuery(
  `select public.trc_comm_enqueue($1, 'voting_open', 'competition_raffle', 'in_app', 'trc_voting_open', '{"title":"Vote","url":"/battles"}'::jsonb, '/battles', $2, $1, null)`,
  [permanentUser, `perm:${permanentUser}`]
);
const permanentId = (await serviceQuery("select id from public.trc_comm_messages where idempotency_key = $1", [`perm:${permanentUser}`])).rows[0].id;
await serviceQuery("update public.trc_comm_messages set status = 'processing' where id = $1", [permanentId]);
await serviceQuery("select public.trc_comm_mark_result($1, 'failed', null, 'permanent', true, null)", [permanentId]);
const permanentClaim = await serviceQuery("select message_id from public.trc_comm_claim_due(20, 'perm') where message_id = $1", [permanentId]);
check("11 permanent failures stop retrying", permanentClaim.rowCount === 0);

const quietUser = await userId();
await prefer(quietUser, "competition_raffle", "in_app");
await serviceQuery("update public.trc_comm_messages set next_attempt_at = now() + interval '2 days' where status = 'pending'");
await serviceQuery(`
  update public.trc_comm_settings
  set quiet_start = ((now() at time zone 'Africa/Lagos') - interval '30 minutes')::time,
      quiet_end = ((now() at time zone 'Africa/Lagos') + interval '30 minutes')::time
  where id = 'trc'
`);
await serviceQuery(
  `select public.trc_comm_enqueue($1, 'voting_open', 'competition_raffle', 'in_app', 'trc_voting_open', '{"title":"Vote","url":"/battles"}'::jsonb, '/battles', $2, $1, null)`,
  [quietUser, `quiet:${quietUser}`]
);
const quietId = (await serviceQuery("select id from public.trc_comm_messages where idempotency_key = $1", [`quiet:${quietUser}`])).rows[0].id;
await serviceQuery("select public.trc_comm_claim_due(50, 'quiet')");
const quietRow = await serviceQuery("select status, next_attempt_at > now() as deferred from public.trc_comm_messages where id = $1", [quietId]);
check("12 quiet-hour messages are deferred", quietRow.rows[0].status === "pending" && quietRow.rows[0].deferred === true);
await serviceQuery("update public.trc_comm_settings set quiet_start = '00:00', quiet_end = '00:00' where id = 'trc'");

await serviceQuery("update public.trc_comm_messages set next_attempt_at = now() + interval '2 days' where status = 'pending'");
await serviceQuery("update public.trc_comm_settings set daily_budget_minor = 100 where id = 'trc'");
await serviceQuery(
  `insert into public.trc_comm_rate_card (channel, category, cost_minor) values ('sms', 'competition_raffle', 80)
   on conflict (channel, category) do update set cost_minor = 80`
);
const budgetA = await userId();
const budgetB = await userId();
for (const person of [budgetA, budgetB]) {
  await prefer(person, "competition_raffle", "sms");
  await serviceQuery(
    `insert into public.member_audience_crm (user_id, phone_e164, phone_verified_at)
     values ($1, $2, now())
     on conflict (user_id) do update set phone_e164 = excluded.phone_e164, phone_verified_at = now()`,
    [person, person === budgetA ? "+2348066666666" : "+2348077777777"]
  );
  await serviceQuery(
    `select public.trc_comm_enqueue($1, 'voting_open', 'competition_raffle', 'sms', 'trc_voting_open', '{"title":"Vote","url":"/battles"}'::jsonb, '/battles', $2, $1, null)`,
    [person, `budget:${person}`]
  );
}
const budgetLeft = await pool.connect();
const budgetRight = await pool.connect();
try {
  await budgetLeft.query("select set_config('request.jwt.claim.role', 'service_role', false)");
  await budgetRight.query("select set_config('request.jwt.claim.role', 'service_role', false)");
  await Promise.all([
    budgetLeft.query("select message_id from public.trc_comm_claim_due(1, 'budget-a')"),
    budgetRight.query("select message_id from public.trc_comm_claim_due(1, 'budget-b')"),
  ]);
} finally {
  budgetLeft.release();
  budgetRight.release();
}
const spent = await serviceQuery("select spent_minor from public.trc_comm_spend_daily where spend_day = private.trc_comm_local_day()");
const budgetStates = await serviceQuery(
  "select status from public.trc_comm_messages where idempotency_key like 'budget:%' order by status"
);
check(
  "13 daily budgets are enforced under concurrency",
  Number(spent.rows[0].spent_minor) <= 100 && budgetStates.rows.filter((row) => row.status === "processing").length <= 1
);
await serviceQuery("update public.trc_comm_settings set daily_budget_minor = 100000 where id = 'trc'");

await serviceQuery("update public.trc_comm_messages set next_attempt_at = now() + interval '2 days' where status = 'pending'");
await serviceQuery("update public.trc_comm_settings set max_per_user_per_day = 1 where id = 'trc'");
const frequent = await userId();
await prefer(frequent, "competition_raffle", "in_app");
await prefer(frequent, "competition_raffle", "push");
await serviceQuery(
  `select public.trc_comm_enqueue($1, 'voting_open', 'competition_raffle', 'in_app', 'trc_voting_open', '{"title":"Vote","url":"/battles"}'::jsonb, '/battles', $2, $1, null)`,
  [frequent, `freq-a:${frequent}`]
);
await serviceQuery(
  `select public.trc_comm_enqueue($1, 'voting_open', 'competition_raffle', 'push', 'trc_voting_open', '{"title":"Vote","url":"/battles"}'::jsonb, '/battles', $2, $1, null)`,
  [frequent, `freq-b:${frequent}`]
);
await serviceQuery("select public.trc_comm_claim_due(10, 'freq')");
const freqProcessing = await serviceQuery(
  "select count(*)::int as total from public.trc_comm_messages where recipient_user_id = $1 and idempotency_key like 'freq-%' and status = 'processing'",
  [frequent]
);
check("14 per-user frequency limits are enforced", freqProcessing.rows[0].total === 1);
await serviceQuery("update public.trc_comm_settings set max_per_user_per_day = 100 where id = 'trc'");

const realRecipient = await userId();
const allowUser = await userId();
await prefer(realRecipient, "live_alerts", "in_app");
await prefer(allowUser, "live_alerts", "in_app");
const liveHost = await userId();
await serviceQuery(
  "insert into public.trc_page_follows (follower_user_id, target_type, target_id) values ($1, 'member', $2), ($3, 'member', $2)",
  [realRecipient, liveHost, allowUser]
);
await serviceQuery("update public.trc_comm_settings set test_mode = true, test_allowlist = array[$1]::uuid[] where id = 'trc'", [allowUser]);
const blocked = await serviceQuery(
  "select public.trc_comm_fanout('host_live', $1, 'Live', '/live') as result",
  [liveHost]
);
const testRows = await serviceQuery("select public.trc_comm_test_deliver('host_live', $1, 'Live', '/live', array['in_app']) as result", [liveHost]);
const realPending = await serviceQuery(
  "select count(*)::int as total from public.trc_comm_messages where recipient_user_id = $1 and event_type = 'host_live' and status = 'pending' and is_test = false",
  [realRecipient]
);
const allowPending = await serviceQuery(
  "select count(*)::int as total from public.trc_comm_messages where recipient_user_id = $1 and is_test = true and status = 'pending'",
  [allowUser]
);
check(
  "15 test campaigns never reach real recipients",
  blocked.rows[0].result.blocked === true && realPending.rows[0].total === 0 && allowPending.rows[0].total === 1 && testRows.rows[0].result.test === true
);
await serviceQuery("update public.trc_comm_settings set test_mode = false where id = 'trc'");

const inboxUser = await userId();
await prefer(inboxUser, "competition_raffle", "in_app");
await serviceQuery(
  `select public.trc_comm_enqueue($1, 'results_published', 'competition_raffle', 'in_app', 'trc_round_results', '{"title":"Results","url":"/battles"}'::jsonb, '/battles', $2, $1, null)`,
  [inboxUser, `inbox:${inboxUser}`]
);
const inboxId = (await serviceQuery("select id from public.trc_comm_messages where idempotency_key = $1", [`inbox:${inboxUser}`])).rows[0].id;
await serviceQuery("update public.trc_comm_messages set next_attempt_at = now() + interval '2 days' where status = 'pending' and id <> $1", [inboxId]);
await serviceQuery("select public.trc_comm_claim_due(5, 'inbox')");
const committed = await serviceQuery("select public.trc_comm_commit_in_app($1) as result", [inboxId]);
const again = await serviceQuery("select public.trc_comm_commit_in_app($1) as result", [inboxId]);
const notes = await serviceQuery("select count(*)::int as total from public.trc_notifications where idempotency_key = $1", [`comm:${inboxId}`]);
check(
  "16 in-app messages appear once in trc_notifications",
  committed.rows[0].result.ok === true && again.rows[0].result.idempotent === true && notes.rows[0].total === 1
);

const affiliate = (await serviceQuery(
  "insert into public.affiliate_communities (slug, community_name, is_live_now) values ($1, 'North', false) returning id",
  [`north-${Date.now()}`]
)).rows[0].id;
const follower = await userId();
const stranger = await userId();
const wrongType = await userId();
await prefer(follower, "live_alerts", "in_app");
await prefer(stranger, "live_alerts", "in_app");
await prefer(wrongType, "live_alerts", "in_app");
await serviceQuery("insert into public.trc_page_follows (follower_user_id, target_type, target_id) values ($1, 'affiliate', $2)", [follower, affiliate]);
await serviceQuery("insert into public.trc_page_follows (follower_user_id, target_type, target_id) values ($1, 'member', $2)", [wrongType, affiliate]);
await serviceQuery("update public.affiliate_communities set is_live_now = true, live_title = 'North live' where id = $1", [affiliate]);
await serviceQuery("update public.affiliate_communities set live_title = 'Still live' where id = $1", [affiliate]);
const liveRows = await serviceQuery(
  "select recipient_user_id, template_key, status from public.trc_comm_messages where event_type = 'affiliate_live' and context_id = $1",
  [affiliate]
);
check(
  "17 affiliate LIVE updates notify only followers",
  liveRows.rows.length === 1 && liveRows.rows[0].recipient_user_id === follower && liveRows.rows[0].template_key === "trc_affiliate_live"
);
check("18 saving an already-live affiliate does not repeat", liveRows.rows.length === 1);
await serviceQuery("update public.affiliate_communities set is_live_now = false where id = $1", [affiliate]);
const offline = await serviceQuery(
  "select status from public.trc_comm_messages where event_type = 'affiliate_live' and context_id = $1",
  [affiliate]
);
check("18b going offline suppresses the unsent alert", offline.rows[0].status === "suppressed");

const contestHost = await userId();
const contestant = await userId();
await prefer(contestant, "competition_raffle", "in_app");
await serviceQuery("insert into public.trc_page_follows (follower_user_id, target_type, target_id) values ($1, 'member', $2)", [contestant, contestHost]);
const eventId = (await serviceQuery(
  "insert into public.box_events (title, status, host_page_type, host_page_id) values ('Quarter final', 'open', 'main', $1) returning id",
  [contestHost]
)).rows[0].id;
await serviceQuery("insert into public.box_applications (event_id, user_id, status) values ($1, $2, 'approved')", [eventId, contestant]);
await serviceQuery("update public.box_events set status = 'voting', voting_closes_at = now() + interval '2 hours' where id = $1", [eventId]);
const published = await serviceQuery(
  "select template_key from public.trc_comm_messages where event_type = 'competition_published' and context_id = $1",
  [eventId]
);
const opened = await serviceQuery(
  "select template_key from public.trc_comm_messages where event_type = 'voting_open' and context_id = $1",
  [eventId]
);
check(
  "19 voting events use their own templates",
  published.rows[0].template_key === "trc_competition_published" && opened.rows[0].template_key === "trc_voting_open"
);
const early = await serviceQuery("select public.trc_comm_enqueue_due_reminders() as result");
await serviceQuery("update public.box_events set voting_closes_at = now() + interval '20 minutes' where id = $1", [eventId]);
const dueReminder = await serviceQuery("select public.trc_comm_enqueue_due_reminders() as result");
const reminderRows = await serviceQuery(
  "select template_key from public.trc_comm_messages where event_type = 'voting_closing' and context_id = $1",
  [eventId]
);
const repeated = await serviceQuery("select public.trc_comm_enqueue_due_reminders() as result");
check(
  "20 voting closing reminders are scheduled once inside the lead window",
  early.rows[0].result.voting_closing === 0 && dueReminder.rows[0].result.voting_closing >= 1 && reminderRows.rows[0].template_key === "trc_voting_closing" && repeated.rows[0].result.voting_closing === 0
);

const previous = eventId;
const nextRound = (await serviceQuery(
  "insert into public.box_events (title, status, host_page_type, host_page_id, previous_event_id) values ('Semi final', 'open', 'main', $1, $2) returning id",
  [contestHost, previous]
)).rows[0].id;
const nextRows = await serviceQuery(
  "select template_key, recipient_user_id from public.trc_comm_messages where event_type = 'next_round' and context_id = $1",
  [nextRound]
);
check(
  "21 next-round events reach the previous round applicants",
  nextRows.rows.length === 1 && nextRows.rows[0].template_key === "trc_next_round" && nextRows.rows[0].recipient_user_id === contestant
);

const winner = await userId();
const loser = await userId();
await prefer(winner, "competition_raffle", "in_app");
await prefer(loser, "competition_raffle", "in_app");
const draw = (await serviceQuery(
  "insert into public.trc_raffle_draws (weekday, ticket_price, winner_count, draw_time_local, status, draw_at) values (1, 100, 1, '20:00', 'closed', now()) returning id"
)).rows[0].id;
const winnerTicket = (await serviceQuery(
  "insert into public.trc_raffle_tickets (draw_id, user_id, ticket_number) values ($1, $2, 1) returning id",
  [draw, winner]
)).rows[0].id;
await serviceQuery("insert into public.trc_raffle_tickets (draw_id, user_id, ticket_number) values ($1, $2, 2)", [draw, loser]);
await serviceQuery(
  "insert into public.trc_raffle_results (draw_id, rank, ticket_id, winner_user_id, payout_amount) values ($1, 1, $2, $3, 500)",
  [draw, winnerTicket, winner]
);
await serviceQuery("update public.trc_raffle_draws set status = 'settled' where id = $1", [draw]);
const winnerMessage = await serviceQuery(
  "select template_key, template_variables->>'rank' as rank, template_variables->>'outcome' as outcome from public.trc_comm_messages where context_id = $1 and recipient_user_id = $2 and channel = 'in_app'",
  [draw, winner]
);
const loserMessage = await serviceQuery(
  "select template_key, template_variables->>'outcome' as outcome from public.trc_comm_messages where context_id = $1 and recipient_user_id = $2 and channel = 'in_app'",
  [draw, loser]
);
check(
  "22 raffle results follow the winner record",
  winnerMessage.rows[0].template_key === "trc_raffle_winner" &&
    winnerMessage.rows[0].rank === "1" &&
    loserMessage.rows[0].template_key === "trc_raffle_result" &&
    loserMessage.rows[0].outcome === "You were not selected"
);

const stopBody = JSON.stringify({ entry: [{ changes: [{ value: { messages: [{ from: "2348088888888", text: { body: "STOP" } }] } }] }] });
const secret = "meta-secret";
const badHeader = "sha256=deadbeef";
const goodHeader = `sha256=${createHmac("sha256", secret).update(stopBody).digest("hex")}`;
const beforeBad = await serviceQuery("select count(*)::int as total from public.trc_comm_consent_events where source = 'whatsapp_stop'");
if (metaSignatureValid(stopBody, badHeader, secret)) {
  await serviceQuery("select public.trc_comm_apply_channel_opt_out($1, 'whatsapp', 'whatsapp_stop')", [winner]);
}
const afterBad = await serviceQuery("select count(*)::int as total from public.trc_comm_consent_events where source = 'whatsapp_stop'");
check("23 and 25 invalid WhatsApp signatures do not opt anyone out", metaSignatureValid(stopBody, goodHeader, secret) && !metaSignatureValid(stopBody, badHeader, secret) && afterBad.rows[0].total === beforeBad.rows[0].total);
check("25b Termii and Africa's Talking secrets are rejected when they do not match", !termiiSignatureValid("{}", "nope", "secret") && !sharedSecretValid("guess", "secret"));

const smsStopUser = await userId();
await prefer(smsStopUser, "sponsor_marketing", "sms");
await prefer(smsStopUser, "sponsor_marketing", "whatsapp");
await serviceQuery("select public.trc_comm_apply_channel_opt_out($1, 'sms', 'sms_stop')", [smsStopUser]);
const smsOff = await serviceQuery(
  "select channel, bool_and(opted_in) as opted from public.trc_comm_preferences where user_id = $1 and category = 'sponsor_marketing' group by channel order by channel",
  [smsStopUser]
);
const smsState = Object.fromEntries(smsOff.rows.map((row) => [row.channel, row.opted]));
check("24 SMS STOP suppresses SMS marketing only", smsState.sms === false && smsState.whatsapp === true);

const pushUser = await userId();
await serviceQuery(
  "insert into public.trc_push_subscriptions (user_id, endpoint, p256dh, auth) values ($1, 'https://push.example/gone', 'k', 'a')",
  [pushUser]
);
await serviceQuery("select public.trc_comm_disable_push('https://push.example/gone')");
const disabled = await serviceQuery("select disabled_at is not null as off from public.trc_push_subscriptions where endpoint = 'https://push.example/gone'");
check("26 invalid push subscriptions are disabled", disabled.rows[0].off === true);

const sponsorFan = await userId("partner");
let sponsorBlocked = false;
const sponsorClient = await pool.connect();
try {
  await sponsorClient.query("begin");
  await sponsorClient.query("select set_config('request.jwt.claim.sub', $1, true)", [sponsorFan]);
  await sponsorClient.query("select set_config('request.jwt.claim.role', 'authenticated', true)");
  try {
    await sponsorClient.query("select public.trc_comm_fanout('sponsor_campaign_active', $1, 'Offer', '/campaigns')", [sponsorFan]);
  } catch (error) {
    sponsorBlocked = /sponsor/i.test(error.message);
  }
  await sponsorClient.query("rollback");
} finally {
  sponsorClient.release();
}
const sponsorOnly = await userId();
await prefer(sponsorOnly, "competition_raffle", "in_app");
await serviceQuery("select public.trc_comm_fanout('sponsor_campaign_active', $1, 'Offer', '/campaigns')", [sponsorOnly]);
const sponsorPending = await serviceQuery(
  "select count(*)::int as total from public.trc_comm_messages where recipient_user_id = $1 and event_type = 'sponsor_campaign_active' and status = 'pending'",
  [sponsorOnly]
);
check("27 sponsor marketing requires sponsor-category consent and sponsors cannot broadcast", sponsorBlocked && sponsorPending.rows[0].total === 0);

const exhaustUser = await userId();
await prefer(exhaustUser, "competition_raffle", "in_app");
await serviceQuery(
  `select public.trc_comm_enqueue($1, 'voting_open', 'competition_raffle', 'in_app', 'trc_voting_open', '{"title":"Vote","url":"/battles"}'::jsonb, '/battles', $2, $1, null)`,
  [exhaustUser, `exhaust:${exhaustUser}`]
);
const exhaustId = (await serviceQuery("select id from public.trc_comm_messages where idempotency_key = $1", [`exhaust:${exhaustUser}`])).rows[0].id;
// attempt_count starts at 0; mark_result requeues while attempt_count < 4, then the next failure is terminal.
for (let attempt = 0; attempt < 5; attempt += 1) {
  await serviceQuery("update public.trc_comm_messages set status = 'processing', locked_until = now() + interval '2 minutes' where id = $1", [exhaustId]);
  await serviceQuery("select public.trc_comm_mark_result($1, 'failed', null, $2, false, null)", [exhaustId, `temporary-${attempt}`]);
  await serviceQuery("update public.trc_comm_messages set next_attempt_at = now() - interval '1 second' where id = $1 and status = 'pending'", [exhaustId]);
}
const exhausted = await serviceQuery(
  "select status, permanent_failure, attempt_count from public.trc_comm_messages where id = $1",
  [exhaustId]
);
const exhaustClaim = await serviceQuery("select message_id from public.trc_comm_claim_due(20, 'exhaust') where message_id = $1", [exhaustId]);
check(
  "28a five transient failures exhaust retries and stop reclaiming",
  exhausted.rows[0].status === "failed" &&
    exhausted.rows[0].permanent_failure === true &&
    Number(exhausted.rows[0].attempt_count) >= 4 &&
    exhaustClaim.rowCount === 0
);

const requeueUser = await userId();
await prefer(requeueUser, "competition_raffle", "in_app");
await serviceQuery(
  `select public.trc_comm_enqueue($1, 'voting_open', 'competition_raffle', 'in_app', 'trc_voting_open', '{"title":"Vote","url":"/battles"}'::jsonb, '/battles', $2, $1, null)`,
  [requeueUser, `requeue:${requeueUser}`]
);
const requeueId = (await serviceQuery("select id from public.trc_comm_messages where idempotency_key = $1", [`requeue:${requeueUser}`])).rows[0].id;
await serviceQuery("update public.trc_comm_messages set status = 'processing' where id = $1", [requeueId]);
await serviceQuery("select public.trc_comm_mark_result($1, 'failed', null, 'temporary', false, null)", [requeueId]);
const deferred = await serviceQuery(
  "select status, next_attempt_at > now() as waiting, permanent_failure from public.trc_comm_messages where id = $1",
  [requeueId]
);
const beforeDue = await serviceQuery("select message_id from public.trc_comm_claim_due(20, 'requeue-before') where message_id = $1", [requeueId]);
const retryResult = await serviceQuery("select public.trc_comm_retry_transient(null) as result");
const afterRetry = await serviceQuery(
  "select next_attempt_at <= now() as due_now from public.trc_comm_messages where id = $1",
  [requeueId]
);
const quietDefer = await userId();
await prefer(quietDefer, "competition_raffle", "in_app");
await serviceQuery(
  `select public.trc_comm_enqueue($1, 'voting_open', 'competition_raffle', 'in_app', 'trc_voting_open', '{"title":"Vote","url":"/battles"}'::jsonb, '/battles', $2, $1, null)`,
  [quietDefer, `quiet-retry:${quietDefer}`]
);
const quietRetryId = (await serviceQuery("select id from public.trc_comm_messages where idempotency_key = $1", [`quiet-retry:${quietDefer}`])).rows[0].id;
await serviceQuery(
  `update public.trc_comm_messages
   set status = 'pending', permanent_failure = false, last_error = 'deferred for quiet hours', next_attempt_at = now() + interval '30 minutes'
   where id = $1`,
  [quietRetryId]
);
const quietRetry = await serviceQuery("select public.trc_comm_retry_transient(null) as result");
const quietStillDeferred = await serviceQuery(
  "select next_attempt_at > now() as waiting, last_error from public.trc_comm_messages where id = $1",
  [quietRetryId]
);
check(
  "28b retry_transient advances deferred failures and leaves quiet-hour deferrals alone",
  deferred.rows[0].status === "pending" &&
    deferred.rows[0].waiting === true &&
    deferred.rows[0].permanent_failure === false &&
    beforeDue.rowCount === 0 &&
    Number(retryResult.rows[0].result.requeued) >= 1 &&
    afterRetry.rows[0].due_now === true &&
    quietStillDeferred.rows[0].waiting === true &&
    quietStillDeferred.rows[0].last_error === "deferred for quiet hours"
);

// claim_due rechecks consent and suppresses before locking; preflight rechecks again for races after claim.
const consentDrop = await userId();
await prefer(consentDrop, "live_alerts", "whatsapp");
await serviceQuery(
  `insert into public.member_audience_crm (user_id, phone_e164, phone_verified_at)
   values ($1, '+2348099999999', now())
   on conflict (user_id) do update set phone_e164 = excluded.phone_e164, phone_verified_at = now()`,
  [consentDrop]
);
await serviceQuery(
  `select public.trc_comm_enqueue($1, 'host_live', 'live_alerts', 'whatsapp', 'trc_host_live', '{"title":"Live","url":"/live"}'::jsonb, '/live', $2, $1, null)`,
  [consentDrop, `consent-drop:${consentDrop}`]
);
const consentDropId = (await serviceQuery("select id from public.trc_comm_messages where idempotency_key = $1", [`consent-drop:${consentDrop}`])).rows[0].id;
await serviceQuery("update public.trc_comm_preferences set opted_in = false where user_id = $1 and category = 'live_alerts' and channel = 'whatsapp'", [consentDrop]);
await serviceQuery("update public.trc_comm_messages set next_attempt_at = now() + interval '2 days' where status = 'pending' and id <> $1", [consentDropId]);
await serviceQuery("update public.trc_comm_messages set next_attempt_at = now() - interval '1 second' where id = $1", [consentDropId]);
const claimAfterDrop = await serviceQuery("select message_id from public.trc_comm_claim_due(5, 'consent-drop') where message_id = $1", [consentDropId]);
const afterClaimConsent = await serviceQuery(
  "select status, last_error, permanent_failure from public.trc_comm_messages where id = $1",
  [consentDropId]
);
check(
  "28c withdrawn consent suppresses at claim_due before lock",
  claimAfterDrop.rowCount === 0 &&
    afterClaimConsent.rows[0].status === "suppressed" &&
    afterClaimConsent.rows[0].permanent_failure === true &&
    String(afterClaimConsent.rows[0].last_error || "").includes("consent")
);

const consentRace = await userId();
await prefer(consentRace, "live_alerts", "whatsapp");
await serviceQuery(
  `insert into public.member_audience_crm (user_id, phone_e164, phone_verified_at)
   values ($1, '+2348098888888', now())
   on conflict (user_id) do update set phone_e164 = excluded.phone_e164, phone_verified_at = now()`,
  [consentRace]
);
await serviceQuery(
  `select public.trc_comm_enqueue($1, 'host_live', 'live_alerts', 'whatsapp', 'trc_host_live', '{"title":"Live","url":"/live"}'::jsonb, '/live', $2, $1, null)`,
  [consentRace, `consent-race:${consentRace}`]
);
const consentRaceId = (await serviceQuery("select id from public.trc_comm_messages where idempotency_key = $1", [`consent-race:${consentRace}`])).rows[0].id;
await serviceQuery("update public.trc_comm_messages set next_attempt_at = now() + interval '2 days' where status = 'pending' and id <> $1", [consentRaceId]);
await serviceQuery("update public.trc_comm_messages set next_attempt_at = now() - interval '1 second' where id = $1", [consentRaceId]);
const claimedRace = await serviceQuery("select message_id from public.trc_comm_claim_due(5, 'consent-race') where message_id = $1", [consentRaceId]);
await serviceQuery("update public.trc_comm_preferences set opted_in = false where user_id = $1 and category = 'live_alerts' and channel = 'whatsapp'", [consentRace]);
const preflight = await serviceQuery("select public.trc_comm_preflight($1) as result", [consentRaceId]);
const afterPreflight = await serviceQuery(
  "select status, last_error, permanent_failure from public.trc_comm_messages where id = $1",
  [consentRaceId]
);
check(
  "28c2 withdrawn consent after claim is caught by preflight",
  claimedRace.rowCount === 1 &&
    preflight.rows[0].result.ok === false &&
    String(preflight.rows[0].result.reason || "").includes("consent") &&
    afterPreflight.rows[0].status === "suppressed" &&
    afterPreflight.rows[0].permanent_failure === true
);

const overview = await serviceQuery("select public.trc_comm_admin_overview(null, null, null, null, null) as result");
const dry = await serviceQuery("select public.trc_comm_dry_run('host_live', $1, 'Live', '/live', null) as result", [liveHost]);
const leaked = JSON.stringify(overview.rows[0].result) + JSON.stringify(dry.rows[0].result);
const overviewCounts = overview.rows[0].result.counts || {};
check(
  "28 admin and dry-run responses do not contain private contacts",
  !leaked.includes("+234") && !leaked.includes("code_hash") && !leaked.includes("@example.com") && dry.rows[0].result.inserted === false
);
check(
  "28d overview exposes failed and suppressed for terminal delivery visibility",
  Number(overviewCounts.failed || 0) + Number(overviewCounts.suppressed || 0) >= 1
);

db.release();
await pool.end();
if (failures.length) {
  console.error(`${failures.length} communications harness checks failed`);
  process.exit(1);
}
console.log("communications harness passed");
