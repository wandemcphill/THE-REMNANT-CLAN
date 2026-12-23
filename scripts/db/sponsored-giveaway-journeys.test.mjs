// Sponsored TRC Coin giveaway journey: externally backed creation, 18+ gate,
// exactly one entry per TRC ID, one-winner-at-a-time settlement and no paid-raffle writes.
// Run only against a disposable loopback replay database after migrations are applied.
import pg from "pg";
import { randomUUID } from "node:crypto";

const url = process.env.TRC_TEST_DATABASE_URL;
if (!url) throw new Error("set TRC_TEST_DATABASE_URL");
if (!["localhost","127.0.0.1","::1"].includes(new URL(url).hostname)) throw new Error("refusing non-loopback database");
const admin = new pg.Client({connectionString:url});
await admin.connect();
const checks=[];
function pass(name,ok,detail){checks.push(Boolean(ok));console.log(`${ok?"PASS":"FAIL"} ${name} — ${detail}`);}
async function auth(userId,fn){
 const c=new pg.Client({connectionString:url});await c.connect();
 try{await c.query("begin");await c.query("set local role authenticated");await c.query("select set_config('request.jwt.claim.sub',$1,true)",[userId]);await c.query("select set_config('request.jwt.claim.role','authenticated',true)");await c.query("select set_config('request.jwt.claims',$1,true)",[JSON.stringify({sub:userId,role:"authenticated"})]);const r=await fn(c);await c.query("commit");return r;}
 catch(e){await c.query("rollback").catch(()=>{});throw e;}finally{await c.end();}
}
async function postFromTreasury(destCode,amount,reason="test_fixture") {
 const key=`seed-${randomUUID()}`;
 const result=await admin.query(`with s as (select set_config('request.jwt.claim.role','service_role',true))
   select public.trc_coin_post_transaction($1::jsonb) r from s`,[
   JSON.stringify({idempotency_key:key,reference:`SEED-${key.slice(0,18)}`,reason,source_tag:"test_fixture",postings:[
     {account_code:"platform:trc_coin:treasury",amount:-amount},
     {account_code:destCode,amount}
   ]})
 ]);
 return result.rows[0].r;
}
async function seedProfileAsServiceRole(sql,values){
 await admin.query("begin");
 try{
  await admin.query("select set_config('request.jwt.claim.role','service_role',true),set_config('request.jwt.claims',$1,true)",[JSON.stringify({role:"service_role"})]);
  await admin.query(sql,values);
  await admin.query("commit");
 }catch(e){await admin.query("rollback").catch(()=>{});throw e;}
}
async function member(label,age=true,role="member"){
 const id=randomUUID();await admin.query("insert into auth.users(id,email) values($1,$2)",[id,`${label}-${id}@test.invalid`]);
 await seedProfileAsServiceRole("insert into public.profiles(id,username,display_name,role) values($1,$2,$3,$4)",[id,`${label}_${id.slice(0,8)}`,label,role]);
 if(age) await admin.query("insert into public.trc_account_age_attestations(user_id,date_of_birth,status,source,verification_status) values($1,current_date-interval '25 years','attested','self_declared','self_declared')",[id]);
 return id;
}
try{
 const adminId=await member("giveaway_admin",true,"mumcy_imisi");
 const opening=(await admin.query("select 1 from public.trc_coin_opening_inventory where id='trc'")).rowCount;
 if(!opening) await auth(adminId,c=>c.query("select public.trc_coin_approve_opening_inventory(1000000,'Sponsored giveaway test opening',$1)",[`open-${randomUUID()}`]));
 const eligible=await member("giveaway_eligible");
 const entrants=[eligible,await member("giveaway_eligible_2"),await member("giveaway_eligible_3"),await member("giveaway_eligible_4"),await member("giveaway_eligible_5")];
 const underage=await member("giveaway_underage",false);
 const before=(await admin.query("select count(*)::int n from public.trc_raffle_tickets")).rows[0].n;
 const made=await auth(adminId,c=>c.query("select public.trc_sponsored_giveaway_create_cash_backed($1::jsonb) r",[
  JSON.stringify({title:"Sponsored Giveaway Test",sponsor_name:"TRC Test Sponsor",prize_pool:50000,winner_count:5,funding_reference:"TEST-CASH-RECEIPT-50000"})
 ]));
 const giveaway=made.rows[0].r.giveaway_id;
 const reserve=(await admin.query("select balance from public.trc_coin_balance_projections p join public.trc_coin_accounts a on a.id=p.account_id where a.code='platform:trc_coin:sponsored_giveaway_pool'")).rows[0].balance;
 const supplyBefore=(await admin.query(
  `with service_claim as (
    select set_config('request.jwt.claim.role','service_role',true)
  )
  select public.trc_coin_reconcile_supply() r from service_claim`
 )).rows[0].r;
 const campaign=(await admin.query("select prize_pool,winner_count,prize_per_winner,funding_source from public.trc_sponsored_giveaways where id=$1",[giveaway])).rows[0];
 pass("cash-backed seed funds 50,000 TRC Coin pool",Number(reserve)>=50000 && Number(campaign.prize_pool)===50000 && Number(campaign.winner_count)===5 && Number(campaign.prize_per_winner)===10000 && campaign.funding_source==="platform_cash",JSON.stringify(campaign));
 const first=await auth(eligible,c=>c.query("select public.trc_sponsored_giveaway_enter($1::uuid,true) r",[giveaway]));
 for(const id of entrants.slice(1)) await auth(id,c=>c.query("select public.trc_sponsored_giveaway_enter($1::uuid,true)",[giveaway]));
 const replay=await auth(eligible,c=>c.query("select public.trc_sponsored_giveaway_enter($1::uuid,true) r",[giveaway]));
 pass("same TRC ID cannot enter twice",first.rows[0].r.already_entered===false && replay.rows[0].r.already_entered===true,(JSON.stringify(first.rows[0].r)+" / "+JSON.stringify(replay.rows[0].r)));
 let ageDenied=false;try{await auth(underage,c=>c.query("select public.trc_sponsored_giveaway_enter($1::uuid,true)",[giveaway]));}catch(e){ageDenied=/18\+ age declaration|18 or older/i.test(e.message);}
 pass("age declaration gate blocks accounts without eligible DOB or click-through declaration",ageDenied,"non-attested account denied");
 const clickthrough=await member("giveaway_clickthrough",false);
 await admin.query(
  "insert into public.trc_account_age_attestations (user_id,date_of_birth,adult_declaration_at,status,source,verification_status,attested_at,locked_at,legacy_sources) values ($1,null,now(),'attested','self_declared','self_declared',now(),now(),jsonb_build_object('declaration_type','18_plus_clickthrough'))",
  [clickthrough]
 );
 const clickthroughEntry=await auth(clickthrough,c=>c.query("select public.trc_sponsored_giveaway_enter($1::uuid,true) r",[giveaway]));
 pass("member with stored inline 18+ declaration can enter without supplying DOB",clickthroughEntry.rows[0].r.already_entered===false,JSON.stringify(clickthroughEntry.rows[0].r));
 await admin.query("update public.trc_sponsored_giveaways set draw_at=now()-interval '1 minute' where id=$1",[giveaway]);
 const lateEntrant=await member("giveaway_late_entrant");
 let lateEntryDenied=false;
 try { await auth(lateEntrant,c=>c.query("select public.trc_sponsored_giveaway_enter($1::uuid,true)",[giveaway])); }
 catch(e) { lateEntryDenied=/entries are closed/i.test(e.message); }
 pass("entry is refused at the exact scheduled cutoff",lateEntryDenied,"late entrant cannot join after draw_at");
 let manualDrawDenied=false;
 try { await auth(adminId,c=>c.query("select public.trc_sponsored_giveaway_draw_next($1::uuid,$2::uuid)",[giveaway,randomUUID()])); }
 catch(e) { manualDrawDenied=/permission denied|not allowed|execute/i.test(e.message); }
 pass("authenticated admin cannot call the winner-selection RPC",manualDrawDenied,"manual draw RPC is not executable by authenticated users");
 let cancelDenied=false;
 try {
   await auth(adminId,c=>c.query("select public.trc_sponsored_giveaway_admin_cancel($1::uuid,$2::text)",[giveaway,"Admin attempted cancellation after cutoff"]));
 } catch(e) {
   cancelDenied=/cannot be cancelled after the scheduled draw cutoff/i.test(e.message);
 }
 pass("admin cannot cancel a giveaway after the scheduled cutoff",cancelDenied,"scheduled outcome is locked once the draw cutoff passes");
 // Simulate the PostgreSQL scheduler's trusted service-role context for worker tests.
 await admin.query("select set_config('request.jwt.claim.role','service_role',false)");
 await admin.query("select set_config('request.jwt.claims',$1,false)",[JSON.stringify({role:"service_role"})]);
 let firstWorkerResult=(await admin.query("select public.trc_sponsored_giveaway_process_due_draws(20) r")).rows[0].r;
 let firstWorkerWinners=(await admin.query("select count(*)::int n from public.trc_sponsored_giveaway_winners where giveaway_id=$1",[giveaway])).rows[0].n;
 pass("scheduled worker announces one winner per pass",firstWorkerWinners===1 && Number(firstWorkerResult.processed)>=1 && Number(firstWorkerResult.failed)===0,JSON.stringify({worker:firstWorkerResult,winners:firstWorkerWinners}));
 for(let i=1;i<5;i++) await admin.query("select public.trc_sponsored_giveaway_process_due_draws(20)");
 const settled=(await admin.query("select count(*)::int winners,coalesce(sum(prize_amount),0) total from public.trc_sponsored_giveaway_winners where giveaway_id=$1",[giveaway])).rows[0];
 const completed=(await admin.query("select status,draw_completed_at,draw_result_note,draw_refunded_amount from public.trc_sponsored_giveaways where id=$1",[giveaway])).rows[0];
 pass("five automatic worker passes pay five unique 10,000 TRC winners",Number(settled.winners)===5 && Number(settled.total)===50000 && completed.status==="completed" && Number(completed.draw_refunded_amount)===0,JSON.stringify({settled,completed}));

 const obaId=await member("oba_nimlan");
 await admin.query("select public.trc_coin_ensure_member_classifications($1::uuid)",[adminId]);
 const obaCampaign=(await admin.query("select id,status,funding_source from public.trc_sponsored_giveaways where slug='oba-nimlan-50000-trc-sponsored-giveaway'")).rows[0];
 pass("OBA seed is held as a draft for member-wallet funding",Boolean(obaCampaign) && obaCampaign.status==="draft" && obaCampaign.funding_source==="platform_cash",JSON.stringify(obaCampaign));
 await auth(adminId,c=>c.query("select public.trc_sponsored_giveaway_transfer_admin_to_sponsor($1::uuid,$2::text)",[obaCampaign.id,`oba_nimlan-${obaId}@test.invalid`]));
 await auth(obaId,c=>c.query("select public.trc_sponsored_giveaway_fund_existing($1::uuid)",[obaCampaign.id]));
 const obaFunded=(await admin.query("select status,funding_source,sponsor_user_id,prize_pool from public.trc_sponsored_giveaways where id=$1",[obaCampaign.id])).rows[0];
 const obaProfile=(await admin.query("select role,is_verified,hide_from_leaderboards from public.profiles where id=$1",[obaId])).rows[0];
 const obaPrivacy=(await admin.query("select is_anonymous,sponsor_image_url from public.trc_sponsored_giveaways where id=$1",[obaCampaign.id])).rows[0];
 pass("OBA account is promoted to verified gifter and hidden from leaderboards",obaProfile.role==="gifter" && obaProfile.is_verified===true && obaProfile.hide_from_leaderboards===true,JSON.stringify(obaProfile));
 pass("OBA sponsor display is anonymous",obaPrivacy.is_anonymous===true && obaPrivacy.sponsor_image_url===null,JSON.stringify(obaPrivacy));
 pass("admin wallet transfers 50,000 to OBA and OBA funds her own giveaway",obaFunded.status==="open" && obaFunded.funding_source==="member_wallet" && obaFunded.sponsor_user_id===obaId && Number(obaFunded.prize_pool)===50000,JSON.stringify(obaFunded));

 const obaEntrant=await member("oba_tiktok_entry");
 const obaSecondEntrant=await member("oba_tiktok_entry_2");
 const obaEntry=await auth(obaEntrant,c=>c.query("select public.trc_sponsored_giveaway_enter($1::uuid,false,null) r",[obaCampaign.id]));
 const obaSecondEntry=await auth(obaSecondEntrant,c=>c.query("select public.trc_sponsored_giveaway_enter($1::uuid,false,null) r",[obaCampaign.id]));
 const obaEntryReplay=await auth(obaEntrant,c=>c.query("select public.trc_sponsored_giveaway_enter($1::uuid,false,null) r",[obaCampaign.id]));
 pass("optional sponsor follow request does not gate free entry or duplicate TRC IDs",obaEntry.rows[0].r.already_entered===false && obaSecondEntry.rows[0].r.already_entered===false && obaEntryReplay.rows[0].r.already_entered===true,JSON.stringify({first:obaEntry.rows[0].r,second:obaSecondEntry.rows[0].r,replay:obaEntryReplay.rows[0].r}));
 // Exercise the authenticated admin scheduling RPC, then let the disposable DB clock pass the cutoff.
 await auth(adminId,c=>c.query(
  "select public.trc_sponsored_giveaway_set_draw_at($1::uuid,now()+interval '2 seconds')",
  [obaCampaign.id]
 ));
 await admin.query("select pg_sleep(2.1)");
 const obaWorker=(await admin.query("select public.trc_sponsored_giveaway_process_due_draws(20) r")).rows[0].r;
 const obaFirstWinners=(await admin.query(
  "select count(*)::int winners,count(ledger_transaction_id)::int transactions,coalesce(sum(prize_amount),0) prize_total,bool_and(payout_status='paid') all_paid from public.trc_sponsored_giveaway_winners where giveaway_id=$1",
  [obaCampaign.id]
 )).rows[0];
 const obaFirstPrize=(await admin.query(
  "select coalesce(sum(bp.balance),0) balance from public.trc_sponsored_giveaway_winners w join public.trc_coin_accounts a on a.code='user:'||w.user_id::text||':trc_coin:withdrawable_prize' join public.trc_coin_balance_projections bp on bp.account_id=a.id where w.giveaway_id=$1",
  [obaCampaign.id]
 )).rows[0].balance;
 pass("OBA system draw pays one eligible entrant immediately without follow verification",Number(obaWorker.failed)===0 && Number(obaWorker.processed)===1 && Number(obaFirstWinners.winners)===1 && Number(obaFirstWinners.transactions)===1 && obaFirstWinners.all_paid===true && Number(obaFirstWinners.prize_total)===10000 && Number(obaFirstPrize)===10000,JSON.stringify({worker:obaWorker,winners:obaFirstWinners,prize:obaFirstPrize}));
 const obaSecondWorker=(await admin.query("select public.trc_sponsored_giveaway_process_due_draws(20) r")).rows[0].r;
 const obaSecondWinners=(await admin.query(
  "select count(*)::int winners,count(ledger_transaction_id)::int transactions,coalesce(sum(prize_amount),0) prize_total,bool_and(payout_status='paid') all_paid from public.trc_sponsored_giveaway_winners where giveaway_id=$1",
  [obaCampaign.id]
 )).rows[0];
 pass("OBA system draw selects a second distinct entrant on the next worker pass",Number(obaSecondWorker.failed)===0 && Number(obaSecondWorker.processed)===1 && Number(obaSecondWinners.winners)===2 && Number(obaSecondWinners.transactions)===2 && obaSecondWinners.all_paid===true && Number(obaSecondWinners.prize_total)===20000,JSON.stringify({worker:obaSecondWorker,winners:obaSecondWinners}));
 const obaFinalize=(await admin.query("select public.trc_sponsored_giveaway_process_due_draws(20) r")).rows[0].r;
 const obaRefund=(await admin.query("select status,draw_refunded_amount,draw_result_note from public.trc_sponsored_giveaways where id=$1",[obaCampaign.id])).rows[0];
 const obaWallet=(await admin.query("select balance from public.trc_coin_balance_projections bp join public.trc_coin_accounts a on a.id=bp.account_id where a.code=$1",[`user:${obaId}:trc_coin`])).rows[0]?.balance;
 pass("unused prize pool is automatically refunded when eligible entries are fewer than prize slots",Number(obaFinalize.failed)===0 && Number(obaFinalize.processed)>=1 && obaRefund.status==="completed" && Number(obaRefund.draw_refunded_amount)===30000 && Number(obaWallet)===30000,JSON.stringify({worker:obaFinalize,refund:obaRefund,sponsorBalance:obaWallet}));

 const sponsorId=await member("community_sponsor");
 await admin.query("select public.trc_coin_ensure_member_classifications($1::uuid)",[sponsorId]);
 await postFromTreasury(`user:${sponsorId}:trc_coin`,20000,"sponsored_giveaway_test_seed");
 const memberCampaign=await auth(sponsorId,c=>c.query("select public.trc_sponsored_giveaway_create($1::jsonb) r",[
   JSON.stringify({title:"Member-funded test giveaway",sponsor_name:"Community Sponsor",prize_pool:20000,winner_count:2})
 ]));
 const memberGiveawayId=memberCampaign.rows[0].r.giveaway_id;
 const pending=(await admin.query("select status,funding_source,prize_pool from public.trc_sponsored_giveaways where id=$1",[memberGiveawayId])).rows[0];
 pass("member sponsorship reserves 20,000 TRC Coin pending admin review",pending.status==="pending_review" && pending.funding_source==="member_wallet" && Number(pending.prize_pool)===20000,JSON.stringify(pending));
 await auth(adminId,c=>c.query("select public.trc_sponsored_giveaway_admin_review($1::uuid,false)",[memberGiveawayId]));
 const refunded=(await admin.query("select coalesce(p.balance,0) balance from public.trc_coin_accounts a left join public.trc_coin_balance_projections p on p.account_id=a.id where a.code=$1",[`user:${sponsorId}:trc_coin`])).rows[0];
 const rejected=(await admin.query("select status from public.trc_sponsored_giveaways where id=$1",[memberGiveawayId])).rows[0];
 pass("admin rejection refunds the member's full sponsorship",rejected.status==="cancelled" && Number(refunded.balance)===20000,JSON.stringify({status:rejected.status,balance:refunded.balance}));

 await admin.query("select set_config('request.jwt.claim.role','service_role',false)");
 const reconciliation=(await admin.query("select public.trc_coin_reconcile_supply() r")).rows[0].r;
 const conserved=Number(reconciliation.active_supply_ex_burned)===Number(supplyBefore.active_supply_ex_burned) && Number(reconciliation.circulating_plus_treasury)===Number(supplyBefore.circulating_plus_treasury);
 pass("cash-backed campaign and payouts preserve total TRC Coin supply",conserved,JSON.stringify({before:supplyBefore,after:reconciliation}));
 const notes=(await admin.query("select count(*)::int n from public.trc_notifications where kind='sponsored_giveaway_result' and context_id=$1",[giveaway])).rows[0].n;
 pass("winners receive in-app notifications after immediate prize credit",Number(notes)>=5,"notifications="+notes);
 const paid=(await admin.query("select count(*)::int n from public.trc_raffle_tickets")).rows[0].n;
 pass("paid raffle tickets remain untouched",Number(before)===Number(paid),`before=${before} after=${paid}`);
} finally {await admin.end();}
if(checks.some(x=>!x))process.exitCode=1;
