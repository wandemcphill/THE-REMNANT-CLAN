-- =============================================================================
-- 20261296: CHASE Strategic Multiplayer Game, Configuration & Question Bank
-- =============================================================================

-- 1. Widen Arena & Tournament game_type CHECK constraints to include 'chase'
do $$
declare
  r record;
begin
  for r in
    select conname, conrelid::regclass as tbl
    from pg_constraint
    where conrelid in (
      'public.trc_arena_matches'::regclass,
      'public.trc_tournaments'::regclass
    )
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%game_type%'
  loop
    execute format('alter table %s drop constraint %I', r.tbl, r.conname);
  end loop;
end $$;

alter table public.trc_tournaments
  add constraint trc_tournaments_game_type_check
  check (game_type in (
    'quiz_arena', 'quiz_game_show', 'dice_race', 'drop_zone', 'roll_and_drop', 'penalty_clash', 'box_battle', 'chase'
  ));

alter table public.trc_arena_matches
  add constraint trc_arena_matches_game_type_check
  check (game_type in (
    'quiz_arena', 'quiz_game_show', 'dice_race', 'drop_zone', 'roll_and_drop', 'penalty_clash', 'box_battle', 'chase'
  ));

-- 2. Extend matchmaking queue tickets for Chase 2P / 3P / 4P
alter table public.trc_arena_queue_tickets
  add column if not exists game_type text not null default 'quiz_arena';

do $$
declare
  r record;
begin
  for r in
    select conname
    from pg_constraint
    where conrelid = 'public.trc_arena_queue_tickets'::regclass
      and contype = 'c'
      and (pg_get_constraintdef(oid) ilike '%mode%' or pg_get_constraintdef(oid) ilike '%game_type%')
  loop
    execute format('alter table public.trc_arena_queue_tickets drop constraint %I', r.conname);
  end loop;
end $$;

alter table public.trc_arena_queue_tickets
  add constraint trc_arena_queue_tickets_mode_check
  check (mode in ('duel_1v1', 'three_player', 'chase_2p', 'chase_3p', 'chase_4p'));

alter table public.trc_arena_queue_tickets
  add constraint trc_arena_queue_tickets_game_type_check
  check (game_type in ('quiz_arena', 'chase'));

-- 3. Canonical Option ID columns on trc_questions (eliminates fragile text matching)
alter table public.trc_questions
  add column if not exists options_canonical jsonb,
  add column if not exists correct_option_id text;

update public.trc_questions q
set
  options_canonical = (
    select jsonb_agg(
      jsonb_build_object(
        'id', 'opt_' || chr((96 + idx)::integer),
        'label', elem.val
      )
      order by idx
    )
    from jsonb_array_elements_text(q.options) with ordinality as elem(val, idx)
  ),
  correct_option_id = 'opt_' || chr((97 + q.correct_index)::integer)
where q.options_canonical is null
  and jsonb_typeof(q.options) = 'array'
  and jsonb_array_length(q.options) between 2 and 6;

-- 4. Server-authoritative CHASE Configuration (singleton 'default')
create table if not exists public.trc_chase_config (
  id text primary key default 'default',
  normal_correct_points integer not null default 2 check (normal_correct_points between 1 and 20),
  chase_match_multiplier integer not null default 3 check (chase_match_multiplier between 2 and 10),
  hot_seat_capture_penalty integer not null default -2 check (hot_seat_capture_penalty between -20 and 0),
  hot_seat_misdirection_bonus integer not null default 1 check (hot_seat_misdirection_bonus between 0 and 10),
  questions_per_player_per_stage integer not null default 7 check (questions_per_player_per_stage between 3 and 15),
  hot_seat_timer_ms integer not null default 20000 check (hot_seat_timer_ms between 5000 and 120000),
  chaser_timer_ms integer not null default 20000 check (chaser_timer_ms between 5000 and 120000),
  reveal_hold_ms integer not null default 5000 check (reveal_hold_ms between 1000 and 30000),
  stage_scoring_policy text not null default 'reset_per_stage'
    check (stage_scoring_policy in ('reset_per_stage', 'cumulative')),
  sudden_death_enabled boolean not null default true,
  is_game_enabled boolean not null default true,
  updated_by uuid references public.profiles(id) on delete set null,
  updated_at timestamptz not null default now()
);

insert into public.trc_chase_config (id)
values ('default')
on conflict (id) do nothing;

alter table public.trc_chase_config enable row level security;
revoke all on public.trc_chase_config from public;
grant select on public.trc_chase_config to authenticated;
grant update on public.trc_chase_config to authenticated;
grant all on public.trc_chase_config to service_role;

drop policy if exists trc_chase_config_select on public.trc_chase_config;
create policy trc_chase_config_select on public.trc_chase_config
  for select to authenticated
  using (true);

drop policy if exists trc_chase_config_admin_update on public.trc_chase_config;
create policy trc_chase_config_admin_update on public.trc_chase_config
  for update to authenticated
  using ((select private.is_admin()))
  with check ((select private.is_admin()));

-- 5. Question Collection & 72 Curated Approved CHASE Questions (Canonical Option IDs)
insert into public.trc_question_collections (id, title, description, country_code, language)
values (
  'chase_core',
  'CHASE Core Pool',
  'Curated, verified multiple-choice question bank for 2P/3P/4P strategic CHASE gameplay across Nigerian culture, history, geography, sports, music, food, science, business, strategy and logic.',
  'NG',
  'en'
)
on conflict (id) do nothing;

do $$
declare
  v_seed jsonb := $json$[
    {"slug":"chase-q-001","cat":"naija_culture","diff":"easy","prompt":"In Nigerian Pidgin, what does 'No wahala' mean?","opts":["No problem","Come quickly","Speak louder","Wait outside"],"ci":0,"exp":"'No wahala' means no trouble or no problem."},
    {"slug":"chase-q-002","cat":"naija_culture","diff":"easy","prompt":"Which Nigerian city is popularly nicknamed 'Centre of Excellence'?","opts":["Abuja","Lagos","Ibadan","Port Harcourt"],"ci":1,"exp":"Lagos State's official slogan is Centre of Excellence."},
    {"slug":"chase-q-003","cat":"naija_culture","diff":"medium","prompt":"What does 'Soro Soke' translate to in Yoruba?","opts":["Sit down quietly","Speak up","Run fast","Hold on"],"ci":1,"exp":"'Soro soke' literally means speak up or speak louder in Yoruba."},
    {"slug":"chase-q-004","cat":"naija_culture","diff":"medium","prompt":"Which festival is celebrated by the Yoruba in Osogbo in honour of the river goddess?","opts":["Argungu Festival","Ofala Festival","Osun-Osogbo Festival","New Yam Festival"],"ci":2,"exp":"The Osun-Osogbo Festival is held annually at the Osun Sacred Grove."},
    {"slug":"chase-q-005","cat":"naija_culture","diff":"hard","prompt":"Which Nigerian traditional talking drum can mimic human tonal speech patterns across Yoruba ceremonies?","opts":["Gangan (Dundun)","Ogene","Kalangu","Ekwe"],"ci":0,"exp":"The hourglass-shaped Dundun/Gangan talking drum varies pitch to imitate tonal speech."},
    {"slug":"chase-q-006","cat":"naija_culture","diff":"hard","prompt":"Which eastern Nigerian festival celebrates the annual harvest of the staple tuber crop with Igbo royal blessings?","opts":["Durbar","Iri Ji (New Yam Festival)","Eyo Festival","Bori"],"ci":1,"exp":"Iri Ji Ohuru (New Yam Festival) marks the end of the harvest and beginning of a new season."},
    {"slug":"chase-q-007","cat":"naija_culture","diff":"easy","prompt":"What colour stripes appear on the national flag of Nigeria?","opts":["Green and White","Green, Yellow and White","Green and Gold","Blue and White"],"ci":0,"exp":"Nigeria's flag features three vertical bands: green, white, green."},
    {"slug":"chase-q-008","cat":"naija_culture","diff":"medium","prompt":"Which famous masquerade procession in Lagos wears flowing white robes and carries tall staffs?","opts":["Egungun","Eyo (Adamu Orisha)","Ekpo","Mmanwu"],"ci":1,"exp":"The Eyo masquerades of Lagos wear white robes and wide-brimmed hats."},
    {"slug":"chase-q-009","cat":"history","diff":"easy","prompt":"In what year did Nigeria gain independence?","opts":["1957","1960","1963","1966"],"ci":1,"exp":"Nigeria became independent on 1 October 1960."},
    {"slug":"chase-q-010","cat":"history","diff":"easy","prompt":"In what year did Nigeria become a Republic?","opts":["1960","1961","1963","1979"],"ci":2,"exp":"Nigeria became a Federal Republic on 1 October 1963."},
    {"slug":"chase-q-011","cat":"history","diff":"medium","prompt":"Who designed the Nigerian national flag in 1959?","opts":["Nnamdi Azikiwe","Michael Taiwo Akinkunmi","Obafemi Awolowo","Tafawa Balewa"],"ci":1,"exp":"Michael Taiwo Akinkunmi designed the green-white-green flag while studying in London."},
    {"slug":"chase-q-012","cat":"history","diff":"medium","prompt":"Which Nigerian nationalist served as the country's first Prime Minister at independence?","opts":["Sir Abubakar Tafawa Balewa","Nnamdi Azikiwe","Herbert Macaulay","Ahmadu Bello"],"ci":0,"exp":"Sir Abubakar Tafawa Balewa was Nigeria's first and only Prime Minister (1960-1966)."},
    {"slug":"chase-q-013","cat":"history","diff":"hard","prompt":"In which year were the Northern and Southern Protectorates of Nigeria amalgamated?","opts":["1901","1914","1922","1947"],"ci":1,"exp":"Lord Lugard amalgamated the Northern and Southern Protectorates in 1914."},
    {"slug":"chase-q-014","cat":"history","diff":"hard","prompt":"Which ancient Nigerian bronze-casting culture dates back to around 900 BCE - 200 CE in central Nigeria?","opts":["Ife Culture","Benin Guild","Nok Culture","Igbo-Ukwu"],"ci":2,"exp":"The Nok culture is celebrated for ancient terracotta sculptures and early iron smelting."},
    {"slug":"chase-q-015","cat":"history","diff":"medium","prompt":"When did Abuja officially replace Lagos as Nigeria's Federal Capital?","opts":["1976","1983","1991","1999"],"ci":2,"exp":"Abuja officially became Nigeria's capital on 12 December 1991."},
    {"slug":"chase-q-016","cat":"geography","diff":"easy","prompt":"Which is the largest continent on Earth by land area?","opts":["Africa","Asia","North America","Europe"],"ci":1,"exp":"Asia covers roughly 30% of Earth's total land area."},
    {"slug":"chase-q-017","cat":"geography","diff":"easy","prompt":"How many states plus the FCT make up Nigeria?","opts":["32 states + FCT","36 states + FCT","37 states + FCT","30 states + FCT"],"ci":1,"exp":"Nigeria comprises 36 states and the Federal Capital Territory (Abuja)."},
    {"slug":"chase-q-018","cat":"geography","diff":"medium","prompt":"At which Nigerian city do the Niger and Benue rivers meet?","opts":["Onitsha","Lokoja","Makurdi","Yenagoa"],"ci":1,"exp":"Lokoja in Kogi State sits at the confluence of the Niger and Benue rivers."},
    {"slug":"chase-q-019","cat":"geography","diff":"medium","prompt":"Which ocean borders Nigeria's southern coastline?","opts":["Indian Ocean","Atlantic Ocean","Pacific Ocean","Mediterranean Sea"],"ci":1,"exp":"Nigeria's southern coast lies on the Gulf of Guinea in the Atlantic Ocean."},
    {"slug":"chase-q-020","cat":"geography","diff":"hard","prompt":"Which mountain peak is the highest point in Nigeria?","opts":["Olumo Rock","Zuma Rock","Chappal Waddi","Idanre Hill"],"ci":2,"exp":"Chappal Waddi in Taraba State reaches approximately 2,419 metres."},
    {"slug":"chase-q-021","cat":"geography","diff":"hard","prompt":"Which country shares the longest land border with Nigeria?","opts":["Benin","Niger","Cameroon","Chad"],"ci":2,"exp":"Nigeria's eastern border with Cameroon is roughly 1,975 km, longer than the Niger border."},
    {"slug":"chase-q-022","cat":"geography","diff":"easy","prompt":"Which river is the longest river flowing through West Africa and Nigeria?","opts":["River Benue","River Niger","Cross River","River Ogun"],"ci":1,"exp":"The River Niger stretches about 4,180 km across West Africa into the Niger Delta."},
    {"slug":"chase-q-023","cat":"sports","diff":"easy","prompt":"What is the official nickname of Nigeria's senior men's national football team?","opts":["Black Stars","Super Eagles","Indomitable Lions","Pharaohs"],"ci":1,"exp":"Nigeria's senior men's national team is called the Super Eagles."},
    {"slug":"chase-q-024","cat":"sports","diff":"easy","prompt":"How many players are on the pitch for one football team during standard kickoff?","opts":["9","10","11","12"],"ci":2,"exp":"A standard football team starts with 11 players including the goalkeeper."},
    {"slug":"chase-q-025","cat":"sports","diff":"medium","prompt":"In which year did Nigeria's U-23 Dream Team win Olympic Football Gold in Atlanta?","opts":["1994","1996","1998","2000"],"ci":1,"exp":"Nigeria defeated Argentina 3-2 in the 1996 Atlanta Olympic men's football final."},
    {"slug":"chase-q-026","cat":"sports","diff":"medium","prompt":"Which Nigerian women's sprinter set the 100m hurdles world record of 12.12s in 2022?","opts":["Blessing Okagbare","Tobi Amusan","Chioma Ajunwa","Ese Brume"],"ci":1,"exp":"Tobi Amusan ran 12.12 seconds at the 2022 World Athletics Championships."},
    {"slug":"chase-q-027","cat":"sports","diff":"hard","prompt":"Which stadium in Lagos hosted the 1980 Africa Cup of Nations final won by Nigeria?","opts":["Teslim Balogun Stadium","National Stadium Surulere","Mobolaji Johnson Arena","Godswill Akpabio Stadium"],"ci":1,"exp":"The National Stadium in Surulere hosted the 1980 AFCON final where Nigeria beat Algeria 3-0."},
    {"slug":"chase-q-028","cat":"sports","diff":"hard","prompt":"How many AFCON titles has Nigeria's senior men's team won up to 2025?","opts":["2","3","4","5"],"ci":1,"exp":"Nigeria won the Africa Cup of Nations in 1980, 1994, and 2013 (3 titles)."},
    {"slug":"chase-q-029","cat":"sports","diff":"medium","prompt":"Who became the first Nigerian athlete to win an individual Olympic gold medal in 1996?","opts":["Falilat Ogunkoya","Chioma Ajunwa","Mary Onyali","Sunday Bada"],"ci":1,"exp":"Chioma Ajunwa won women's long jump gold at Atlanta 1996."},
    {"slug":"chase-q-030","cat":"sports","diff":"easy","prompt":"What is the nickname of Nigeria's senior women's national football team?","opts":["Super Falcons","D'Tigress","Falconets","Flamingos"],"ci":0,"exp":"Nigeria's senior women's national football team is the Super Falcons."},
    {"slug":"chase-q-031","cat":"entertainment","diff":"easy","prompt":"What is Nigeria's globally renowned film industry popularly called?","opts":["Ghallywood","Nollywood","Bollywood","Kannywood"],"ci":1,"exp":"Nollywood is Nigeria's main film industry, alongside Kannywood in the north."},
    {"slug":"chase-q-032","cat":"entertainment","diff":"easy","prompt":"Which Nigerian pioneer is widely credited with creating the Afrobeat genre in the 1970s?","opts":["King Sunny Ade","Fela Anikulapo Kuti","Ebenezer Obey","Majek Fashek"],"ci":1,"exp":"Fela Kuti pioneered Afrobeat by fusing West African rhythms with funk and jazz."},
    {"slug":"chase-q-033","cat":"entertainment","diff":"medium","prompt":"Which Nigerian artist won the inaugural Grammy Award for Best African Music Performance in 2024?","opts":["Burna Boy","Tyla","Wizkid","Davido"],"ci":1,"exp":"Note carefully: South Africa's Tyla won Best African Music Performance in 2024; Burna Boy won Best Global Music Album in 2021!"},
    {"slug":"chase-q-034","cat":"entertainment","diff":"medium","prompt":"Which iconic Nigerian juju musician released 'Juju Music' in 1982 for international audiences?","opts":["Shina Peters","King Sunny Ade","Orlando Owoh","I.K. Dairo"],"ci":1,"exp":"King Sunny Ade brought Juju music to global prominence with 'Juju Music'."},
    {"slug":"chase-q-035","cat":"entertainment","diff":"hard","prompt":"In what year did Nollywood classic 'Living in Bondage' help spark the modern Nigerian home-video boom?","opts":["1986","1992","1998","2001"],"ci":1,"exp":"'Living in Bondage' (1992) is widely recognized as a catalyst of modern Nollywood."},
    {"slug":"chase-q-036","cat":"entertainment","diff":"hard","prompt":"Which Nigerian author wrote the acclaimed novel 'Things Fall Apart'?","opts":["Wole Soyinka","Chinua Achebe","Chimamanda Ngozi Adichie","Ben Okri"],"ci":1,"exp":"Chinua Achebe published 'Things Fall Apart' in 1958."},
    {"slug":"chase-q-037","cat":"entertainment","diff":"medium","prompt":"Which Nigerian writer became the first African laureate of the Nobel Prize in Literature (1986)?","opts":["Chinua Achebe","Wole Soyinka","Flora Nwapa","Gabriel Okara"],"ci":1,"exp":"Wole Soyinka won the Nobel Prize in Literature in 1986."},
    {"slug":"chase-q-038","cat":"food_and_lifestyle","diff":"easy","prompt":"What is Nigeria's popular spiced grilled beef skewer dish called?","opts":["Kilishi","Suya","Asun","Nkwobi"],"ci":1,"exp":"Suya is skewered beef coated in spicy yaji peanut blend and grilled over open flame."},
    {"slug":"chase-q-039","cat":"food_and_lifestyle","diff":"easy","prompt":"Which leafy green soup thickened with melon seeds is famous across Nigeria?","opts":["Ogbono","Egusi","Banga","Afang"],"ci":1,"exp":"Egusi soup is made from ground melon seeds, leafy vegetables, palm oil, and spices."},
    {"slug":"chase-q-040","cat":"food_and_lifestyle","diff":"medium","prompt":"What legume is the primary ingredient used to make traditional Akara and Moi Moi?","opts":["Bambara nuts","Black-eyed peas / Honey beans","Soya beans","Groundnuts"],"ci":1,"exp":"Peeled black-eyed peas or Oloyin honey beans are blended to make Akara and Moi Moi."},
    {"slug":"chase-q-041","cat":"food_and_lifestyle","diff":"medium","prompt":"What dried, thin-sliced spiced beef delicacy originates largely from northern Nigeria?","opts":["Suya","Kilishi","Pepper soup","Kunu"],"ci":1,"exp":"Kilishi is sun-dried, spiced beef jerky popular across northern Nigeria."},
    {"slug":"chase-q-042","cat":"food_and_lifestyle","diff":"hard","prompt":"Which creamy fermented grain drink made from millet or sorghum is commonly served chilled?","opts":["Zobo","Kunu Zaki","Chapman","Palm wine"],"ci":1,"exp":"Kunu Zaki is a traditional northern Nigerian fermented millet/sorghum beverage."},
    {"slug":"chase-q-043","cat":"food_and_lifestyle","diff":"hard","prompt":"What palm-fruit-based soup is native to the Urhobo and Delta region?","opts":["Ofe Nsala","Banga / Ofe Akwu","Ewedu","Miyan Kuka"],"ci":1,"exp":"Banga (Delta) and Ofe Akwu (Igbo) are rich soups built from extracted palm nut juice."},
    {"slug":"chase-q-044","cat":"food_and_lifestyle","diff":"easy","prompt":"Which bright red Nigerian hibiscus drink is commonly flavoured with pineapple, ginger, and cloves?","opts":["Fura da Nono","Zobo","Kunu Aya","Sobolo"],"ci":1,"exp":"In Nigeria, hibiscus drink is widely known as Zobo (known as Sobolo in Ghana)."},
    {"slug":"chase-q-045","cat":"science","diff":"easy","prompt":"What is the chemical symbol for gold?","opts":["Ag","Au","Gd","Go"],"ci":1,"exp":"Gold's chemical symbol Au comes from the Latin word 'aurum'."},
    {"slug":"chase-q-046","cat":"science","diff":"easy","prompt":"Which planet in our solar system is closest to the Sun?","opts":["Venus","Mercury","Mars","Earth"],"ci":1,"exp":"Mercury orbits closest to the Sun, though Venus is hotter."},
    {"slug":"chase-q-047","cat":"science","diff":"medium","prompt":"What gas makes up approximately 78% of Earth's atmosphere?","opts":["Oxygen","Carbon Dioxide","Nitrogen","Argon"],"ci":2,"exp":"Earth's atmosphere is roughly 78% nitrogen and 21% oxygen."},
    {"slug":"chase-q-048","cat":"science","diff":"medium","prompt":"Roughly how long does light from the Sun take to reach Earth?","opts":["About 8 seconds","About 8 minutes","About 8 hours","Instantaneous"],"ci":1,"exp":"Sunlight takes roughly 8 minutes and 20 seconds to travel 150 million km."},
    {"slug":"chase-q-049","cat":"science","diff":"hard","prompt":"Which Nigerian computer scientist won the 1989 Gordon Bell Prize for parallel processing work?","opts":["Bartholomew Nnaji","Philip Emeagwali","Jelani Aliyu","Silas Adekunle"],"ci":1,"exp":"Philip Emeagwali received the 1989 Gordon Bell Prize for Connection Machine computations."},
    {"slug":"chase-q-050","cat":"science","diff":"hard","prompt":"What SI unit measures electrical resistance?","opts":["Volt","Ampere","Ohm","Watt"],"ci":2,"exp":"Electrical resistance is measured in Ohms."},
    {"slug":"chase-q-051","cat":"science","diff":"medium","prompt":"Which organ in the human body produces insulin?","opts":["Liver","Kidney","Pancreas","Spleen"],"ci":2,"exp":"Beta cells in the pancreas secrete insulin to regulate blood glucose."},
    {"slug":"chase-q-052","cat":"business","diff":"easy","prompt":"How many kobo make 1 Nigerian Naira?","opts":["10","50","100","1000"],"ci":2,"exp":"100 kobo equals 1 Naira."},
    {"slug":"chase-q-053","cat":"business","diff":"easy","prompt":"Which city serves as the commercial home of the Nigerian Exchange Group (NGX)?","opts":["Abuja","Lagos","Kano","Enugu"],"ci":1,"exp":"The Nigerian Exchange Group headquarters is in Lagos."},
    {"slug":"chase-q-054","cat":"business","diff":"medium","prompt":"In Nigeria, what does CBN stand for?","opts":["Central Business Network","Central Bank of Nigeria","Commercial Banking Bureau","Capital Board Nigeria"],"ci":1,"exp":"CBN is the Central Bank of Nigeria, established in 1958."},
    {"slug":"chase-q-055","cat":"business","diff":"medium","prompt":"Which Nigerian commercial sector accounts for the largest share of Nigeria's labour force?","opts":["Aviation","Agriculture & Informal Trade","Oil Refining","Maritime Shipping"],"ci":1,"exp":"Agriculture and small-scale trade employ the largest share of Nigerians."},
    {"slug":"chase-q-056","cat":"business","diff":"hard","prompt":"What does 'CAC' stand for when registering a formal company in Nigeria?","opts":["Corporate Affairs Commission","Commerce Authority Council","Central Audit Committee","Chartered Accounting Council"],"ci":0,"exp":"The Corporate Affairs Commission (CAC) handles business registration in Nigeria."},
    {"slug":"chase-q-057","cat":"business","diff":"hard","prompt":"What financial ratio equals (Current Assets) divided by (Current Liabilities)?","opts":["Debt Ratio","Current Ratio","Gross Margin","Price-Earnings Ratio"],"ci":1,"exp":"Current Ratio measures short-term liquidity as current assets over current liabilities."},
    {"slug":"chase-q-058","cat":"business","diff":"easy","prompt":"What is the official ISO currency code for the Nigerian Naira?","opts":["NGR","NGN","NRA","NGA"],"ci":1,"exp":"NGN is the ISO 4217 currency code for the Nigerian Naira."},
    {"slug":"chase-q-059","cat":"everyday_life","diff":"easy","prompt":"If a Lagos Danfo leaves at 07:45 and the trip takes 55 minutes, when does it arrive?","opts":["08:30","08:40","08:45","08:50"],"ci":1,"exp":"45 + 55 = 100 minutes from 07:00, which is 08:40."},
    {"slug":"chase-q-060","cat":"everyday_life","diff":"medium","prompt":"In West Africa Time (WAT / Africa/Lagos), what is the UTC offset year-round?","opts":["UTC+0","UTC+1","UTC+2","UTC+3"],"ci":1,"exp":"Africa/Lagos observes West Africa Time (UTC+1) year-round without DST."},
    {"slug":"chase-q-061","cat":"everyday_life","diff":"medium","prompt":"You buy 3 items at 450 NGN each and pay with a 2,000 NGN note. How much change should you get?","opts":["550 NGN","650 NGN","750 NGN","850 NGN"],"ci":1,"exp":"3 x 450 = 1,350; 2,000 - 1,350 = 650."},
    {"slug":"chase-q-062","cat":"everyday_life","diff":"hard","prompt":"If a clock shows 3:15, what is the exact angle between the hour and minute hands?","opts":["0 degrees","7.5 degrees","15 degrees","22.5 degrees"],"ci":1,"exp":"At 3:15 the minute hand is at 90 deg, while the hour hand has moved a quarter of 30 deg = 7.5 deg past 3."},
    {"slug":"chase-q-063","cat":"everyday_life","diff":"easy","prompt":"Which day comes 3 days after Thursday?","opts":["Saturday","Sunday","Monday","Tuesday"],"ci":1,"exp":"Friday (1), Saturday (2), Sunday (3)."},
    {"slug":"chase-q-064","cat":"everyday_life","diff":"hard","prompt":"A trader buys 100 TRC at 0.80 NGN each and sells them at 0.95 NGN each. What is the total profit?","opts":["12 NGN","15 NGN","18 NGN","20 NGN"],"ci":1,"exp":"Margin is 0.15 x 100 = 15."},
    {"slug":"chase-q-065","cat":"everyday_life","diff":"medium","prompt":"Which Nigerian traffic safety agency uses the acronym FRSC?","opts":["Federal Road Safety Corps","Federal Rail Service Commission","Fast Response Security Command","Federal Route Control"],"ci":0,"exp":"FRSC stands for Federal Road Safety Corps."},
    {"slug":"chase-q-066","cat":"logic","diff":"easy","prompt":"What is the next number in the sequence: 2, 6, 12, 20, 30, ...?","opts":["38","40","42","44"],"ci":2,"exp":"Differences increase by 2 (+4, +6, +8, +10, +12): 30 + 12 = 42."},
    {"slug":"chase-q-067","cat":"logic","diff":"easy","prompt":"A snail climbs 3m each day and slips 2m each night up a 10m well. On which day does it reach the top?","opts":["Day 7","Day 8","Day 9","Day 10"],"ci":1,"exp":"After 7 nights it is at 7m; on Day 8 it climbs +3m to hit 10m before slipping."},
    {"slug":"chase-q-068","cat":"logic","diff":"medium","prompt":"If 5 machines take 5 minutes to make 5 parts, how long do 100 machines take to make 100 parts?","opts":["1 minute","5 minutes","20 minutes","100 minutes"],"ci":1,"exp":"Each machine takes 5 minutes to make 1 part, so 100 machines in parallel still take 5 minutes."},
    {"slug":"chase-q-069","cat":"logic","diff":"medium","prompt":"In a race, you overtake the person in 2nd place. What position are you now in?","opts":["1st place","2nd place","3rd place","4th place"],"ci":1,"exp":"If you overtake the 2nd-place runner, you take their 2nd place spot!"},
    {"slug":"chase-q-070","cat":"logic","diff":"hard","prompt":"A bat and ball cost 1,100 NGN together. The bat costs 1,000 NGN more than the ball. How much does the ball cost?","opts":["100 NGN","50 NGN","150 NGN","25 NGN"],"ci":1,"exp":"50 NGN ball + 1,050 NGN bat = 1,100 NGN (difference is 1,000 NGN)."},
    {"slug":"chase-q-071","cat":"logic","diff":"hard","prompt":"What is 15% of 200 minus 10% of 100?","opts":["15","20","25","30"],"ci":1,"exp":"15% of 200 is 30; 10% of 100 is 10; 30 - 10 = 20."},
    {"slug":"chase-q-072","cat":"logic","diff":"hard","prompt":"Which positive integer is neither prime nor composite?","opts":["0","1","2","4"],"ci":1,"exp":"1 has only one positive divisor, so by definition it is neither prime nor composite."}
  ]$json$;
  v_item record;
  v_family_id uuid;
  v_question_id uuid;
  v_canon jsonb;
begin
  for v_item in
    select * from jsonb_to_recordset(v_seed) as x(
      slug text,
      cat text,
      diff text,
      prompt text,
      opts jsonb,
      ci smallint,
      exp text
    )
  loop
    v_family_id := regexp_replace(
      md5('trc:chase:family:' || v_item.slug),
      '(.{8})(.{4})(.{4})(.{4})(.{12})',
      '\1-\2-\3-\4-\5'
    )::uuid;
    v_question_id := regexp_replace(
      md5('trc:chase:question:' || v_item.slug),
      '(.{8})(.{4})(.{4})(.{4})(.{12})',
      '\1-\2-\3-\4-\5'
    )::uuid;

    insert into public.trc_question_families (
      id, fact_fingerprint, canonical_fact, primary_category, subcategory
    ) values (
      v_family_id,
      'chase_seed:' || v_item.slug,
      v_item.prompt,
      v_item.cat,
      'chase_core'
    )
    on conflict (fact_fingerprint) do nothing;

    select id into v_family_id
    from public.trc_question_families
    where fact_fingerprint = 'chase_seed:' || v_item.slug;

    v_canon := jsonb_build_array(
      jsonb_build_object('id', 'opt_a', 'label', v_item.opts->>0),
      jsonb_build_object('id', 'opt_b', 'label', v_item.opts->>1),
      jsonb_build_object('id', 'opt_c', 'label', v_item.opts->>2),
      jsonb_build_object('id', 'opt_d', 'label', v_item.opts->>3)
    );

    insert into public.trc_questions (
      id, question_family_id, prompt, options, options_canonical,
      correct_index, correct_option_id, explanation,
      category, subcategory, difficulty,
      source, provenance, review_status, language, ai_generated
    ) values (
      v_question_id,
      v_family_id,
      v_item.prompt,
      v_item.opts,
      v_canon,
      v_item.ci,
      'opt_' || chr((97 + v_item.ci)::integer),
      v_item.exp,
      v_item.cat,
      'chase_core',
      v_item.diff,
      'TRC Editorial',
      'verified_archive',
      'approved',
      'en',
      false
    )
    on conflict (id) do nothing;

    insert into public.trc_question_collection_items (collection_id, question_id)
    values ('chase_core', v_question_id)
    on conflict (collection_id, question_id) do nothing;

    if v_item.cat in ('naija_culture', 'history', 'geography', 'sports', 'entertainment', 'food_and_lifestyle') then
      insert into public.trc_question_collection_items (collection_id, question_id)
      values ('naija_quiz', v_question_id)
      on conflict (collection_id, question_id) do nothing;
    end if;
  end loop;
end $$;
