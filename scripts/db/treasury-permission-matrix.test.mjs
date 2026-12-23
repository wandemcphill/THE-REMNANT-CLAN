// FP-TREASURY: owner + delegated treasury permission matrix on disposable replay DB.
// Never production / remote. Does not flip payment_mode.
// Usage: TRC_TEST_DATABASE_URL=postgresql://trc@127.0.0.1:5432/trc_replay \
//   node scripts/db/treasury-permission-matrix.test.mjs
import pg from "pg";
import { randomUUID } from "node:crypto";

const url = process.env.TRC_TEST_DATABASE_URL;
if (!url) throw new Error("set TRC_TEST_DATABASE_URL");
const host = new URL(url).hostname;
if (!["localhost", "127.0.0.1", "::1"].includes(host)) {
  throw new Error("refusing non-loopback database");
}

const admin = new pg.Client({ connectionString: url });
await admin.connect();

const results = [];
function pass(name, ok, detail) {
  results.push({ name, ok: Boolean(ok), detail });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}  -- ${detail}`);
}

async function runAsAuth(userId, fn) {
  const c = new pg.Client({ connectionString: url });
  await c.connect();
  try {
    await c.query("begin");
    await c.query("set local role authenticated");
    await c.query("select set_config('request.jwt.claim.sub', $1, true)", [userId]);
    await c.query("select set_config('request.jwt.claim.role', 'authenticated', true)");
    await c.query("select set_config('request.jwt.claims', $1, true)", [
      JSON.stringify({ sub: userId, role: "authenticated" }),
    ]);
    const out = await fn(c);
    await c.query("commit");
    return out;
  } catch (err) {
    await c.query("rollback").catch(() => {});
    throw err;
  } finally {
    await c.end();
  }
}

async function seedProfileAsServiceRole(sql, values) {
  await admin.query("begin");
  try {
    await admin.query(
      "select set_config('request.jwt.claim.role', 'service_role', true), set_config('request.jwt.claims', $1, true)",
      [JSON.stringify({ role: "service_role" })]
    );
    await admin.query(sql, values);
    await admin.query("commit");
  } catch (err) {
    await admin.query("rollback").catch(() => {});
    throw err;
  }
}

async function makeUser(label, role = "member") {
  const id = randomUUID();
  await admin.query("insert into auth.users (id, email) values ($1, $2)", [
    id,
    `${label}-${id}@test.invalid`,
  ]);
  await seedProfileAsServiceRole(
    "insert into public.profiles (id, username, display_name, role) values ($1, $2, $3, $4)",
    [id, `${label}_${id.slice(0, 8)}`, label, role]
  );
  await admin.query("select public.trc_coin_ensure_member_classifications($1::uuid)", [id]);
  return id;
}

async function errOf(fn) {
  try {
    await fn();
    return "";
  } catch (e) {
    return e?.message || String(e);
  }
}

try {
  let ownerId = (
    await admin.query("select id from public.profiles where role = 'mumcy_imisi' limit 1")
  ).rows[0]?.id;
  if (!ownerId) {
    ownerId = await makeUser("mumcy_owner", "mumcy_imisi");
  }

  const existingOpen = await admin.query(
    "select quantity from public.trc_coin_opening_inventory where id = 'trc'"
  );
  if (existingOpen.rowCount === 0) {
    await runAsAuth(ownerId, (c) =>
      c.query("select public.trc_coin_approve_opening_inventory(1000000, 'Treasury matrix', $1)", [
        `open-${randomUUID()}`,
      ])
    );
  }

  // Keep payment_mode paused for evidence harnesses (do not flip live gateways).
  await admin.query(
    "update public.trc_coin_finance_settings set payment_mode = 'paused', paystack_enabled = false, korapay_enabled = false where id = 'trc'"
  );
  const mode = (
    await admin.query("select payment_mode from public.trc_coin_finance_settings where id = 'trc'")
  ).rows[0]?.payment_mode;
  pass("payment_mode remains paused", mode === "paused", `payment_mode=${mode}`);

  const recipientId = await makeUser("treasury_rcpt");
  await admin.query("select public.trc_coin_ensure_user_accounts($1::uuid, false)", [recipientId]);

  const chiefNoGrant = await makeUser("chief_nogrant", "chief_moderator");
  const chiefDelegate = await makeUser("chief_delegate", "chief_moderator");
  const plainMember = await makeUser("treasury_member");
  const preMintReconciliation = (
    await runAsAuth(ownerId, (c) => c.query("select public.trc_coin_reconcile_supply() as r"))
  ).rows[0].r;
  const preMintDiagnostics = (
    await admin.query(`
      select
        (select quantity from public.trc_coin_opening_inventory where id = 'trc') as opening_quantity,
        (select coalesce(sum(p.balance), 0) from public.trc_coin_balance_projections p join public.trc_coin_accounts a on a.id = p.account_id where a.account_kind = 'opening_contra') as opening_contra,
        (select coalesce(sum(p.balance), 0) from public.trc_coin_balance_projections p join public.trc_coin_accounts a on a.id = p.account_id where a.account_kind = 'mint_contra') as mint_contra,
        (select coalesce(sum(p.balance), 0) from public.trc_coin_balance_projections p join public.trc_coin_accounts a on a.id = p.account_id where a.account_kind not in ('opening_contra', 'mint_contra')) as non_contra,
        (select coalesce(sum(p.balance), 0) from public.trc_coin_balance_projections p) as total_all_accounts
    `)
  ).rows[0];
  console.log("PRE-MINT RECONCILIATION " + JSON.stringify(preMintReconciliation));
  console.log("PRE-MINT DIAGNOSTICS " + JSON.stringify(preMintDiagnostics));

  // --- Admin-only new-supply minting ---
  const secondOwnerId = await makeUser("mumcy_owner_second", "mumcy_imisi");
  const treasuryBeforeMint = (
    await admin.query(
      "select balance from public.trc_coin_balance_projections bp join public.trc_coin_accounts a on a.id = bp.account_id where a.code = $1",
      ["platform:trc_coin:treasury"]
    )
  ).rows[0]?.balance;

  const unauthorizedMintErr = await errOf(() =>
    runAsAuth(ownerId, (c) =>
      c.query(
        "select public.trc_coin_admin_mint($1::uuid, 1, $2, $3, false)",
        [recipientId, "Mint to ordinary member", "mint-member-" + randomUUID()]
      )
    )
  );
  pass(
    "platform owner cannot mint directly to an ordinary member wallet",
    unauthorizedMintErr.toLowerCase().includes("mint destination must be one of the two admin accounts"),
    "err=" + unauthorizedMintErr
  );

  const firstMintKey = "mint-first-" + randomUUID();
  const firstMint = (
    await runAsAuth(ownerId, (c) =>
      c.query(
        "select public.trc_coin_admin_mint($1::uuid, 10, $2, $3, false) as r",
        [ownerId, "Initial admin issuance test", firstMintKey]
      )
    )
  ).rows[0].r;
  pass(
    "first platform-owner admin can mint new TRC Coin supply",
    Number(firstMint?.minted_amount) === 10,
    "r=" + JSON.stringify(firstMint)
  );

  const walletAfterFirstMint = (
    await admin.query(
      "select balance from public.trc_coin_balance_projections bp join public.trc_coin_accounts a on a.id = bp.account_id where a.code = $1",
      ["user:" + ownerId + ":trc_coin"]
    )
  ).rows[0]?.balance;
  const replayMint = (
    await runAsAuth(ownerId, (c) =>
      c.query(
        "select public.trc_coin_admin_mint($1::uuid, 10, $2, $3, false) as r",
        [ownerId, "Initial admin issuance test", firstMintKey]
      )
    )
  ).rows[0].r;
  const walletAfterReplay = (
    await admin.query(
      "select balance from public.trc_coin_balance_projections bp join public.trc_coin_accounts a on a.id = bp.account_id where a.code = $1",
      ["user:" + ownerId + ":trc_coin"]
    )
  ).rows[0]?.balance;
  pass(
    "admin mint idempotency prevents duplicate supply",
    replayMint?.replayed === true && Number(walletAfterReplay) === Number(walletAfterFirstMint),
    "replayed=" + replayMint?.replayed + ", before=" + walletAfterFirstMint + ", after=" + walletAfterReplay
  );

  const secondMintKey = "mint-second-" + randomUUID();
  const secondMint = (
    await runAsAuth(secondOwnerId, (c) =>
      c.query(
        "select public.trc_coin_admin_mint($1::uuid, 7, $2, $3, false) as r",
        [secondOwnerId, "Second platform-owner issuance test", secondMintKey]
      )
    )
  ).rows[0].r;
  pass(
    "second platform-owner admin can also mint TRC Coin supply",
    secondMint?.ok === true && Number(secondMint?.minted_amount) === 7,
    "r=" + JSON.stringify(secondMint)
  );

  const mintContraBalance = (
    await admin.query(
      "select balance from public.trc_coin_balance_projections bp join public.trc_coin_accounts a on a.id = bp.account_id where a.code = $1",
      ["platform:trc_coin:mint_contra"]
    )
  ).rows[0]?.balance;
  const treasuryAfterMint = (
    await admin.query(
      "select balance from public.trc_coin_balance_projections bp join public.trc_coin_accounts a on a.id = bp.account_id where a.code = $1",
      ["platform:trc_coin:treasury"]
    )
  ).rows[0]?.balance;
  const mintAuditCount = (
    await admin.query(
      "select count(*)::int as count from public.trc_coin_audit_events where event_type = 'coin_minted' and subject_user_id = any($1::uuid[])",
      [[ownerId, secondOwnerId]]
    )
  ).rows[0]?.count;
  const mintReconciliation = (
    await runAsAuth(ownerId, (c) => c.query("select public.trc_coin_reconcile_supply() as r"))
  ).rows[0].r;
  const postMintDiagnostics = (
    await admin.query(`
      select
        (select quantity from public.trc_coin_opening_inventory where id = 'trc') as opening_quantity,
        (select coalesce(sum(p.balance), 0) from public.trc_coin_balance_projections p join public.trc_coin_accounts a on a.id = p.account_id where a.account_kind = 'opening_contra') as opening_contra,
        (select coalesce(sum(p.balance), 0) from public.trc_coin_balance_projections p join public.trc_coin_accounts a on a.id = p.account_id where a.account_kind = 'mint_contra') as mint_contra,
        (select coalesce(sum(p.balance), 0) from public.trc_coin_balance_projections p join public.trc_coin_accounts a on a.id = p.account_id where a.account_kind not in ('opening_contra', 'mint_contra')) as non_contra,
        (select coalesce(sum(p.balance), 0) from public.trc_coin_balance_projections p) as total_all_accounts
    `)
  ).rows[0];
  const supplyDelta = Number(postMintDiagnostics.non_contra) - Number(preMintDiagnostics.non_contra);
  const mintContraDelta = Number(postMintDiagnostics.mint_contra) - Number(preMintDiagnostics.mint_contra);
  pass(
    "admin mint adds exactly authorised supply without worsening existing ledger balance state",
    Number(mintContraBalance) === -17 &&
      Number(mintReconciliation?.minted_supply) === 17 &&
      Number(mintReconciliation?.total_authorized_supply) === Number(preMintDiagnostics.opening_quantity) + 17 &&
      supplyDelta === 17 &&
      mintContraDelta === -17 &&
      Number(postMintDiagnostics.total_all_accounts) === Number(preMintDiagnostics.total_all_accounts) &&
      Boolean(mintReconciliation?.balanced) === Boolean(preMintReconciliation?.balanced) &&
      Number(treasuryAfterMint) === Number(treasuryBeforeMint),
    "mint_contra=" + mintContraBalance +
      ", minted=" + mintReconciliation?.minted_supply +
      ", authorised=" + mintReconciliation?.total_authorized_supply +
      ", non_contra_delta=" + supplyDelta +
      ", mint_contra_delta=" + mintContraDelta +
      ", balanced_before_after=" + preMintReconciliation?.balanced + "->" + mintReconciliation?.balanced +
      ", all_accounts_before_after=" + preMintDiagnostics.total_all_accounts + "->" + postMintDiagnostics.total_all_accounts +
      ", treasury=" + treasuryBeforeMint + "->" + treasuryAfterMint
  );
  pass("mint retries do not duplicate audit events", mintAuditCount === 2, "audit_events=" + mintAuditCount);

  const memberMintErr = await errOf(() =>
    runAsAuth(plainMember, (c) =>
      c.query(
        "select public.trc_coin_admin_mint($1::uuid, 1, $2, $3, false)",
        [recipientId, "unauthorised member mint", "mint-member-" + randomUUID()]
      )
    )
  );
  pass(
    "ordinary member cannot mint TRC Coin",
    memberMintErr.toLowerCase().includes("platform-owner"),
    "err=" + memberMintErr
  );

  const chiefMintErr = await errOf(() =>
    runAsAuth(chiefNoGrant, (c) =>
      c.query(
        "select public.trc_coin_admin_mint($1::uuid, 1, $2, $3, false)",
        [recipientId, "unauthorised chief mint", "mint-chief-" + randomUUID()]
      )
    )
  );
  pass(
    "chief moderator without platform-owner role cannot mint TRC Coin",
    chiefMintErr.toLowerCase().includes("platform-owner"),
    "err=" + chiefMintErr
  );


  // --- Grant / revoke owner-only ---
  const memberGrantErr = await errOf(() =>
    runAsAuth(plainMember, (c) =>
      c.query(
        `select public.trc_coin_grant_treasury_permission(
           $1::uuid, true, true, true, 100, 200, 50, null
         )`,
        [plainMember]
      )
    )
  );
  pass(
    "member cannot grant treasury permission",
    memberGrantErr.toLowerCase().includes("platform owner"),
    `err="${memberGrantErr}"`
  );

  const chiefGrantErr = await errOf(() =>
    runAsAuth(chiefNoGrant, (c) =>
      c.query(
        `select public.trc_coin_grant_treasury_permission(
           $1::uuid, true, true, true, 100, 200, 50, null
         )`,
        [chiefNoGrant]
      )
    )
  );
  pass(
    "chief_moderator without owner role cannot grant (isClanAdmin ≠ treasury)",
    chiefGrantErr.toLowerCase().includes("platform owner"),
    `err="${chiefGrantErr}"`
  );

  const grantId = (
    await runAsAuth(ownerId, (c) =>
      c.query(
        `select public.trc_coin_grant_treasury_permission(
           $1::uuid, true, true, true, 100, 200, 50, null
         ) as id`,
        [chiefDelegate]
      )
    )
  ).rows[0].id;
  pass(
    "owner grants delegated treasury permission",
    Boolean(grantId),
    `permission_id=${grantId}`
  );

  // --- Search recipients (RPC returns jsonb array, not a setof row) ---
  async function searchRecipients(actorId, q) {
    const row = (
      await runAsAuth(actorId, (c) =>
        c.query("select public.trc_treasury_search_recipients($1, 10) as hits", [q])
      )
    ).rows[0];
    const hits = row?.hits;
    return Array.isArray(hits) ? hits : JSON.parse(hits || "[]");
  }

  const noGrantSearchErr = await errOf(() => searchRecipients(chiefNoGrant, "treasury_rcpt"));
  pass(
    "chief without grant denied recipient search",
    noGrantSearchErr.toLowerCase().includes("treasury permission denied"),
    `err="${noGrantSearchErr}"`
  );

  const memberSearchErr = await errOf(() => searchRecipients(plainMember, "treasury_rcpt"));
  pass(
    "plain member denied recipient search",
    memberSearchErr.toLowerCase().includes("treasury permission denied"),
    `err="${memberSearchErr}"`
  );

  const ownerHitsByName = await searchRecipients(ownerId, "treasury_rcpt");
  pass(
    "owner can search recipients",
    ownerHitsByName.some((r) => r.user_id === recipientId),
    `hits=${ownerHitsByName.length}`
  );

  const delegateHits = await searchRecipients(chiefDelegate, "treasury_rcpt");
  pass(
    "delegated chief can search recipients",
    Array.isArray(delegateHits) &&
      (delegateHits.length === 0 || delegateHits.some((r) => r.user_id === recipientId)),
    `hits=${delegateHits.length}`
  );

  // View-only grant cannot transfer
  const viewOnly = await makeUser("view_only", "moderator");
  await runAsAuth(ownerId, (c) =>
    c.query(
      `select public.trc_coin_grant_treasury_permission(
         $1::uuid, false, true, true, null, null, null, null
       )`,
      [viewOnly]
    )
  );
  const viewOnlyXferErr = await errOf(() =>
    runAsAuth(viewOnly, (c) =>
      c.query(
        `select public.trc_coin_request_high_value_transfer(
           $1::uuid, 10, 'view-only attempt', $2, false
         )`,
        [recipientId, `xfer-view-${randomUUID()}`]
      )
    )
  );
  pass(
    "view-only grant cannot transfer",
    viewOnlyXferErr.toLowerCase().includes("treasury transfer permission denied"),
    `err="${viewOnlyXferErr}"`
  );

  // --- Direct EXECUTE revoked for authenticated ---
  const directXferErr = await errOf(() =>
    runAsAuth(ownerId, (c) =>
      c.query(
        `select public.trc_coin_treasury_transfer(
           $1::uuid, 5, 'direct', $2, false, null
         )`,
        [recipientId, `direct-${randomUUID()}`]
      )
    )
  );
  pass(
    "authenticated EXECUTE denied on trc_coin_treasury_transfer",
    /permission denied for function/i.test(directXferErr),
    `err="${directXferErr}"`
  );

  // --- Transfer matrix via request_high_value ---
  const chiefNoGrantXferErr = await errOf(() =>
    runAsAuth(chiefNoGrant, (c) =>
      c.query(
        `select public.trc_coin_request_high_value_transfer(
           $1::uuid, 10, 'no grant', $2, false
         )`,
        [recipientId, `xfer-nogrant-${randomUUID()}`]
      )
    )
  );
  pass(
    "chief without grant denied transfer request",
    chiefNoGrantXferErr.toLowerCase().includes("treasury transfer permission denied"),
    `err="${chiefNoGrantXferErr}"`
  );

  const below = (
    await runAsAuth(chiefDelegate, (c) =>
      c.query(
        `select public.trc_coin_request_high_value_transfer(
           $1::uuid, 40, 'below threshold', $2, false
         ) as r`,
        [recipientId, `xfer-below-${randomUUID()}`]
      )
    )
  ).rows[0].r;
  pass(
    "delegate posts immediately below approval_threshold",
    below?.queued === false && Boolean(below?.transaction_id),
    `r=${JSON.stringify(below)}`
  );

  const overMaxErr = await errOf(() =>
    runAsAuth(chiefDelegate, (c) =>
      c.query(
        `select public.trc_coin_request_high_value_transfer(
           $1::uuid, 150, 'over max', $2, false
         )`,
        [recipientId, `xfer-max-${randomUUID()}`]
      )
    )
  );
  pass(
    "delegate denied when amount exceeds max_transaction_amount",
    overMaxErr.toLowerCase().includes("max transaction"),
    `err="${overMaxErr}"`
  );

  const queued = (
    await runAsAuth(chiefDelegate, (c) =>
      c.query(
        `select public.trc_coin_request_high_value_transfer(
           $1::uuid, 60, 'needs approval', $2, false
         ) as r`,
        [recipientId, `xfer-queue-${randomUUID()}`]
      )
    )
  ).rows[0].r;
  pass(
    "delegate queues at/above approval_threshold",
    queued?.queued === true && queued?.status === "pending",
    `r=${JSON.stringify(queued)}`
  );

  const decideDenied = await errOf(() =>
    runAsAuth(chiefDelegate, (c) =>
      c.query(
        `select public.trc_coin_decide_high_value_transfer($1::uuid, 'approve', 'self')`,
        [queued.id]
      )
    )
  );
  pass(
    "delegate cannot decide high-value queue (owner only)",
    decideDenied.toLowerCase().includes("platform owner"),
    `err="${decideDenied}"`
  );

  const decided = (
    await runAsAuth(ownerId, (c) =>
      c.query(
        `select public.trc_coin_decide_high_value_transfer($1::uuid, 'approve', 'owner ok') as r`,
        [queued.id]
      )
    )
  ).rows[0].r;
  pass(
    "owner approves high-value pending transfer",
    decided?.ok === true && decided?.status === "approved",
    `r=${JSON.stringify(decided)}`
  );

  // Owner immediate path
  const ownerPost = (
    await runAsAuth(ownerId, (c) =>
      c.query(
        `select public.trc_coin_request_high_value_transfer(
           $1::uuid, 25, 'owner path', $2, false
         ) as r`,
        [recipientId, `xfer-owner-${randomUUID()}`]
      )
    )
  ).rows[0].r;
  pass(
    "owner posts immediately via request_high_value_transfer",
    ownerPost?.queued === false,
    `r=${JSON.stringify(ownerPost)}`
  );

  // Revoke → transfer denied
  await runAsAuth(ownerId, (c) =>
    c.query("select public.trc_coin_revoke_treasury_permission($1::uuid)", [chiefDelegate])
  );
  const afterRevokeErr = await errOf(() =>
    runAsAuth(chiefDelegate, (c) =>
      c.query(
        `select public.trc_coin_request_high_value_transfer(
           $1::uuid, 10, 'after revoke', $2, false
         )`,
        [recipientId, `xfer-revoked-${randomUUID()}`]
      )
    )
  );
  pass(
    "revoked delegate denied transfer",
    afterRevokeErr.toLowerCase().includes("treasury transfer permission denied"),
    `err="${afterRevokeErr}"`
  );

  const memberRevokeErr = await errOf(() =>
    runAsAuth(plainMember, (c) =>
      c.query("select public.trc_coin_revoke_treasury_permission($1::uuid)", [viewOnly])
    )
  );
  pass(
    "member cannot revoke treasury permission",
    memberRevokeErr.toLowerCase().includes("platform owner"),
    `err="${memberRevokeErr}"`
  );

  // Settings stay owner-only (and we leave payment_mode paused)
  const settingsErr = await errOf(() =>
    runAsAuth(chiefNoGrant, (c) =>
      c.query(`select public.trc_coin_update_finance_settings($1::jsonb)`, [
        JSON.stringify({ wholesale_sell_rate_ngn: 0.81 }),
      ])
    )
  );
  pass(
    "chief cannot update finance settings",
    settingsErr.toLowerCase().includes("platform owner"),
    `err="${settingsErr}"`
  );

  const modeAfter = (
    await admin.query("select payment_mode from public.trc_coin_finance_settings where id = 'trc'")
  ).rows[0]?.payment_mode;
  pass("payment_mode still paused after matrix", modeAfter === "paused", `payment_mode=${modeAfter}`);
} catch (err) {
  pass("harness fatal", false, err?.message || String(err));
} finally {
  await admin.end();
}

const failed = results.filter((r) => !r.ok).length;
console.log(failed === 0 ? "ALL PASSED" : `${failed} FAILED`);
process.exit(failed === 0 ? 0 : 1);
