export interface NigerianStateFact {
  state: string;
  capital: string;
  slogan: string;
  zone:
    | "North Central"
    | "North East"
    | "North West"
    | "South East"
    | "South South"
    | "South West";
  createdYear: number;
  landmark: string;
}

export interface NaijaPhraseFact {
  expression: string;
  language: "Yoruba" | "Igbo" | "Hausa" | "Nigerian Pidgin";
  meaning: string;
  note: string;
}

export interface CuratedFact {
  subcategory: string;
  difficulty: "easy" | "medium" | "hard";
  prompt: string;
  answer: string;
  distractors: [string, string, string];
  explanation: string;
}

export const NIGERIAN_STATES: readonly NigerianStateFact[] = [
  { state: "Abia", capital: "Umuahia", slogan: "God's Own State", zone: "South East", createdYear: 1991, landmark: "National War Museum, Umuahia" },
  { state: "Adamawa", capital: "Yola", slogan: "Land of Beauty", zone: "North East", createdYear: 1991, landmark: "Sukur Cultural Landscape" },
  { state: "Akwa Ibom", capital: "Uyo", slogan: "Land of Promise", zone: "South South", createdYear: 1987, landmark: "Ibeno Beach" },
  { state: "Anambra", capital: "Awka", slogan: "Light of the Nation", zone: "South East", createdYear: 1991, landmark: "Ogbunike Caves" },
  { state: "Bauchi", capital: "Bauchi", slogan: "Pearl of Tourism", zone: "North East", createdYear: 1976, landmark: "Yankari Game Reserve" },
  { state: "Bayelsa", capital: "Yenagoa", slogan: "Glory of All Lands", zone: "South South", createdYear: 1996, landmark: "Oloibiri Oil Museum Site" },
  { state: "Benue", capital: "Makurdi", slogan: "Food Basket of the Nation", zone: "North Central", createdYear: 1976, landmark: "Ikwe Wildlife Park" },
  { state: "Borno", capital: "Maiduguri", slogan: "Home of Peace", zone: "North East", createdYear: 1976, landmark: "Lake Chad Basin" },
  { state: "Cross River", capital: "Calabar", slogan: "The People's Paradise", zone: "South South", createdYear: 1967, landmark: "Obudu Mountain Resort" },
  { state: "Delta", capital: "Asaba", slogan: "The Big Heart", zone: "South South", createdYear: 1991, landmark: "River Ethiope Source" },
  { state: "Ebonyi", capital: "Abakaliki", slogan: "Salt of the Nation", zone: "South East", createdYear: 1996, landmark: "Uburu Salt Lake" },
  { state: "Edo", capital: "Benin City", slogan: "Heartbeat of the Nation", zone: "South South", createdYear: 1991, landmark: "Benin National Museum & Moats" },
  { state: "Ekiti", capital: "Ado-Ekiti", slogan: "Land of Honour and Integrity", zone: "South West", createdYear: 1996, landmark: "Ikogosi Warm Springs" },
  { state: "Enugu", capital: "Enugu", slogan: "Coal City State", zone: "South East", createdYear: 1991, landmark: "Ngwo Pine Forest & Cave" },
  { state: "Gombe", capital: "Gombe", slogan: "Jewel in the Savannah", zone: "North East", createdYear: 1996, landmark: "Tangale Peak" },
  { state: "Imo", capital: "Owerri", slogan: "Eastern Heartland", zone: "South East", createdYear: 1976, landmark: "Oguta Lake" },
  { state: "Jigawa", capital: "Dutse", slogan: "The New World", zone: "North West", createdYear: 1991, landmark: "Birnin Kudu Rock Paintings" },
  { state: "Kaduna", capital: "Kaduna", slogan: "Centre of Learning", zone: "North West", createdYear: 1967, landmark: "Kajuru Castle & Matsirga Waterfalls" },
  { state: "Kano", capital: "Kano", slogan: "Centre of Commerce", zone: "North West", createdYear: 1967, landmark: "Ancient Kano City Walls & Gidan Makama" },
  { state: "Katsina", capital: "Katsina", slogan: "Home of Hospitality", zone: "North West", createdYear: 1987, landmark: "Gobarau Minaret" },
  { state: "Kebbi", capital: "Birnin Kebbi", slogan: "Land of Equity", zone: "North West", createdYear: 1991, landmark: "Argungu Fishing Festival Grounds" },
  { state: "Kogi", capital: "Lokoja", slogan: "The Confluence State", zone: "North Central", createdYear: 1991, landmark: "Niger-Benue River Confluence" },
  { state: "Kwara", capital: "Ilorin", slogan: "State of Harmony", zone: "North Central", createdYear: 1967, landmark: "Owu Waterfalls" },
  { state: "Lagos", capital: "Ikeja", slogan: "Centre of Excellence", zone: "South West", createdYear: 1967, landmark: "Lekki Conservation Centre & National Theatre" },
  { state: "Nasarawa", capital: "Lafia", slogan: "Home of Solid Minerals", zone: "North Central", createdYear: 1996, landmark: "Farin Ruwa Waterfalls" },
  { state: "Niger", capital: "Minna", slogan: "The Power State", zone: "North Central", createdYear: 1976, landmark: "Gurara Falls & Zuma Rock" },
  { state: "Ogun", capital: "Abeokuta", slogan: "Gateway State", zone: "South West", createdYear: 1976, landmark: "Olumo Rock" },
  { state: "Ondo", capital: "Akure", slogan: "Sunshine State", zone: "South West", createdYear: 1976, landmark: "Idanre Hills" },
  { state: "Osun", capital: "Osogbo", slogan: "Land of Virtue", zone: "South West", createdYear: 1991, landmark: "Osun-Osogbo Sacred Grove" },
  { state: "Oyo", capital: "Ibadan", slogan: "Pace Setter State", zone: "South West", createdYear: 1976, landmark: "Cocoa House & Bower's Tower" },
  { state: "Plateau", capital: "Jos", slogan: "Home of Peace and Tourism", zone: "North Central", createdYear: 1976, landmark: "Shere Hills & Assop Falls" },
  { state: "Rivers", capital: "Port Harcourt", slogan: "Treasure Base of the Nation", zone: "South South", createdYear: 1967, landmark: "Port Harcourt Pleasure Park & Bonny Island" },
  { state: "Sokoto", capital: "Sokoto", slogan: "Seat of the Caliphate", zone: "North West", createdYear: 1976, landmark: "Sultan's Palace & Hubbaren Shehu" },
  { state: "Taraba", capital: "Jalingo", slogan: "Nature's Gift to the Nation", zone: "North East", createdYear: 1991, landmark: "Mambilla Plateau & Chappal Waddi" },
  { state: "Yobe", capital: "Damaturu", slogan: "Pride of the Sahel", zone: "North East", createdYear: 1991, landmark: "Dufuna Canoe Site" },
  { state: "Zamfara", capital: "Gusau", slogan: "Farming is Our Pride", zone: "North West", createdYear: 1996, landmark: "Kwiambana Game Reserve" },
  { state: "Federal Capital Territory", capital: "Abuja", slogan: "Centre of Unity", zone: "North Central", createdYear: 1976, landmark: "Aso Rock" },
];

export const NAIJA_PHRASES: readonly NaijaPhraseFact[] = [
  { expression: "E kaaro", language: "Yoruba", meaning: "Good morning", note: "Respectful Yoruba morning greeting." },
  { expression: "E kaasan", language: "Yoruba", meaning: "Good afternoon", note: "Standard Yoruba afternoon greeting." },
  { expression: "E kaale", language: "Yoruba", meaning: "Good evening", note: "Yoruba evening greeting." },
  { expression: "E ku ise", language: "Yoruba", meaning: "Well done for your work", note: "Honours someone's effort or labour." },
  { expression: "Soro soke", language: "Yoruba", meaning: "Speak up loudly", note: "Widely used phrase meaning raise your voice." },
  { expression: "O daaro", language: "Yoruba", meaning: "Good night", note: "Literally means until morning." },
  { expression: "E se pupo", language: "Yoruba", meaning: "Thank you very much", note: "Polite expression of deep gratitude." },
  { expression: "Bawo ni", language: "Yoruba", meaning: "How are you?", note: "Everyday Yoruba greeting." },
  { expression: "Olorun a bukun e", language: "Yoruba", meaning: "God bless you", note: "Warm blessing in Yoruba." },
  { expression: "Omo luabi", language: "Yoruba", meaning: "Person of noble character", note: "Describes integrity, respect, and dignity." },
  { expression: "Ndewo", language: "Igbo", meaning: "Hello / Welcome", note: "Warm everyday Igbo greeting." },
  { expression: "Ututu oma", language: "Igbo", meaning: "Good morning", note: "Standard Igbo morning greeting." },
  { expression: "Imela / Daalu", language: "Igbo", meaning: "Thank you", note: "Common Igbo expressions of gratitude." },
  { expression: "Kedu", language: "Igbo", meaning: "How are you?", note: "Classic Igbo greeting." },
  { expression: "Nnoo", language: "Igbo", meaning: "Welcome", note: "Hospitality greeting to a visitor." },
  { expression: "Ka chi foo", language: "Igbo", meaning: "Good night", note: "Literally means may the day dawn cleanly." },
  { expression: "Igwebuike", language: "Igbo", meaning: "Strength in unity", note: "Famous Igbo proverb celebrating community solidarity." },
  { expression: "Chukwu gozie gi", language: "Igbo", meaning: "God bless you", note: "Traditional Igbo blessing." },
  { expression: "Onye aghala nwanne ya", language: "Igbo", meaning: "Be your brother's keeper", note: "Literally means let no one leave their sibling behind." },
  { expression: "Sannu", language: "Hausa", meaning: "Hello / Well done", note: "Versatile warm Hausa greeting." },
  { expression: "Ina kwana", language: "Hausa", meaning: "Good morning (How did you sleep?)", note: "Traditional Hausa morning greeting." },
  { expression: "Nagode", language: "Hausa", meaning: "Thank you", note: "Standard Hausa word for gratitude." },
  { expression: "Barka da zuwa", language: "Hausa", meaning: "Welcome", note: "Hausa hospitality greeting to guests." },
  { expression: "Sai an jima", language: "Hausa", meaning: "See you later", note: "Friendly Hausa farewell." },
  { expression: "Lafiya lau", language: "Hausa", meaning: "Very well / In good health", note: "Common reply to 'Yaya aiki' or 'Ina kwana'." },
  { expression: "Barka da dare", language: "Hausa", meaning: "Good evening / Good night", note: "Hausa nighttime greeting." },
  { expression: "Allah ya saka da alheri", language: "Hausa", meaning: "May God reward you with good", note: "Deep Hausa blessing of appreciation." },
  { expression: "No wahala", language: "Nigerian Pidgin", meaning: "No problem at all", note: "Means everything is fine or stress-free." },
  { expression: "How far", language: "Nigerian Pidgin", meaning: "How are you doing? / What's up?", note: "Friendly casual Nigerian greeting." },
  { expression: "I dey kampe", language: "Nigerian Pidgin", meaning: "I am doing great and strong", note: "Expresses confidence and good wellbeing." },
  { expression: "Abeg", language: "Nigerian Pidgin", meaning: "Please / I beg of you", note: "Everyday polite request marker." },
  { expression: "Sabi", language: "Nigerian Pidgin", meaning: "To know or be skilled at", note: "Derived from Portuguese 'saber'." },
  { expression: "Chop knuckle", language: "Nigerian Pidgin", meaning: "Fist bump / Well done", note: "Celebratory expression of respect." },
  { expression: "Sharp sharp", language: "Nigerian Pidgin", meaning: "Quickly / Without delay", note: "Calls for fast, smart action." },
  { expression: "Na wa", language: "Nigerian Pidgin", meaning: "Expression of amazement or surprise", note: "Used for astonishing or dramatic moments." },
  { expression: "Gbe body", language: "Nigerian Pidgin", meaning: "Wake up and get active / Dance", note: "Encourages high energy." },
];

export const NAIJA_CURATED_FACTS: readonly CuratedFact[] = [
  { subcategory: "cuisine_festivals", difficulty: "easy", prompt: "Which spiced grilled beef skewer coated in yaji peanut spice is iconic across Nigeria?", answer: "Suya", distractors: ["Kilishi", "Nkwobi", "Asun"], explanation: "Suya is skewered beef dusted in roasted groundnut spice (yaji) and flame-grilled." },
  { subcategory: "cuisine_festivals", difficulty: "easy", prompt: "Which popular Nigerian soup is thickened with ground melon seeds and leafy greens?", answer: "Egusi soup", distractors: ["Ewedu soup", "Banga soup", "Miyan Kuka"], explanation: "Egusi soup uses protein-rich ground melon seeds cooked with palm oil and greens." },
  { subcategory: "cuisine_festivals", difficulty: "easy", prompt: "What uniform ceremonial fabric is worn by families and friends at Nigerian owambe celebrations?", answer: "Aso-Ebi", distractors: ["Kimono", "Tuxedo", "Poncho"], explanation: "Aso-Ebi ('family cloth' in Yoruba) symbolizes solidarity at Nigerian celebrations." },
  { subcategory: "cuisine_festivals", difficulty: "medium", prompt: "Which legume forms the base of both fried Akara balls and steamed Moi Moi?", answer: "Black-eyed peas / Honey beans", distractors: ["Chickpeas", "Lentils", "Kidney beans"], explanation: "Peeled Oloyin honey beans or black-eyed peas are blended with peppers and onions for Akara and Moi Moi." },
  { subcategory: "cuisine_festivals", difficulty: "medium", prompt: "Which traditional northern Nigerian sun-dried spiced beef delicacy is paper-thin and chewy?", answer: "Kilishi", distractors: ["Peppersoup", "Asun", "Isi Ewu"], explanation: "Kilishi is thinly sliced beef marinated in groundnut spice paste and sun-dried." },
  { subcategory: "cuisine_festivals", difficulty: "medium", prompt: "In which Nigerian state is the annual Argungu International Fishing Festival celebrated?", answer: "Kebbi State", distractors: ["Osun State", "Enugu State", "Rivers State"], explanation: "Argungu in Kebbi State hosts the historic Sokoto-Rima River fishing festival." },
  { subcategory: "cuisine_festivals", difficulty: "hard", prompt: "Which ancient archaeological canoe discovered in Yobe State is over 8,000 years old, the oldest boat found in Africa?", answer: "Dufuna Canoe", distractors: ["Nok Vessel", "Igbo-Ukwu Barge", "Benin Pirogue"], explanation: "Excavated in 1987 in Dufuna, Yobe State, the dugout canoe dates to around 6500 BCE." },
  { subcategory: "cuisine_festivals", difficulty: "hard", prompt: "Which hourglass-shaped Yoruba talking drum alters tension on leather cords to imitate tonal speech?", answer: "Dundun (Gangan)", distractors: ["Ogene", "Ekwe", "Udu"], explanation: "Squeezing the tension strings of the Dundun/Gangan raises or lowers pitch to mimic spoken Yoruba." },
  { subcategory: "cuisine_festivals", difficulty: "easy", prompt: "Which chilled ruby-red Nigerian drink is brewed from dried hibiscus petals with ginger and pineapple?", answer: "Zobo", distractors: ["Kunu Zaki", "Fura da Nono", "Palm Wine"], explanation: "Zobo is Nigeria's signature spiced hibiscus infusion." },
  { subcategory: "cuisine_festivals", difficulty: "medium", prompt: "Which Igbo harvest festival gives thanks for the staple tuber crop each year?", answer: "Iri Ji Ohuru (New Yam Festival)", distractors: ["Eyo Festival", "Durbar Festival", "Osun-Osogbo"], explanation: "The New Yam Festival (Iri Ji) marks abundance and the start of the new farming cycle." },
  { subcategory: "landmarks_heritage", difficulty: "easy", prompt: "Who designed Nigeria's green-white-green national flag in 1959?", answer: "Michael Taiwo Akinkunmi", distractors: ["Nnamdi Azikiwe", "Herbert Macaulay", "Obafemi Awolowo"], explanation: "Michael Taiwo Akinkunmi designed the flag while studying engineering in London." },
  { subcategory: "landmarks_heritage", difficulty: "medium", prompt: "Which famous Lagos masquerade festival features participants dressed in flowing white robes and wide hats?", answer: "Eyo Festival (Adamu Orisha)", distractors: ["Ekpo Festival", "Argungu Festival", "Ofala Festival"], explanation: "The Eyo masquerades parade through Lagos Island in white robes carrying opambata staffs." },
  { subcategory: "landmarks_heritage", difficulty: "medium", prompt: "Which prominent Nigerian city hosted the landmark FESTAC '77 pan-African cultural festival?", answer: "Lagos", distractors: ["Abuja", "Calabar", "Ibadan"], explanation: "The National Theatre in Iganmu, Lagos was built for the Second World Black and African Festival of Arts and Culture (1977)." },
  { subcategory: "landmarks_heritage", difficulty: "hard", prompt: "Which UNESCO World Heritage site in Adamawa State features ancient dry-stone terraces and a Hidi's palace?", answer: "Sukur Cultural Landscape", distractors: ["Osun Sacred Grove", "Idanre Hilltop", "Arochukwu Long Juju"], explanation: "Sukur in Adamawa became Nigeria's first UNESCO World Heritage site in 1999." },
  { subcategory: "landmarks_heritage", difficulty: "medium", prompt: "Which Nigerian northern royal equestrian celebration marks Eid festivities in Kano, Katsina, and Zaria?", answer: "Durbar Festival", distractors: ["Ofala Festival", "Eyo Festival", "Calabar Carnival"], explanation: "The Durbar showcases richly adorned horsemen paying homage to the Emir." },
  { subcategory: "cuisine_festivals", difficulty: "medium", prompt: "Which rich palm-fruit soup is a signature delicacy of the Urhobo, Isoko, and Itsekiri peoples of Delta State?", answer: "Banga soup", distractors: ["Ewedu soup", "Miyan Taushe", "Ofe Onugbu"], explanation: "Banga soup is simmered from fresh palm-nut extract, aromatic spices (beletete/ataiko), and fresh fish or meat." },
  { subcategory: "cuisine_festivals", difficulty: "easy", prompt: "Which smoky party rice cooked in blended tomatoes, scotch bonnet, and red bell peppers is West Africa's favourite celebration dish?", answer: "Party Jollof Rice", distractors: ["Tuwo Shinkafa", "Abacha", "Ofada Stew"], explanation: "Nigerian Party Jollof is prized for its signature smoky aroma and deep tomato-pepper base." },
  { subcategory: "cuisine_festivals", difficulty: "hard", prompt: "Which eastern Nigerian delicacy is made from shredded dried cassava mixed with palm oil, ugba, and potash?", answer: "Abacha (African Salad)", distractors: ["Nkwobi", "Afang", "Edikang Ikong"], explanation: "Abacha is a beloved Enugu/Igbo cassava salad dressed with ugba (oil bean) and utazi leaves." },
  { subcategory: "cuisine_festivals", difficulty: "medium", prompt: "Which traditional Yoruba woven strip cloth is treasured for weddings and royal occasions?", answer: "Aso-Oke", distractors: ["Akwete", "Adire", "Kente"], explanation: "Aso-Oke (meaning 'top cloth') is hand-loomed in towns like Iseyin and Owo." },
  { subcategory: "cuisine_festivals", difficulty: "medium", prompt: "Which indigo-dyed resist-pattern textile is famously produced by Yoruba women artisans in Abeokuta?", answer: "Adire", distractors: ["Isiagu", "Babanriga", "George wrapper"], explanation: "Adire ('tie and dye') from Abeokuta inspired TRC's Lagos Editorial indigo palette." },
];

export const CLAN_CURATED_FACTS: readonly CuratedFact[] = [
  { subcategory: "clan_hq", difficulty: "easy", prompt: "What are Mumcy Imisi's daily signature TikTok LIVE show times?", answer: "2PM & 8PM", distractors: ["9AM & 1PM", "6AM & 12PM", "4PM & 11PM"], explanation: "Mumcy Imisi hosts daily TikTok LIVE sessions at 2PM and 8PM (WAT)." },
  { subcategory: "clan_hq", difficulty: "easy", prompt: "What does the acronym TRC stand for?", answer: "The Remnant Clan", distractors: ["The Royal Circle", "TikTok Reach Club", "The Rising Crew"], explanation: "TRC stands for The Remnant Clan, Mumcy Imisi's official digital headquarters." },
  { subcategory: "box_games", difficulty: "easy", prompt: "What are generous community supporters who bless contestants across Mumcy Imisi's Box Games called?", answer: "Destiny Helpers", distractors: ["Gatekeepers", "Referees", "Scorekeepers"], explanation: "Destiny Helpers step into Box Games to bless contestants across the boxes." },
  { subcategory: "clan_hq", difficulty: "easy", prompt: "What two credentials are all a new member needs to register on TRC?", answer: "Username and password only", distractors: ["National ID and phone number", "Email, phone, and bank card", "Passport photo and BVN"], explanation: "TRC enforces privacy-minimal onboarding: username and password only." },
  { subcategory: "clan_hq", difficulty: "medium", prompt: "What security feature allows anyone to confirm a TRC Member ID card is authentic?", answer: "Unique anti-copy Clan Passport serial verification", distractors: ["Public phone lookup", "Public email verification", "Bank statement upload"], explanation: "Every TRC Clan Passport carries a unique serial verifiable on /verify/[serial]." },
  { subcategory: "box_games", difficulty: "medium", prompt: "What duration range is required for a Box Games audition video clip on TRC?", answer: "30 to 60 seconds", distractors: ["5 to 10 seconds", "3 to 5 minutes", "10 to 15 minutes"], explanation: "TRC Box Games audition rules validate video clips between 30 and 60 seconds." },
  { subcategory: "chase_strategy", difficulty: "easy", prompt: "In TRC's CHASE game, how many points does a normal correct answer award?", answer: "+2 points", distractors: ["+1 point", "+5 points", "+10 points"], explanation: "Rule A awards +2 points to either the hot-seat player or a chaser who picks the official correct answer." },
  { subcategory: "chase_strategy", difficulty: "medium", prompt: "In CHASE, what happens when the hot-seat player answers WRONG and a chaser matches that exact wrong choice?", answer: "+6 points to the catching chaser and -2 once to the hot seat", distractors: ["+2 to both players", "+4 to the hot seat and -4 to the chaser", "The match immediately ends"], explanation: "Rule B awards 3x normal points (+6) to every catching chaser and deducts -2 once from the hot seat." },
  { subcategory: "chase_strategy", difficulty: "hard", prompt: "In CHASE, how does the hot-seat player earn the +1 Misdirection Bonus?", answer: "Hot seat answers wrong and 2+ chasers independently pick the same OTHER wrong option", distractors: ["Hot seat answers in under 2 seconds", "All chasers pick the right answer", "Hot seat skips the question"], explanation: "Rule C rewards clever misdirection when 2 or more chasers cluster on an alternative wrong answer." },
  { subcategory: "chase_strategy", difficulty: "medium", prompt: "How many hot-seat questions does each active player answer per standard CHASE stage?", answer: "7 questions", distractors: ["3 questions", "5 questions", "12 questions"], explanation: "Each participant receives 7 hot-seat questions per stage before elimination or final settlement." },
  { subcategory: "clan_hq", difficulty: "medium", prompt: "What formula computes a TRC member's progressive DM Access Score?", answer: "PLAYER_LEVEL + (5 x GIFTER_TIER)", distractors: ["FOLLOWERS + LIKES", "WALLET_COINS / 100", "DAILY_STREAK x 10"], explanation: "Member-to-member DM access unlocks progressively via PLAYER_LEVEL + 5 x GIFTER_TIER (Stages 0–4)." },
  { subcategory: "clan_hq", difficulty: "medium", prompt: "Can buying coins, gifts, or stickers ever increase a player's competitive Player Level (0–70) or game leaderboard rank?", answer: "No — progression is strictly skill-separated from spending", distractors: ["Yes, every 100 coins adds 1 level", "Yes, stickers double Elo rating", "Only on weekends"], explanation: "TRC strictly separates skill progression (Glicko-2 / Player Level 0–70) from Gifter Tier spending." },
  { subcategory: "clan_hq", difficulty: "easy", prompt: "Which TRC Coin wallet bucket is eligible to sell to verified traders on the P2P marketplace?", answer: "Withdrawable Prize TRC", distractors: ["Promotional TRC", "Ordinary TRC", "Loyalty Points"], explanation: "Only Withdrawable Prize TRC (won in raffles/arena prizes) can be sold for cash on P2P." },
  { subcategory: "clan_hq", difficulty: "medium", prompt: "What happens if a member converts Withdrawable Prize TRC into Ordinary TRC?", answer: "It is a permanent one-way conversion for gifts/raffles and cannot be reversed", distractors: ["It doubles in value automatically", "It can be reversed within 24 hours", "It converts directly into bank cash"], explanation: "Prize-to-Ordinary conversion is strictly one-way so members should sell Prize TRC directly if they want cash." },
  { subcategory: "clan_hq", difficulty: "easy", prompt: "How does TRC select raffle winners so anyone can independently audit fairness?", answer: "Cryptographic commit-reveal seed verification", distractors: ["Random manual comment picking", "First person to click wins", "Highest follower count wins"], explanation: "TRC raffles publish a hashed commitment before draws close and reveal the seed afterward for public audit." },
  { subcategory: "creator_growth", difficulty: "easy", prompt: "What is the primary goal of a TikTok LIVE hook in the first 3–5 seconds?", answer: "Stop scrolling viewers and state clearly what is happening right now", distractors: ["Stay silent until 100 people join", "Read terms of service aloud", "Turn off the camera"], explanation: "Viewers decide within seconds whether to stay in a LIVE room; a clear verbal + visual hook boosts retention." },
  { subcategory: "creator_growth", difficulty: "medium", prompt: "In TRC's Tri-World Hybrid interface, which visual world powers Live, Chase, Arena, Battles, and Quizzes?", answer: "Stage (Signal Studio — dark broadcast surface)", distractors: ["Clan (Warm Chalk)", "Vault (Frosted Mist)", "Ops (Staff Console)"], explanation: "Live & competitive routes automatically shift into the high-contrast Stage Signal Studio world." },
  { subcategory: "creator_growth", difficulty: "medium", prompt: "What is the recommended way for TRC members to join Mumcy Imisi's livestream?", answer: "Use TRC's TikTok LIVE deep-link while using TRC companion tools alongside", distractors: ["Download a pirated stream mirror", "Wait for an SMS video stream", "Stream inside TRC without TikTok"], explanation: "TRC acts as a companion OS that amplifies TikTok LIVE via deep-links rather than replacing TikTok." },
  { subcategory: "clan_hq", difficulty: "hard", prompt: "What rating algorithm powers TRC's cross-game competitive matchmaking and leaderboards?", answer: "Glicko-2", distractors: ["PageRank", "K-Means", "Bubble Sort"], explanation: "TRC computes skill rating, rating deviation, and volatility using Glicko-2." },
  { subcategory: "clan_hq", difficulty: "easy", prompt: "What free daily reward can eligible members claim in the TRC Vault?", answer: "Daily Free Promotional TRC Coins", distractors: ["Free bank wire transfers", "Automatic admin role", "Unlimited raffle jackpots"], explanation: "Members can claim daily promotional TRC Coins on /wallet/claim to join eligible activities." },
];
