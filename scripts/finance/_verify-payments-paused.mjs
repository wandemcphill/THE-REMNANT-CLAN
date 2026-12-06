/**
 * Read-only verification that finance payment settings remain paused.
 * Does NOT modify database settings.
 *
 * Payment activation requires a separate explicit owner-authorised process.
 * There is no unattended activation script in this repository.
 */
import pg from "pg";

const url = process.env.TRC_DATABASE_URL?.trim();
if (!url) throw new Error("Set TRC_DATABASE_URL");

const client = new pg.Client({
  connectionString: url,
  ssl: { rejectUnauthorized: false },
});

await client.connect();
try {
  const { rows } = await client.query(`
    select payment_mode, paystack_enabled, korapay_enabled
    from public.trc_coin_finance_settings
    limit 1
  `);
  const row = rows[0];
  if (!row) throw new Error("trc_coin_finance_settings missing");

  const ok =
    row.payment_mode === "paused" &&
    row.paystack_enabled === false &&
    row.korapay_enabled === false;

  console.log(
    JSON.stringify(
      {
        ok,
        payment_mode: row.payment_mode,
        paystack_enabled: row.paystack_enabled,
        korapay_enabled: row.korapay_enabled,
        expectation: {
          payment_mode: "paused",
          paystack_enabled: false,
          korapay_enabled: false,
        },
      },
      null,
      2
    )
  );

  if (!ok) {
    console.error(
      "FAIL: payment settings are not paused. Do not enable providers without owner authorisation."
    );
    process.exitCode = 1;
  } else {
    console.log("PASS: payment_mode paused; Paystack and Korapay disabled.");
  }
} finally {
  await client.end();
}
