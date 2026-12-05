/**
 * Non-destructive: inspect pg_cron run history for TRC finance jobs.
 */
import pg from "pg";

const EXPECTED_REF = "jjpuqygbteoqeutgvuab";
const url = process.env.TRC_DATABASE_URL?.trim();
if (!url?.includes(EXPECTED_REF)) throw new Error("Set TRC_DATABASE_URL for jjpuqygbteoqeutgvuab");

const client = new pg.Client({
  connectionString: url,
  ssl: { rejectUnauthorized: false },
});
await client.connect();
try {
  const jobs = await client.query(`
    select jobid, jobname, schedule, active
    from cron.job
    where jobname in (
      'trc-raffle-generate-weekly',
      'trc-raffle-process-due',
      'trc-p2p-expire-due',
      'trc-sweep-expired-coin-subscriptions'
    )
    order by jobname
  `);
  console.log("jobs:", jobs.rows);

  const history = await client.query(`
    select
      j.jobname,
      d.status,
      d.return_message,
      d.start_time,
      d.end_time
    from cron.job_run_details d
    join cron.job j on j.jobid = d.jobid
    where j.jobname in (
      'trc-raffle-generate-weekly',
      'trc-raffle-process-due',
      'trc-p2p-expire-due'
    )
    order by d.start_time desc nulls last
    limit 30
  `);
  console.log("recent runs:", history.rows);

  const summary = await client.query(`
    select
      j.jobname,
      count(*)::int as runs,
      count(*) filter (where d.status = 'succeeded')::int as succeeded,
      count(*) filter (where d.status = 'failed')::int as failed,
      max(d.start_time) as last_start
    from cron.job j
    left join cron.job_run_details d on d.jobid = j.jobid
    where j.jobname in (
      'trc-raffle-generate-weekly',
      'trc-raffle-process-due',
      'trc-p2p-expire-due'
    )
    group by j.jobname
    order by j.jobname
  `);
  console.log("summary:", summary.rows);
} finally {
  await client.end();
}
