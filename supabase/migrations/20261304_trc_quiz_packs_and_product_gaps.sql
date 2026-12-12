-- =============================================================================
-- 20261304: Multi-Field Quiz Packs (18 Fields), Spoiler Fix, Recap & Battle Q&A
--   1. Widen quiz_sessions_theme_check to all 18 TRC Quiz Pack fields
--   2. Gate fun_fact behind reveal_answer in public.quiz_question_feedback
--   3. Fix factual prompt bug in chase-q-033 (Tyla is South African, not Nigerian)
--   4. Register all 18 trc_question_collections & seed curated multi-field questions
--   5. Add persisted tables with RLS for /recap likes & comments and Battle Q&A
--   6. Add authenticated media view counter RPC for tutorials & trailers
-- =============================================================================

-- 1. Widen quiz_sessions theme constraint to support all 18 multi-field packs
do $$
declare
  r record;
begin
  for r in
    select conname
    from pg_constraint
    where conrelid = 'public.quiz_sessions'::regclass
      and contype = 'c'
      and pg_get_constraintdef(oid) ilike '%theme%'
  loop
    execute format('alter table public.quiz_sessions drop constraint %I', r.conname);
  end loop;
end $$;

alter table public.quiz_sessions
  add constraint quiz_sessions_theme_check
  check (theme in (
    'bible_quiz',
    'general_knowledge',
    'naija_culture',
    'clan_trivia',
    'mathematics',
    'science_physics',
    'science_chemistry',
    'science_biology',
    'astronomy_space',
    'world_geography',
    'world_history',
    'computing_tech',
    'english_literature',
    'business_finance',
    'sports_athletics',
    'music_film_arts',
    'law_civics',
    'logic_puzzles'
  ));

-- 2. Close live quiz answer-spoiler exploit: only return fun_fact when reveal_answer = true
create or replace function public.quiz_question_feedback(p_question_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_correct smallint;
  v_fact text;
  v_reveal boolean := false;
  v_found boolean := false;
  v_answered boolean := false;
begin
  select q.correct_index, q.fun_fact, coalesce(s.reveal_answer, false)
    into v_correct, v_fact, v_reveal
  from public.quiz_questions q
  join public.quiz_sessions s on s.id = q.session_id
  where q.id = p_question_id;

  v_found := found;
  if not v_found then
    return jsonb_build_object('correct_index', null, 'fun_fact', null);
  end if;

  v_answered := v_uid is not null and exists (
    select 1
    from public.quiz_responses r
    where r.question_id = p_question_id
      and r.user_id = v_uid
  );

  if not v_reveal and not v_answered then
    return jsonb_build_object('correct_index', null, 'fun_fact', null);
  end if;

  return jsonb_build_object(
    'correct_index', case when v_reveal then v_correct else null end,
    'fun_fact', case when v_reveal then v_fact else null end
  );
end;
$$;

-- 3. Fix factual prompt error on chase-q-033 (Tyla is South African)
update public.trc_questions
set
  prompt = 'Which African artist won the inaugural Grammy Award for Best African Music Performance in 2024?',
  explanation = 'South Africa''s Tyla won the inaugural Grammy for Best African Music Performance in 2024 for ''Water''.',
  updated_at = now()
where prompt ilike '%Which Nigerian artist won the inaugural Grammy Award for Best African Music Performance in 2024%';

-- 4. Register all 18 multi-field trc_question_collections
insert into public.trc_question_collections (id, title, description, country_code, language)
values
  ('bible_quiz', 'Bible & Scripture Pack', 'All 66 Bible books, testaments, prophets, apostles, parables, miracles, and verses.', null, 'en'),
  ('naija_culture', 'Naija Culture, States & Heritage', 'All 36 Nigerian states plus FCT, capitals, slogans, zones, languages, food, and festivals.', 'NG', 'en'),
  ('clan_trivia', 'TRC & Creator Show Trivia', 'Mumcy Imisi HQ, Box Games, Destiny Helpers, CHASE strategy, and creator economy.', 'NG', 'en'),
  ('general_knowledge', 'General Knowledge & World Trivia', 'World inventions, landmarks, currencies, symbols, records, and everyday trivia.', null, 'en'),
  ('mathematics', 'Mathematics & Quantitative Mastery', 'Arithmetic, percentages, algebra, geometry, number theory, sequences, and probability.', null, 'en'),
  ('science_physics', 'Physics & Engineering', 'Kinematics, forces, energy, electricity, Ohm''s law, waves, thermodynamics, and SI units.', null, 'en'),
  ('science_chemistry', 'Chemistry & Periodic Table', 'All 118 elements, symbols, atomic numbers, compounds, molar mass, acids, bases, and pH.', null, 'en'),
  ('science_biology', 'Biology, Medicine & Health', 'Human anatomy, organs, hormones, vitamins, genetics, DNA/RNA codons, and public health.', null, 'en'),
  ('astronomy_space', 'Astronomy & Space Exploration', 'Solar system planets, moons, stars, space missions, gravity, and astrophysics.', null, 'en'),
  ('world_geography', 'World Geography & Nations', 'All 195 sovereign countries, capitals, continents, currencies, rivers, mountains, and oceans.', null, 'en'),
  ('world_history', 'World & African History', 'African empires, Nigerian independence, world history milestones, treaties, and chronology.', null, 'en'),
  ('computing_tech', 'Computing, Coding & Cybersecurity', 'Binary, hex, bitwise ops, CIDR subnetting, ports, HTTP codes, Big-O, and web security.', null, 'en'),
  ('english_literature', 'English Vocabulary, Idioms & Literature', 'Definitions, synonyms, antonyms, idioms, and African & World literature classics.', null, 'en'),
  ('business_finance', 'Economics, Business & Finance', 'Margins, ROI, break-even, interest, accounting ratios, and Nigerian/global institutions.', 'NG', 'en'),
  ('sports_athletics', 'World Sports & Football', 'FIFA World Cup, AFCON, Olympics, athletics, basketball, and Nigerian sporting icons.', null, 'en'),
  ('music_film_arts', 'Music, Nollywood, Film & Arts', 'Afrobeats, Highlife, Juju, Nollywood cinema, fine arts, architecture, and global music.', 'NG', 'en'),
  ('law_civics', 'Law, Governance & Civics', 'Nigerian constitution, civic institutions, legal terminology, and UN/AU/ECOWAS.', 'NG', 'en'),
  ('logic_puzzles', 'Logic, Puzzles & Critical Thinking', 'Number sequences, clock hand angles, calendar math, unit conversions, and riddles.', null, 'en')
on conflict (id) do update
set
  title = excluded.title,
  description = excluded.description,
  is_active = true;

-- Seed curated multi-field editorial questions across all 18 collections (also linked to chase_core)
do $$
declare
  v_seed jsonb := $json$[
    {"slug":"mf-bib-01","col":"bible_quiz","cat":"bible_quiz","diff":"easy","prompt":"Which book immediately follows the Book of Psalms in the Bible?","opts":["Proverbs","Ecclesiastes","Job","Isaiah"],"ci":0,"exp":"Proverbs is book #20, immediately following Psalms (#19)."},
    {"slug":"mf-bib-02","col":"bible_quiz","cat":"bible_quiz","diff":"medium","prompt":"How many books make up the Protestant New Testament?","opts":["24","27","39","66"],"ci":1,"exp":"The Bible has 66 books total: 39 in the Old Testament and 27 in the New Testament."},
    {"slug":"mf-bib-03","col":"bible_quiz","cat":"bible_quiz","diff":"medium","prompt":"In which city were the disciples of Jesus first called Christians?","opts":["Jerusalem","Rome","Antioch","Ephesus"],"ci":2,"exp":"Acts 11:26 records that the disciples were called Christians first at Antioch."},
    {"slug":"mf-bib-04","col":"bible_quiz","cat":"bible_quiz","diff":"hard","prompt":"In how many days did Nehemiah and the people rebuild the broken wall of Jerusalem?","opts":["40 days","70 days","90 days","52 days"],"ci":3,"exp":"Nehemiah 6:15 states the wall of Jerusalem was completed in 52 days."},
    {"slug":"mf-ng-01","col":"naija_culture","cat":"naija_culture","diff":"easy","prompt":"What is the official capital of Cross River State in Nigeria?","opts":["Calabar","Uyo","Asaba","Yenagoa"],"ci":0,"exp":"Calabar is the capital of Cross River State, nicknamed The People's Paradise."},
    {"slug":"mf-ng-02","col":"naija_culture","cat":"naija_culture","diff":"medium","prompt":"Which Nigerian state carries the official slogan 'Food Basket of the Nation'?","opts":["Taraba","Benue","Plateau","Kogi"],"ci":1,"exp":"Benue State (capital: Makurdi) is known as the Food Basket of the Nation."},
    {"slug":"mf-ng-03","col":"naija_culture","cat":"naija_culture","diff":"medium","prompt":"In Igbo, what does the famous community proverb 'Igwebuike' mean?","opts":["Safe journey","Good morning","Strength in unity","Welcome home"],"ci":2,"exp":"Igwebuike celebrates collective solidarity—there is strength in unity."},
    {"slug":"mf-ng-04","col":"naija_culture","cat":"naija_culture","diff":"hard","prompt":"Which UNESCO World Heritage site in Adamawa State features ancient dry-stone terraces?","opts":["Osun Sacred Grove","Idanre Hills","Ikogosi Warm Springs","Sukur Cultural Landscape"],"ci":3,"exp":"Sukur Cultural Landscape in Adamawa became Nigeria's first UNESCO World Heritage site in 1999."},
    {"slug":"mf-trc-01","col":"clan_trivia","cat":"clan_trivia","diff":"easy","prompt":"What two credentials are required to create a privacy-minimal account on TRC?","opts":["Username and password only","National ID and bank card","Email and phone OTP","Passport photo and BVN"],"ci":0,"exp":"TRC requires only a username and password to register."},
    {"slug":"mf-trc-02","col":"clan_trivia","cat":"clan_trivia","diff":"medium","prompt":"Which TRC wallet bucket can be sold to verified P2P traders for fiat cashout?","opts":["Promotional TRC","Withdrawable Prize TRC","Ordinary TRC","Loyalty Points"],"ci":1,"exp":"Only Withdrawable Prize TRC from raffles or arena prizes can be sold on P2P."},
    {"slug":"mf-trc-03","col":"clan_trivia","cat":"clan_trivia","diff":"medium","prompt":"In TRC CHASE, how many points does a chaser score by matching the hot seat's wrong answer?","opts":["+2 points","+4 points","+6 points","+10 points"],"ci":2,"exp":"Rule B awards 3x normal points (+6) to every catching chaser and -2 to the hot seat."},
    {"slug":"mf-gk-01","col":"general_knowledge","cat":"general_knowledge","diff":"easy","prompt":"Who invented the World Wide Web (HTTP/HTML) at CERN in 1989?","opts":["Tim Berners-Lee","Alan Turing","Vint Cerf","Linus Torvalds"],"ci":0,"exp":"Sir Tim Berners-Lee invented the World Wide Web at CERN in 1989."},
    {"slug":"mf-gk-02","col":"general_knowledge","cat":"general_knowledge","diff":"medium","prompt":"In which country is the ancient rose-red carved city of Petra located?","opts":["Egypt","Jordan","Morocco","Oman"],"ci":1,"exp":"Petra is a Nabataean archaeological treasure in southern Jordan."},
    {"slug":"mf-gk-03","col":"general_knowledge","cat":"general_knowledge","diff":"medium","prompt":"Which scientist discovered penicillin in 1928, launching the antibiotic era?","opts":["Louis Pasteur","Edward Jenner","Alexander Fleming","Robert Koch"],"ci":2,"exp":"Alexander Fleming discovered penicillin in London in 1928."},
    {"slug":"mf-math-01","col":"mathematics","cat":"mathematics","diff":"easy","prompt":"Evaluate using order of operations: 18 + 6 x 7","opts":["60","168","54","72"],"ci":0,"exp":"Multiply first: 6 x 7 = 42, then add 18 to get 60."},
    {"slug":"mf-math-02","col":"mathematics","cat":"mathematics","diff":"medium","prompt":"What is the sum of the interior angles of a regular hexagon (6 sides)?","opts":["540 degrees","720 degrees","900 degrees","1080 degrees"],"ci":1,"exp":"Interior angle sum = (n - 2) x 180 = (6 - 2) x 180 = 720 degrees."},
    {"slug":"mf-math-03","col":"mathematics","cat":"mathematics","diff":"medium","prompt":"A right-angled triangle has legs of 9 cm and 12 cm. What is its hypotenuse?","opts":["13 cm","14 cm","15 cm","18 cm"],"ci":2,"exp":"sqrt(9^2 + 12^2) = sqrt(81 + 144) = sqrt(225) = 15 cm."},
    {"slug":"mf-math-04","col":"mathematics","cat":"mathematics","diff":"hard","prompt":"What is the Greatest Common Divisor (GCD) of 84 and 126?","opts":["14","21","28","42"],"ci":3,"exp":"84 = 42 x 2 and 126 = 42 x 3, so GCD(84, 126) = 42."},
    {"slug":"mf-phy-01","col":"science_physics","cat":"science_physics","diff":"easy","prompt":"A current of 4 A flows through a 15 Ohm resistor. What is the voltage across it?","opts":["60 V","19 V","3.75 V","30 V"],"ci":0,"exp":"By Ohm's Law (V = IR): 4 A x 15 Ohm = 60 V."},
    {"slug":"mf-phy-02","col":"science_physics","cat":"science_physics","diff":"medium","prompt":"What is the SI unit of frequency?","opts":["Pascal","Hertz","Joule","Tesla"],"ci":1,"exp":"Frequency (cycles per second) is measured in Hertz (Hz)."},
    {"slug":"mf-phy-03","col":"science_physics","cat":"science_physics","diff":"medium","prompt":"What is 25 degrees Celsius expressed in Fahrenheit?","opts":["68 F","72 F","77 F","82 F"],"ci":2,"exp":"F = (25 x 9/5) + 32 = 45 + 32 = 77 F."},
    {"slug":"mf-phy-04","col":"science_physics","cat":"science_physics","diff":"hard","prompt":"Calculate the kinetic energy of a 6 kg object moving at 10 m/s.","opts":["60 J","120 J","600 J","300 J"],"ci":3,"exp":"KE = 0.5 x m x v^2 = 0.5 x 6 x 100 = 300 J."},
    {"slug":"mf-chem-01","col":"science_chemistry","cat":"science_chemistry","diff":"easy","prompt":"What is the chemical symbol for Potassium?","opts":["K","P","Po","Pt"],"ci":0,"exp":"Potassium's symbol K comes from its Neo-Latin name kalium (atomic number 19)."},
    {"slug":"mf-chem-02","col":"science_chemistry","cat":"science_chemistry","diff":"easy","prompt":"Which element is the only metal that is liquid at standard room temperature?","opts":["Gallium","Mercury","Bromine","Cesium"],"ci":1,"exp":"Mercury (Hg, atomic number 80) is liquid at room temperature; Bromine is a liquid nonmetal."},
    {"slug":"mf-chem-03","col":"science_chemistry","cat":"science_chemistry","diff":"medium","prompt":"What is the chemical formula of Calcium Carbonate (limestone/chalk)?","opts":["CaO","Ca(OH)2","CaCO3","Na2CO3"],"ci":2,"exp":"Calcium carbonate has the formula CaCO3 (molar mass 100 g/mol)."},
    {"slug":"mf-chem-04","col":"science_chemistry","cat":"science_chemistry","diff":"hard","prompt":"At 25 C, an aqueous solution has a pH of 3.5. What is its pOH?","opts":["3.5","7.0","11.5","10.5"],"ci":3,"exp":"At 25 C, pH + pOH = 14.0, so pOH = 14.0 - 3.5 = 10.5."},
    {"slug":"mf-bio-01","col":"science_biology","cat":"science_biology","diff":"easy","prompt":"Which bone is the longest and strongest bone in the human body?","opts":["Femur","Humerus","Tibia","Pelvis"],"ci":0,"exp":"The femur (thigh bone) is the longest and strongest bone in the human skeleton."},
    {"slug":"mf-bio-02","col":"science_biology","cat":"science_biology","diff":"medium","prompt":"A severe deficiency of Vitamin C (ascorbic acid) causes which condition?","opts":["Rickets","Scurvy","Beriberi","Pellagra"],"ci":1,"exp":"Scurvy results from lack of Vitamin C, impairing collagen synthesis."},
    {"slug":"mf-bio-03","col":"science_biology","cat":"science_biology","diff":"medium","prompt":"Which gland secretes melatonin to regulate human sleep-wake circadian rhythms?","opts":["Thyroid gland","Adrenal gland","Pineal gland","Thymus"],"ci":2,"exp":"The pineal gland in the brain releases melatonin in response to darkness."},
    {"slug":"mf-bio-04","col":"science_biology","cat":"science_biology","diff":"hard","prompt":"Which mRNA codon serves as the standard universal START codon encoding Methionine?","opts":["UAA","UGA","GGC","AUG"],"ci":3,"exp":"AUG initiates protein translation and codes for Methionine (Met)."},
    {"slug":"mf-ast-01","col":"astronomy_space","cat":"astronomy_space","diff":"easy","prompt":"Which planet in our Solar System is the hottest due to its dense CO2 greenhouse atmosphere?","opts":["Venus","Mercury","Mars","Jupiter"],"ci":0,"exp":"Even though Mercury is closer to the Sun, Venus's thick CO2 atmosphere traps heat over 460 C."},
    {"slug":"mf-ast-02","col":"astronomy_space","cat":"astronomy_space","diff":"medium","prompt":"Which NASA/ESA/CSA infrared space observatory launched on 25 December 2021?","opts":["Hubble Telescope","James Webb Space Telescope","Kepler Telescope","Chandra Observatory"],"ci":1,"exp":"The James Webb Space Telescope (JWST) observes the deep infrared cosmos from L2."},
    {"slug":"mf-ast-03","col":"astronomy_space","cat":"astronomy_space","diff":"hard","prompt":"Which spacecraft became the first human-made probe to enter interstellar space?","opts":["Apollo 11","New Horizons","Voyager 1","Cassini"],"ci":2,"exp":"Launched in 1977, Voyager 1 crossed the heliopause into interstellar space in 2012."},
    {"slug":"mf-geo-01","col":"world_geography","cat":"world_geography","diff":"easy","prompt":"What is the official capital city of Kenya?","opts":["Nairobi","Mombasa","Kampala","Kigali"],"ci":0,"exp":"Nairobi is the capital and largest city of Kenya in East Africa."},
    {"slug":"mf-geo-02","col":"world_geography","cat":"world_geography","diff":"medium","prompt":"What is the official capital city of Australia?","opts":["Sydney","Canberra","Melbourne","Brisbane"],"ci":1,"exp":"Canberra was purpose-built as Australia's compromise federal capital between Sydney and Melbourne."},
    {"slug":"mf-geo-03","col":"world_geography","cat":"world_geography","diff":"medium","prompt":"Which African river is the deepest recorded river in the world and crosses the Equator twice?","opts":["River Nile","Zambezi River","Congo River","River Niger"],"ci":2,"exp":"The Congo River reaches depths over 220 m and arcs across the Equator twice."},
    {"slug":"mf-geo-04","col":"world_geography","cat":"world_geography","diff":"hard","prompt":"Which narrow waterway separates Europe from Africa between Spain and Morocco?","opts":["Strait of Hormuz","Bering Strait","Strait of Malacca","Strait of Gibraltar"],"ci":3,"exp":"The Strait of Gibraltar connects the Atlantic Ocean to the Mediterranean Sea."},
    {"slug":"mf-his-01","col":"world_history","cat":"world_history","diff":"easy","prompt":"In what year did Ghana become the first Sub-Saharan African nation to gain independence?","opts":["1957","1960","1963","1954"],"ci":0,"exp":"Under Kwame Nkrumah, Ghana gained independence on 6 March 1957."},
    {"slug":"mf-his-02","col":"world_history","cat":"world_history","diff":"medium","prompt":"Which West African emperor of Mali undertook the celebrated 1324 pilgrimage to Mecca?","opts":["Sundiata Keita","Mansa Musa","Askia Muhammad","Usman dan Fodio"],"ci":1,"exp":"Mansa Musa's 1324 pilgrimage put the Mali Empire and Timbuktu on medieval world maps."},
    {"slug":"mf-his-03","col":"world_history","cat":"world_history","diff":"medium","prompt":"In what year was the Treaty of Lagos signed establishing ECOWAS?","opts":["1963","1970","1975","1981"],"ci":2,"exp":"ECOWAS was founded by the Treaty of Lagos on 28 May 1975."},
    {"slug":"mf-his-04","col":"world_history","cat":"world_history","diff":"hard","prompt":"Which 1896 battle saw Emperor Menelik II's forces preserve Ethiopian sovereignty against Italy?","opts":["Battle of Omdurman","Battle of Isandlwana","Battle of Kirina","Battle of Adwa"],"ci":3,"exp":"Ethiopia's decisive victory at the Battle of Adwa in 1896 protected its independence."},
    {"slug":"mf-cs-01","col":"computing_tech","cat":"computing_tech","diff":"easy","prompt":"Which TCP port is the default for encrypted HTTPS web traffic?","opts":["443","80","22","5432"],"ci":0,"exp":"HTTPS runs HTTP over TLS on TCP port 443."},
    {"slug":"mf-cs-02","col":"computing_tech","cat":"computing_tech","diff":"easy","prompt":"What does HTTP status code 404 signify?","opts":["Forbidden","Not Found","Unauthorized","Bad Gateway"],"ci":1,"exp":"HTTP 404 Not Found means the requested resource does not exist on the server."},
    {"slug":"mf-cs-03","col":"computing_tech","cat":"computing_tech","diff":"medium","prompt":"What is the worst-case time complexity of Binary Search on a sorted array?","opts":["O(1)","O(n)","O(log n)","O(n^2)"],"ci":2,"exp":"Binary search halves the search range each step, giving O(log n) complexity."},
    {"slug":"mf-cs-04","col":"computing_tech","cat":"computing_tech","diff":"hard","prompt":"What is the decimal value of the hexadecimal number 0x2F?","opts":["31","45","51","47"],"ci":3,"exp":"0x2F = (2 x 16) + 15 = 32 + 15 = 47."},
    {"slug":"mf-eng-01","col":"english_literature","cat":"english_literature","diff":"easy","prompt":"What does the adjective 'ephemeral' mean?","opts":["Lasting for only a very brief time","Impossible to destroy","Found everywhere at once","Loud and discordant"],"ci":0,"exp":"Ephemeral means fleeting or short-lived."},
    {"slug":"mf-eng-02","col":"english_literature","cat":"english_literature","diff":"easy","prompt":"Who wrote the acclaimed novel 'Half of a Yellow Sun' (2006)?","opts":["Buchi Emecheta","Chimamanda Ngozi Adichie","Lola Shoneyin","Flora Nwapa"],"ci":1,"exp":"Chimamanda Ngozi Adichie won the Orange Prize for Fiction for Half of a Yellow Sun."},
    {"slug":"mf-eng-03","col":"english_literature","cat":"english_literature","diff":"medium","prompt":"Which word is the strongest ANTONYM of 'candid'?","opts":["Frank","Honest","Deceptive","Lucid"],"ci":2,"exp":"Candid means truthful and straightforward, so its opposite is deceptive."},
    {"slug":"mf-fin-01","col":"business_finance","cat":"business_finance","diff":"easy","prompt":"What is the simple interest on 100,000 NGN at 10% per year for 2 years?","opts":["20,000 NGN","10,000 NGN","15,000 NGN","25,000 NGN"],"ci":0,"exp":"Simple Interest = (100,000 x 10 x 2) / 100 = 20,000 NGN."},
    {"slug":"mf-fin-02","col":"business_finance","cat":"business_finance","diff":"medium","prompt":"What is the standard Value Added Tax (VAT) rate under Nigeria's Finance Act?","opts":["5%","7.5%","10%","15%"],"ci":1,"exp":"Nigeria's standard VAT rate was updated from 5% to 7.5% under the Finance Act."},
    {"slug":"mf-fin-03","col":"business_finance","cat":"business_finance","diff":"hard","prompt":"If a venture invests 500,000 NGN and realizes 125,000 NGN net profit, what is its ROI?","opts":["15%","20%","25%","30%"],"ci":2,"exp":"ROI = (125,000 / 500,000) x 100 = 25%."},
    {"slug":"mf-sp-01","col":"sports_athletics","cat":"sports_athletics","diff":"easy","prompt":"Which country won the 2022 FIFA World Cup in Qatar?","opts":["Argentina","France","Brazil","Croatia"],"ci":0,"exp":"Argentina defeated France on penalties after a 3-3 final in Lusail."},
    {"slug":"mf-sp-02","col":"sports_athletics","cat":"sports_athletics","diff":"medium","prompt":"Which African nation won the 2023 AFCON tournament held in early 2024?","opts":["Nigeria","Cote d'Ivoire","Senegal","Morocco"],"ci":1,"exp":"Host nation Cote d'Ivoire rallied to defeat Nigeria 2-1 in Abidjan."},
    {"slug":"mf-sp-03","col":"sports_athletics","cat":"sports_athletics","diff":"medium","prompt":"Which Nigerian striker scored a record 10 goals at the 2015 FIFA U-17 World Cup?","opts":["Kelechi Iheanacho","Taiwo Awoniyi","Victor Osimhen","Samuel Chukwueze"],"ci":2,"exp":"Victor Osimhen scored 10 goals as Nigeria's Golden Eaglets lifted a record 5th U-17 title."},
    {"slug":"mf-art-01","col":"music_film_arts","cat":"music_film_arts","diff":"easy","prompt":"Which Nigerian modernist painted the iconic 1974 portrait 'Tutu'?","opts":["Ben Enwonwu","Bruce Onobrakpeya","Yusuf Grillo","Nike Davies-Okundaye"],"ci":0,"exp":"Ben Enwonwu's 1974 portrait of Princess Adetutu Ademiluyi is hailed as the African Mona Lisa."},
    {"slug":"mf-art-02","col":"music_film_arts","cat":"music_film_arts","diff":"medium","prompt":"Which 2023 Nollywood film directed by Funke Akindele was the first to pass 1 billion NGN at the Nigerian box office?","opts":["King of Boys","A Tribe Called Judah","Anikulapo","The Wedding Party"],"ci":1,"exp":"A Tribe Called Judah broke the 1 billion NGN Nigerian box-office milestone in early 2024."},
    {"slug":"mf-art-03","col":"music_film_arts","cat":"music_film_arts","diff":"medium","prompt":"Which Nigerian hit single by Rema became the first African song to surpass 1 billion Spotify streams?","opts":["Essence","Last Last","Calm Down","Fall"],"ci":2,"exp":"Rema's 'Calm Down' (with Selena Gomez remix) became the first African track past 1B Spotify streams."},
    {"slug":"mf-law-01","col":"law_civics","cat":"law_civics","diff":"easy","prompt":"In which city is the headquarters of the African Union (AU) located?","opts":["Addis Ababa","Abuja","Cairo","Nairobi"],"ci":0,"exp":"The African Union Commission is headquartered in Addis Ababa, Ethiopia."},
    {"slug":"mf-law-02","col":"law_civics","cat":"law_civics","diff":"medium","prompt":"In which city is the ECOWAS Commission headquartered?","opts":["Accra","Abuja","Dakar","Lagos"],"ci":1,"exp":"The ECOWAS Commission headquarters is situated in Abuja, Nigeria."},
    {"slug":"mf-law-03","col":"law_civics","cat":"law_civics","diff":"medium","prompt":"Which United Nations judicial body sits at the Peace Palace in The Hague?","opts":["Security Council","World Trade Organization","International Court of Justice","General Assembly"],"ci":2,"exp":"The International Court of Justice (ICJ) is the principal UN judicial organ in The Hague."},
    {"slug":"mf-log-01","col":"logic_puzzles","cat":"logic_puzzles","diff":"easy","prompt":"If today is Wednesday, what day of the week will it be in 10 days?","opts":["Saturday","Friday","Sunday","Monday"],"ci":0,"exp":"10 mod 7 = 3; three days after Wednesday is Saturday."},
    {"slug":"mf-log-02","col":"logic_puzzles","cat":"logic_puzzles","diff":"medium","prompt":"Convert a steady speed of 20 m/s into km/h.","opts":["60 km/h","72 km/h","80 km/h","90 km/h"],"ci":1,"exp":"Multiply m/s by 3.6: 20 x 3.6 = 72 km/h."},
    {"slug":"mf-log-03","col":"logic_puzzles","cat":"logic_puzzles","diff":"hard","prompt":"What is the next number in the sequence: 3, 7, 13, 21, 31, ...?","opts":["39","41","43","45"],"ci":2,"exp":"Differences grow by +2 (+4, +6, +8, +10, +12): 31 + 12 = 43."}
  ]$json$;
  v_item record;
  v_family_id uuid;
  v_question_id uuid;
  v_canon jsonb;
begin
  for v_item in
    select * from jsonb_to_recordset(v_seed) as x(
      slug text,
      col text,
      cat text,
      diff text,
      prompt text,
      opts jsonb,
      ci smallint,
      exp text
    )
  loop
    v_family_id := regexp_replace(
      md5('trc:mf2026:family:' || v_item.slug),
      '(.{8})(.{4})(.{4})(.{4})(.{12})',
      '\1-\2-\3-\4-\5'
    )::uuid;
    v_question_id := regexp_replace(
      md5('trc:mf2026:question:' || v_item.slug),
      '(.{8})(.{4})(.{4})(.{4})(.{12})',
      '\1-\2-\3-\4-\5'
    )::uuid;

    insert into public.trc_question_families (
      id, fact_fingerprint, canonical_fact, primary_category, subcategory
    ) values (
      v_family_id,
      'mf2026:' || v_item.slug,
      v_item.prompt,
      v_item.cat,
      v_item.col
    )
    on conflict (fact_fingerprint) do nothing;

    select id into v_family_id
    from public.trc_question_families
    where fact_fingerprint = 'mf2026:' || v_item.slug;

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
      v_item.col,
      v_item.diff,
      'TRC Editorial Multi-Field Pack',
      'verified_archive_20261303',
      'approved',
      'en',
      false
    )
    on conflict (id) do nothing;

    insert into public.trc_question_collection_items (collection_id, question_id)
    values (v_item.col, v_question_id)
    on conflict (collection_id, question_id) do nothing;

    insert into public.trc_question_collection_items (collection_id, question_id)
    values ('chase_core', v_question_id)
    on conflict (collection_id, question_id) do nothing;
  end loop;
end $$;

-- 5. Persisted /recap likes & comments (replaces ephemeral client-only React state)
create table if not exists public.trc_recap_likes (
  id uuid primary key default gen_random_uuid(),
  recap_key text not null check (length(btrim(recap_key)) between 2 and 80),
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  unique (recap_key, user_id)
);

create index if not exists trc_recap_likes_recap_key_idx
  on public.trc_recap_likes (recap_key);
create index if not exists trc_recap_likes_user_id_idx
  on public.trc_recap_likes (user_id);

alter table public.trc_recap_likes enable row level security;
revoke all on public.trc_recap_likes from public;
grant select on public.trc_recap_likes to anon, authenticated;
grant insert, delete on public.trc_recap_likes to authenticated;
grant all on public.trc_recap_likes to service_role;

drop policy if exists trc_recap_likes_select_public on public.trc_recap_likes;
create policy trc_recap_likes_select_public on public.trc_recap_likes
  for select to anon, authenticated
  using (true);

drop policy if exists trc_recap_likes_insert_own on public.trc_recap_likes;
create policy trc_recap_likes_insert_own on public.trc_recap_likes
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists trc_recap_likes_delete_own on public.trc_recap_likes;
create policy trc_recap_likes_delete_own on public.trc_recap_likes
  for delete to authenticated
  using ((select auth.uid()) = user_id);

create table if not exists public.trc_recap_comments (
  id uuid primary key default gen_random_uuid(),
  recap_key text not null check (length(btrim(recap_key)) between 2 and 80),
  user_id uuid not null references public.profiles(id) on delete cascade,
  author_label text not null check (length(btrim(author_label)) between 1 and 80),
  body text not null check (length(btrim(body)) between 1 and 400),
  created_at timestamptz not null default now()
);

create index if not exists trc_recap_comments_recap_key_created_idx
  on public.trc_recap_comments (recap_key, created_at desc);
create index if not exists trc_recap_comments_user_id_idx
  on public.trc_recap_comments (user_id);

alter table public.trc_recap_comments enable row level security;
revoke all on public.trc_recap_comments from public;
grant select on public.trc_recap_comments to anon, authenticated;
grant insert, delete on public.trc_recap_comments to authenticated;
grant all on public.trc_recap_comments to service_role;

drop policy if exists trc_recap_comments_select_public on public.trc_recap_comments;
create policy trc_recap_comments_select_public on public.trc_recap_comments
  for select to anon, authenticated
  using (true);

drop policy if exists trc_recap_comments_insert_own on public.trc_recap_comments;
create policy trc_recap_comments_insert_own on public.trc_recap_comments
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists trc_recap_comments_delete_own_or_staff on public.trc_recap_comments;
create policy trc_recap_comments_delete_own_or_staff on public.trc_recap_comments
  for delete to authenticated
  using ((select auth.uid()) = user_id or (select private.is_admin()));

-- 6. Persisted Battle Night Q&A (replaces fake local-only BattleNightKit Q&A state)
create table if not exists public.trc_box_event_questions (
  id uuid primary key default gen_random_uuid(),
  event_id uuid not null references public.box_events(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  author_label text not null check (length(btrim(author_label)) between 1 and 80),
  question_body text not null check (length(btrim(question_body)) between 2 and 320),
  staff_answer text,
  answered_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now()
);

create index if not exists trc_box_event_questions_event_created_idx
  on public.trc_box_event_questions (event_id, created_at desc);
create index if not exists trc_box_event_questions_user_id_idx
  on public.trc_box_event_questions (user_id);

alter table public.trc_box_event_questions enable row level security;
revoke all on public.trc_box_event_questions from public;
grant select on public.trc_box_event_questions to anon, authenticated;
grant insert, update, delete on public.trc_box_event_questions to authenticated;
grant all on public.trc_box_event_questions to service_role;

drop policy if exists trc_box_event_questions_select_public on public.trc_box_event_questions;
create policy trc_box_event_questions_select_public on public.trc_box_event_questions
  for select to anon, authenticated
  using (true);

drop policy if exists trc_box_event_questions_insert_own on public.trc_box_event_questions;
create policy trc_box_event_questions_insert_own on public.trc_box_event_questions
  for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists trc_box_event_questions_update_staff on public.trc_box_event_questions;
create policy trc_box_event_questions_update_staff on public.trc_box_event_questions
  for update to authenticated
  using ((select private.is_admin()))
  with check ((select private.is_admin()));

drop policy if exists trc_box_event_questions_delete_own_or_staff on public.trc_box_event_questions;
create policy trc_box_event_questions_delete_own_or_staff on public.trc_box_event_questions
  for delete to authenticated
  using ((select auth.uid()) = user_id or (select private.is_admin()));

-- 7. Authenticated safe view counter RPC for tutorials and trailers
create or replace function public.trc_increment_media_view(
  p_kind text,
  p_id uuid
)
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_uid uuid := (select auth.uid());
  v_new_count integer := 0;
begin
  if v_uid is null then
    raise exception 'Authentication required' using errcode = '42501';
  end if;
  if p_id is null then
    return 0;
  end if;

  if p_kind = 'tutorial' then
    update public.tiktok_tutorials
    set views_count = coalesce(views_count, 0) + 1
    where id = p_id
    returning views_count into v_new_count;
  elsif p_kind = 'trailer' then
    update public.movie_trailers
    set views_count = coalesce(views_count, 0) + 1
    where id = p_id
    returning views_count into v_new_count;
  else
    raise exception 'Unsupported media kind' using errcode = '22023';
  end if;

  return coalesce(v_new_count, 0);
end;
$$;

revoke all on function public.trc_increment_media_view(text, uuid) from public, anon;
grant execute on function public.trc_increment_media_view(text, uuid) to authenticated, service_role;
