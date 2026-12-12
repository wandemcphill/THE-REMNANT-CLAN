export type ChaseDifficulty = "easy" | "medium" | "hard";

export interface ChaseCanonicalOption {
  id: string;
  label: string;
}

export interface ChaseQuestionItem {
  id: string;
  familyId: string;
  prompt: string;
  category: string;
  difficulty: ChaseDifficulty;
  options: ChaseCanonicalOption[];
  correctOptionId: string;
  explanation: string;
  source: string;
  provenance: string;
  language: string;
}

type RawChaseSeedTuple = [
  id: string,
  category: string,
  difficulty: ChaseDifficulty,
  prompt: string,
  opts: [string, string, string, string],
  correctIdx: 0 | 1 | 2 | 3,
  explanation: string,
];

const RAW_CHASE_SEED: RawChaseSeedTuple[] = [
  // 1. Naija Culture & Lifestyle (8)
  ["chase-q-001", "naija_culture", "easy", "In Nigerian Pidgin, what does 'No wahala' mean?", ["No problem", "Come quickly", "Speak louder", "Wait outside"], 0, "'No wahala' means no trouble or no problem."],
  ["chase-q-002", "naija_culture", "easy", "Which Nigerian city is popularly nicknamed 'Centre of Excellence'?", ["Abuja", "Lagos", "Ibadan", "Port Harcourt"], 1, "Lagos State's official slogan is Centre of Excellence."],
  ["chase-q-003", "naija_culture", "medium", "What does 'Soro Soke' translate to in Yoruba?", ["Sit down quietly", "Speak up", "Run fast", "Hold on"], 1, "'Soro soke' literally means speak up or speak louder in Yoruba."],
  ["chase-q-004", "naija_culture", "medium", "Which festival is celebrated by the Yoruba in Osogbo in honour of the river goddess?", ["Argungu Festival", "Ofala Festival", "Osun-Osogbo Festival", "New Yam Festival"], 2, "The Osun-Osogbo Festival is held annually at the Osun Sacred Grove."],
  ["chase-q-005", "naija_culture", "hard", "Which Nigerian traditional talking drum can mimic human tonal speech patterns across Yoruba ceremonies?", ["Gangan (Dundun)", "Ogene", "Kalangu", "Ekwe"], 0, "The hourglass-shaped Dundun/Gangan talking drum varies pitch to imitate tonal speech."],
  ["chase-q-006", "naija_culture", "hard", "Which eastern Nigerian festival celebrates the annual harvest of the staple tuber crop with Igbo royal blessings?", ["Durbar", "Iri Ji (New Yam Festival)", "Eyo Festival", "Bori"], 1, "Iri Ji Ohuru (New Yam Festival) marks the end of the harvest and beginning of a new season."],
  ["chase-q-007", "naija_culture", "easy", "What colour stripes appear on the national flag of Nigeria?", ["Green and White", "Green, Yellow and White", "Green and Gold", "Blue and White"], 0, "Nigeria's flag features three vertical bands: green, white, green."],
  ["chase-q-008", "naija_culture", "medium", "Which famous masquerade procession in Lagos wears flowing white robes and carries tall staffs?", ["Egungun", "Eyo (Adamu Orisha)", "Ekpo", "Mmanwu"], 1, "The Eyo masquerades of Lagos wear white robes and wide-brimmed hats."],

  // 2. History (7)
  ["chase-q-009", "history", "easy", "In what year did Nigeria gain independence?", ["1957", "1960", "1963", "1966"], 1, "Nigeria became independent on 1 October 1960."],
  ["chase-q-010", "history", "easy", "In what year did Nigeria become a Republic?", ["1960", "1961", "1963", "1979"], 2, "Nigeria became a Federal Republic on 1 October 1963."],
  ["chase-q-011", "history", "medium", "Who designed the Nigerian national flag in 1959?", ["Nnamdi Azikiwe", "Michael Taiwo Akinkunmi", "Obafemi Awolowo", "Tafawa Balewa"], 1, "Michael Taiwo Akinkunmi designed the green-white-green flag while studying in London."],
  ["chase-q-012", "history", "medium", "Which Nigerian nationalist served as the country's first Prime Minister at independence?", ["Sir Abubakar Tafawa Balewa", "Nnamdi Azikiwe", "Herbert Macaulay", "Ahmadu Bello"], 0, "Sir Abubakar Tafawa Balewa was Nigeria's first and only Prime Minister (1960-1966)."],
  ["chase-q-013", "history", "hard", "In which year were the Northern and Southern Protectorates of Nigeria amalgamated?", ["1901", "1914", "1922", "1947"], 1, "Lord Lugard amalgamated the Northern and Southern Protectorates in 1914."],
  ["chase-q-014", "history", "hard", "Which ancient Nigerian bronze-casting culture dates back to around 900 BCE - 200 CE in central Nigeria?", ["Ife Culture", "Benin Guild", "Nok Culture", "Igbo-Ukwu"], 2, "The Nok culture is celebrated for ancient terracotta sculptures and early iron smelting."],
  ["chase-q-015", "history", "medium", "When did Abuja officially replace Lagos as Nigeria's Federal Capital?", ["1976", "1983", "1991", "1999"], 2, "Abuja officially became Nigeria's capital on 12 December 1991."],

  // 3. Geography (7)
  ["chase-q-016", "geography", "easy", "Which is the largest continent on Earth by land area?", ["Africa", "Asia", "North America", "Europe"], 1, "Asia covers roughly 30% of Earth's total land area."],
  ["chase-q-017", "geography", "easy", "How many states plus the FCT make up Nigeria?", ["32 states + FCT", "36 states + FCT", "37 states + FCT", "30 states + FCT"], 1, "Nigeria comprises 36 states and the Federal Capital Territory (Abuja)."],
  ["chase-q-018", "geography", "medium", "At which Nigerian city do the Niger and Benue rivers meet?", ["Onitsha", "Lokoja", "Makurdi", "Yenagoa"], 1, "Lokoja in Kogi State sits at the confluence of the Niger and Benue rivers."],
  ["chase-q-019", "geography", "medium", "Which ocean borders Nigeria's southern coastline?", ["Indian Ocean", "Atlantic Ocean", "Pacific Ocean", "Mediterranean Sea"], 1, "Nigeria's southern coast lies on the Gulf of Guinea in the Atlantic Ocean."],
  ["chase-q-020", "geography", "hard", "Which mountain peak is the highest point in Nigeria?", ["Olumo Rock", "Zuma Rock", "Chappal Waddi", "Idanre Hill"], 2, "Chappal Waddi in Taraba State reaches approximately 2,419 metres."],
  ["chase-q-021", "geography", "hard", "Which country shares the longest land border with Nigeria?", ["Benin", "Niger", "Cameroon", "Chad"], 2, "Nigeria's eastern border with Cameroon is roughly 1,975 km, longer than the Niger border."],
  ["chase-q-022", "geography", "easy", "Which river is the longest river flowing through West Africa and Nigeria?", ["River Benue", "River Niger", "Cross River", "River Ogun"], 1, "The River Niger stretches about 4,180 km across West Africa into the Niger Delta."],

  // 4. Sports & Football (8)
  ["chase-q-023", "sports", "easy", "What is the official nickname of Nigeria's senior men's national football team?", ["Black Stars", "Super Eagles", "Indomitable Lions", "Pharaohs"], 1, "Nigeria's senior men's national team is called the Super Eagles."],
  ["chase-q-024", "sports", "easy", "How many players are on the pitch for one football team during standard kickoff?", ["9", "10", "11", "12"], 2, "A standard football team starts with 11 players including the goalkeeper."],
  ["chase-q-025", "sports", "medium", "In which year did Nigeria's U-23 Dream Team win Olympic Football Gold in Atlanta?", ["1994", "1996", "1998", "2000"], 1, "Nigeria defeated Argentina 3-2 in the 1996 Atlanta Olympic men's football final."],
  ["chase-q-026", "sports", "medium", "Which Nigerian women's sprinter set the 100m hurdles world record of 12.12s in 2022?", ["Blessing Okagbare", "Tobi Amusan", "Chioma Ajunwa", "Ese Brume"], 1, "Tobi Amusan ran 12.12 seconds at the 2022 World Athletics Championships."],
  ["chase-q-027", "sports", "hard", "Which stadium in Lagos hosted the 1980 Africa Cup of Nations final won by Nigeria?", ["Teslim Balogun Stadium", "National Stadium Surulere", "Mobolaji Johnson Arena", "Godswill Akpabio Stadium"], 1, "The National Stadium in Surulere hosted the 1980 AFCON final where Nigeria beat Algeria 3-0."],
  ["chase-q-028", "sports", "hard", "How many AFCON titles has Nigeria's senior men's team won up to 2025?", ["2", "3", "4", "5"], 1, "Nigeria won the Africa Cup of Nations in 1980, 1994, and 2013 (3 titles)."],
  ["chase-q-029", "sports", "medium", "Who became the first Nigerian athlete to win an individual Olympic gold medal in 1996?", ["Falilat Ogunkoya", "Chioma Ajunwa", "Mary Onyali", "Sunday Bada"], 1, "Chioma Ajunwa won women's long jump gold at Atlanta 1996."],
  ["chase-q-030", "sports", "easy", "What is the nickname of Nigeria's senior women's national football team?", ["Super Falcons", "D'Tigress", "Falconets", "Flamingos"], 0, "Nigeria's senior women's national football team is the Super Falcons."],

  // 5. Music & Entertainment (7)
  ["chase-q-031", "entertainment", "easy", "What is Nigeria's globally renowned film industry popularly called?", ["Ghallywood", "Nollywood", "Bollywood", "Kannywood"], 1, "Nollywood is Nigeria's main film industry, alongside Kannywood in the north."],
  ["chase-q-032", "entertainment", "easy", "Which Nigerian pioneer is widely credited with creating the Afrobeat genre in the 1970s?", ["King Sunny Ade", "Fela Anikulapo Kuti", "Ebenezer Obey", "Majek Fashek"], 1, "Fela Kuti pioneered Afrobeat by fusing West African rhythms with funk and jazz."],
  ["chase-q-033", "entertainment", "medium", "Which African artist won the inaugural Grammy Award for Best African Music Performance in 2024?", ["Burna Boy", "Tyla", "Wizkid", "Davido"], 1, "South Africa's Tyla won the inaugural Grammy for Best African Music Performance in 2024 for 'Water'; Burna Boy won Best Global Music Album in 2021."],
  ["chase-q-034", "entertainment", "medium", "Which iconic Nigerian juju musician released 'Juju Music' in 1982 for international audiences?", ["Shina Peters", "King Sunny Ade", "Orlando Owoh", "I.K. Dairo"], 1, "King Sunny Ade brought Juju music to global prominence with 'Juju Music'."],
  ["chase-q-035", "entertainment", "hard", "In what year did Nollywood classic 'Living in Bondage' help spark the modern Nigerian home-video boom?", ["1986", "1992", "1998", "2001"], 1, "'Living in Bondage' (1992) is widely recognized as a catalyst of modern Nollywood."],
  ["chase-q-036", "entertainment", "hard", "Which Nigerian author wrote the acclaimed novel 'Things Fall Apart'?", ["Wole Soyinka", "Chinua Achebe", "Chimamanda Ngozi Adichie", "Ben Okri"], 1, "Chinua Achebe published 'Things Fall Apart' in 1958."],
  ["chase-q-037", "entertainment", "medium", "Which Nigerian writer became the first African laureate of the Nobel Prize in Literature (1986)?", ["Chinua Achebe", "Wole Soyinka", "Flora Nwapa", "Gabriel Okara"], 1, "Wole Soyinka won the Nobel Prize in Literature in 1986."],

  // 6. Food & Everyday Nigerian Life (7)
  ["chase-q-038", "food_and_lifestyle", "easy", "What is Nigeria's popular spiced grilled beef skewer dish called?", ["Kilishi", "Suya", "Asun", "Nkwobi"], 1, "Suya is skewered beef coated in spicy yaji peanut blend and grilled over open flame."],
  ["chase-q-039", "food_and_lifestyle", "easy", "Which leafy green soup thickened with melon seeds is famous across Nigeria?", ["Ogbono", "Egusi", "Banga", "Afang"], 1, "Egusi soup is made from ground melon seeds, leafy vegetables, palm oil, and spices."],
  ["chase-q-040", "food_and_lifestyle", "medium", "What legume is the primary ingredient used to make traditional Akara and Moi Moi?", ["Bambara nuts", "Black-eyed peas / Honey beans", "Soya beans", "Groundnuts"], 1, "Peeled black-eyed peas or Oloyin honey beans are blended to make Akara and Moi Moi."],
  ["chase-q-041", "food_and_lifestyle", "medium", "What dried, thin-sliced spiced beef delicacy originates largely from northern Nigeria?", ["Suya", "Kilishi", "Pepper soup", "Kunu"], 1, "Kilishi is sun-dried, spiced beef jerky popular across northern Nigeria."],
  ["chase-q-042", "food_and_lifestyle", "hard", "Which creamy fermented grain drink made from millet or sorghum is commonly served chilled?", ["Zobo", "Kunu Zaki", "Chapman", "Palm wine"], 1, "Kunu Zaki is a traditional northern Nigerian fermented millet/sorghum beverage."],
  ["chase-q-043", "food_and_lifestyle", "hard", "What palm-fruit-based soup is native to the Urhobo and Delta region?", ["Ofe Nsala", "Banga / Ofe Akwu", "Ewedu", "Miyan Kuka"], 1, "Banga (Delta) and Ofe Akwu (Igbo) are rich soups built from extracted palm nut juice."],
  ["chase-q-044", "food_and_lifestyle", "easy", "Which bright red Nigerian hibiscus drink is commonly flavoured with pineapple, ginger, and cloves?", ["Fura da Nono", "Zobo", "Kunu Aya", "Sobolo"], 1, "In Nigeria, hibiscus drink is widely known as Zobo (known as Sobolo in Ghana)."],

  // 7. Science & Technology (7)
  ["chase-q-045", "science", "easy", "What is the chemical symbol for gold?", ["Ag", "Au", "Gd", "Go"], 1, "Gold's chemical symbol Au comes from the Latin word 'aurum'."],
  ["chase-q-046", "science", "easy", "Which planet in our solar system is closest to the Sun?", ["Venus", "Mercury", "Mars", "Earth"], 1, "Mercury orbits closest to the Sun, though Venus is hotter."],
  ["chase-q-047", "science", "medium", "What gas makes up approximately 78% of Earth's atmosphere?", ["Oxygen", "Carbon Dioxide", "Nitrogen", "Argon"], 2, "Earth's atmosphere is roughly 78% nitrogen and 21% oxygen."],
  ["chase-q-048", "science", "medium", "Roughly how long does light from the Sun take to reach Earth?", ["About 8 seconds", "About 8 minutes", "About 8 hours", "Instantaneous"], 1, "Sunlight takes roughly 8 minutes and 20 seconds to travel 150 million km."],
  ["chase-q-049", "science", "hard", "Which Nigerian computer scientist won the 1989 Gordon Bell Prize for parallel processing work?", ["Bartholomew Nnaji", "Philip Emeagwali", "Jelani Aliyu", "Silas Adekunle"], 1, "Philip Emeagwali received the 1989 Gordon Bell Prize for Connection Machine computations."],
  ["chase-q-050", "science", "hard", "What SI unit measures electrical resistance?", ["Volt", "Ampere", "Ohm", "Watt"], 2, "Electrical resistance is measured in Ohms (Ω)."],
  ["chase-q-051", "science", "medium", "Which organ in the human body produces insulin?", ["Liver", "Kidney", "Pancreas", "Spleen"], 2, "Beta cells in the pancreas secrete insulin to regulate blood glucose."],

  // 8. Business & Finance (7)
  ["chase-q-052", "business", "easy", "How many kobo make 1 Nigerian Naira?", ["10", "50", "100", "1000"], 2, "100 kobo equals 1 Naira."],
  ["chase-q-053", "business", "easy", "Which city serves as the commercial home of the Nigerian Exchange Group (NGX)?", ["Abuja", "Lagos", "Kano", "Enugu"], 1, "The Nigerian Exchange Group headquarters is in Lagos."],
  ["chase-q-054", "business", "medium", "In Nigeria, what does CBN stand for?", ["Central Business Network", "Central Bank of Nigeria", "Commercial Banking Bureau", "Capital Board Nigeria"], 1, "CBN is the Central Bank of Nigeria, established in 1958."],
  ["chase-q-055", "business", "medium", "Which Nigerian commercial sector accounts for the largest share of Nigeria's labour force?", ["Aviation", "Agriculture & Informal Trade", "Oil Refining", "Maritime Shipping"], 1, "Agriculture and small-scale trade employ the largest share of Nigerians."],
  ["chase-q-056", "business", "hard", "What does 'CAC' stand for when registering a formal company in Nigeria?", ["Corporate Affairs Commission", "Commerce Authority Council", "Central Audit Committee", "Chartered Accounting Council"], 0, "The Corporate Affairs Commission (CAC) handles business registration in Nigeria."],
  ["chase-q-057", "business", "hard", "What financial ratio equals (Current Assets) divided by (Current Liabilities)?", ["Debt Ratio", "Current Ratio", "Gross Margin", "Price-Earnings Ratio"], 1, "Current Ratio measures short-term liquidity as current assets over current liabilities."],
  ["chase-q-058", "business", "easy", "What is the official ISO currency code for the Nigerian Naira?", ["NGR", "NGN", "NRA", "NGA"], 1, "NGN is the ISO 4217 currency code for the Nigerian Naira."],

  // 9. Everyday Strategy & Decision Puzzles (7)
  ["chase-q-059", "everyday_life", "easy", "If a Lagos Danfo leaves at 07:45 and the trip takes 55 minutes, when does it arrive?", ["08:30", "08:40", "08:45", "08:50"], 1, "45 + 55 = 100 minutes from 07:00, which is 08:40."],
  ["chase-q-060", "everyday_life", "medium", "In West Africa Time (WAT / Africa/Lagos), what is the UTC offset year-round?", ["UTC+0", "UTC+1", "UTC+2", "UTC+3"], 1, "Africa/Lagos observes West Africa Time (UTC+1) year-round without DST."],
  ["chase-q-061", "everyday_life", "medium", "You buy 3 items at ₦450 each and pay with a ₦2,000 note. How much change should you get?", ["₦550", "₦650", "₦750", "₦850"], 1, "3 × ₦450 = ₦1,350; ₦2,000 - ₦1,350 = ₦650."],
  ["chase-q-062", "everyday_life", "hard", "If a clock shows 3:15, what is the exact angle between the hour and minute hands?", ["0 degrees", "7.5 degrees", "15 degrees", "22.5 degrees"], 1, "At 3:15 the minute hand is at 90°, while the hour hand has moved a quarter of 30° = 7.5° past 3 (97.5°)."],
  ["chase-q-063", "everyday_life", "easy", "Which day comes 3 days after Thursday?", ["Saturday", "Sunday", "Monday", "Tuesday"], 1, "Friday (1), Saturday (2), Sunday (3)."],
  ["chase-q-064", "everyday_life", "hard", "A trader buys 100 TRC at ₦0.80 each and sells them at ₦0.95 each. What is the total profit?", ["₦12", "₦15", "₦18", "₦20"], 1, "Margin is ₦0.15 × 100 = ₦15."],
  ["chase-q-065", "everyday_life", "medium", "Which Nigerian traffic safety agency uses the acronym FRSC?", ["Federal Road Safety Corps", "Federal Rail Service Commission", "Fast Response Security Command", "Federal Route Control"], 0, "FRSC stands for Federal Road Safety Corps."],

  // 10. Logic & Numbers (7)
  ["chase-q-066", "logic", "easy", "What is the next number in the sequence: 2, 6, 12, 20, 30, ...?", ["38", "40", "42", "44"], 2, "Differences increase by 2 (+4, +6, +8, +10, +12): 30 + 12 = 42."],
  ["chase-q-067", "logic", "easy", "A snail climbs 3m each day and slips 2m each night up a 10m well. On which day does it reach the top?", ["Day 7", "Day 8", "Day 9", "Day 10"], 1, "After 7 nights it is at 7m; on Day 8 it climbs +3m to hit 10m before slipping."],
  ["chase-q-068", "logic", "medium", "If 5 machines take 5 minutes to make 5 parts, how long do 100 machines take to make 100 parts?", ["1 minute", "5 minutes", "20 minutes", "100 minutes"], 1, "Each machine takes 5 minutes to make 1 part, so 100 machines in parallel still take 5 minutes."],
  ["chase-q-069", "logic", "medium", "In a race, you overtake the person in 2nd place. What position are you now in?", ["1st place", "2nd place", "3rd place", "4th place"], 1, "If you overtake the 2nd-place runner, you take their 2nd place spot!"],
  ["chase-q-070", "logic", "hard", "A bat and ball cost ₦1,100 together. The bat costs ₦1,000 more than the ball. How much does the ball cost?", ["₦100", "₦50", "₦150", "₦25"], 1, "₦50 ball + ₦1,050 bat = ₦1,100 (difference is ₦1,000)."],
  ["chase-q-071", "logic", "hard", "What is 15% of 200 minus 10% of 100?", ["15", "20", "25", "30"], 1, "15% of 200 is 30; 10% of 100 is 10; 30 - 10 = 20."],
  ["chase-q-072", "logic", "hard", "Which positive integer is neither prime nor composite?", ["0", "1", "2", "4"], 1, "1 has only one positive divisor, so by definition it is neither prime nor composite."],
];

const OPTION_IDS = ["opt_a", "opt_b", "opt_c", "opt_d"] as const;

export const CHASE_QUESTION_SEED_PACK: ReadonlyArray<ChaseQuestionItem> = RAW_CHASE_SEED.map(
  ([id, category, difficulty, prompt, opts, correctIdx, explanation]) => ({
    id,
    familyId: `fam-${id}`,
    prompt,
    category,
    difficulty,
    options: opts.map((label, idx) => ({
      id: OPTION_IDS[idx],
      label,
    })),
    correctOptionId: OPTION_IDS[correctIdx],
    explanation,
    source: "TRC Editorial",
    provenance: "verified_archive",
    language: "en",
  }),
);
