import type { QuizPackId, QuizPackMetadata } from "@/lib/quiz-packs/types";

/**
 * Addressable deterministic question indices across 18 TRC Quiz Packs.
 * Counts include generated variants and shared curated facts; they are not a claim
 * that every address is a separately authored or independently verified fact record.
 * Client-safe metadata ONLY — zero answer keys or solver tables are imported here.
 */
export const QUIZ_PACK_COUNTS: Record<QuizPackId, number> = {
  bible_quiz: 24_000,
  naija_culture: 26_000,
  clan_trivia: 4_500,
  general_knowledge: 28_071,
  mathematics: 90_000,
  science_physics: 36_000,
  science_chemistry: 40_000,
  science_biology: 24_050,
  astronomy_space: 18_000,
  world_geography: 52_021,
  world_history: 32_000,
  computing_tech: 44_000,
  english_literature: 32_000,
  business_finance: 28_000,
  sports_athletics: 20_000,
  music_film_arts: 18_000,
  law_civics: 15_000,
  logic_puzzles: 28_000,
};

export const QUIZ_PACK_CATALOG: readonly QuizPackMetadata[] = [
  {
    id: "bible_quiz",
    title: "Bible & Scripture Pack",
    shortTitle: "Bible Quiz",
    badge: "Scripture & Stories",
    description:
      "All 66 Bible books, testaments, divisions, chapter counts, prophets, apostles, parables, miracles, kings, and scriptural chronology.",
    fieldGroup: "Faith & Community",
    subcategories: [
      "old_testament",
      "new_testament",
      "book_order",
      "parables_miracles",
      "prophets_kings",
      "verses_teachings",
    ],
    highlights: ["Recall Bible books, chapters, prophets, kings and key people.","Explore parables, miracles, teachings and major events.","Test biblical chronology across the Old and New Testaments."],
    questionCount: QUIZ_PACK_COUNTS.bible_quiz,
  },
  {
    id: "naija_culture",
    title: "Naija Culture, States & Heritage",
    shortTitle: "Naija Culture",
    badge: "36 States & Heritage",
    description:
      "All 36 Nigerian states plus FCT, capitals, official slogans, geopolitical zones, Yoruba/Igbo/Hausa/Pidgin phrases, cuisine, festivals, and landmarks.",
    fieldGroup: "Nigeria & Culture",
    subcategories: [
      "states_capitals",
      "slogans_zones",
      "languages_proverbs",
      "cuisine_festivals",
      "landmarks_heritage",
    ],
    highlights: ["Match Nigeria's 36 states and FCT with their capitals and zones.","Interpret Yoruba, Igbo, Hausa and Pidgin phrases and proverbs.","Explore Nigerian food, festivals, landmarks and heritage."],
    questionCount: QUIZ_PACK_COUNTS.naija_culture,
  },
  {
    id: "clan_trivia",
    title: "TRC & Creator Show Trivia",
    shortTitle: "TRC & Clan",
    badge: "Clan HQ & CHASE",
    description:
      "Mumcy Imisi's daily LIVE shows, Box Games, Destiny Helpers, CHASE scoring strategy, TRC Coin buckets, and TikTok creator best practices.",
    fieldGroup: "Faith & Community",
    subcategories: [
      "clan_hq",
      "box_games",
      "chase_strategy",
      "creator_growth",
    ],
    highlights: ["Test knowledge of Mumcy Imisi's LIVE shows and TRC community moments.","Practise Box Games and CHASE scoring strategy.","Explore creator growth and TikTok show best practices."],
    questionCount: QUIZ_PACK_COUNTS.clan_trivia,
  },
  {
    id: "general_knowledge",
    title: "General Knowledge & World Trivia",
    shortTitle: "General Knowledge",
    badge: "Everyday Trivia",
    description:
      "World inventions, landmarks, countries, continents, animal life, young animal names, collective nouns, ecosystems, currencies, everyday science and global culture.",
    fieldGroup: "Humanities & World",
    subcategories: [
      "inventions",
      "landmarks",
      "world_records",
      "everyday_facts",
      "symbols_awards",
      "animal_life",
      "continents_geography",
    ],
    highlights: ["Explore countries, continents, landmarks and physical geography.","Learn about animal young, animal groups, habitats and wildlife.","Connect everyday science, inventions and global culture."],
    questionCount: QUIZ_PACK_COUNTS.general_knowledge,
  },
  {
    id: "mathematics",
    title: "Mathematics & Quantitative Mastery",
    shortTitle: "Mathematics",
    badge: "Algebra, Geo & Quant",
    description:
      "Mental arithmetic, percentages, ratios, linear & quadratic equations, sequences, number theory, primes, geometry, coordinates, and probability.",
    fieldGroup: "STEM & Computing",
    subcategories: [
      "arithmetic_percentages",
      "algebra_equations",
      "sequences_series",
      "geometry_trigonometry",
      "number_theory",
      "probability_stats",
    ],
    highlights: ["Solve mental arithmetic, percentages, ratios and equations.","Work through sequences, primes, geometry and number theory.","Apply probability and statistics to practical problems."],
    questionCount: QUIZ_PACK_COUNTS.mathematics,
  },
  {
    id: "science_physics",
    title: "Physics & Engineering",
    shortTitle: "Physics",
    badge: "Mechanics & Energy",
    description:
      "Kinematics, forces, work, energy, power, Ohm's law, circuits, waves, optics, thermodynamics, temperature scales, and SI units.",
    fieldGroup: "STEM & Computing",
    subcategories: [
      "kinematics_forces",
      "energy_power",
      "electricity_circuits",
      "waves_optics",
      "thermodynamics_units",
    ],
    highlights: ["Test motion, forces, work, energy and power.","Explore circuits, Ohm's law, waves and optics.","Practise thermodynamics, temperature scales and SI units."],
    questionCount: QUIZ_PACK_COUNTS.science_physics,
  },
  {
    id: "science_chemistry",
    title: "Chemistry & Periodic Table",
    shortTitle: "Chemistry",
    badge: "118 Elements & Lab",
    description:
      "All 118 chemical elements, symbols, atomic numbers, groups, periods, blocks, chemical compounds, molar masses, acids, bases, and pH.",
    fieldGroup: "STEM & Computing",
    subcategories: [
      "periodic_table",
      "symbols_numbers",
      "compounds_formulas",
      "molar_mass",
      "acids_bases_ph",
    ],
    highlights: ["Identify elements, symbols, atomic numbers and periodic groups.","Work with compounds, formulas and molar-mass calculations.","Test acids, bases and pH concepts."],
    questionCount: QUIZ_PACK_COUNTS.science_chemistry,
  },
  {
    id: "science_biology",
    title: "Biology, Medicine & Health",
    shortTitle: "Biology & Health",
    badge: "Anatomy & Genetics",
    description:
      "Human anatomy, hormones, nutrition, genetics and public health, alongside animal classification, animal young, collective nouns, habitats and ecology.",
    fieldGroup: "STEM & Computing",
    subcategories: [
      "human_anatomy",
      "hormones_vitamins",
      "blood_genetics",
      "taxonomy_ecology",
      "medicine_health",
      "animal_life",
    ],
    highlights: ["Explore human anatomy, nutrition, hormones and genetics.","Learn animal groups, young-animal names, classification and habitats.","Connect biology topics to ecology and public health."],
    questionCount: QUIZ_PACK_COUNTS.science_biology,
  },
  {
    id: "astronomy_space",
    title: "Astronomy & Space Exploration",
    shortTitle: "Space & Cosmos",
    badge: "Planets & Missions",
    description:
      "Solar system planets, major moons, brightest stars, constellations, space missions, orbital mechanics, gravity, and astrophysics.",
    fieldGroup: "STEM & Computing",
    subcategories: [
      "solar_system",
      "stars_constellations",
      "space_missions",
      "astrophysics",
    ],
    highlights: ["Identify planets, moons, stars and constellations.","Explore space missions and orbital mechanics.","Test gravity and wider astrophysics concepts."],
    questionCount: QUIZ_PACK_COUNTS.astronomy_space,
  },
  {
    id: "world_geography",
    title: "World Geography & Nations",
    shortTitle: "World Geography",
    badge: "195 Countries & Maps",
    description:
      "All 195 sovereign countries, capitals, continents, subregions, currencies, languages, ISO codes, world rivers, mountains, oceans, and straits.",
    fieldGroup: "Humanities & World",
    subcategories: [
      "capitals_countries",
      "continents_regions",
      "currencies_languages",
      "rivers_mountains",
      "oceans_landmarks",
    ],
    highlights: ["Match countries with capitals, continents and regions.","Test currencies, languages and country codes.","Explore rivers, mountains, oceans and major landmarks."],
    questionCount: QUIZ_PACK_COUNTS.world_geography,
  },
  {
    id: "world_history",
    title: "World & African History",
    shortTitle: "History",
    badge: "Empires & Chronology",
    description:
      "Ancient civilizations, great African kingdoms, Nigerian independence, modern revolutions, treaties, global leaders, and historical timelines.",
    fieldGroup: "Humanities & World",
    subcategories: [
      "african_history",
      "ancient_empires",
      "modern_world",
      "chronology_centuries",
      "leaders_treaties",
    ],
    highlights: ["Explore ancient civilisations and major African kingdoms.","Test Nigerian independence and modern world events.","Place leaders, treaties and revolutions on a timeline."],
    questionCount: QUIZ_PACK_COUNTS.world_history,
  },
  {
    id: "computing_tech",
    title: "Computing, Coding & Cybersecurity",
    shortTitle: "Tech & Coding",
    badge: "CS, Web & Security",
    description:
      "Binary/hex conversions, bitwise operations, IPv4 CIDR subnetting, TCP/UDP ports, HTTP codes, Big-O complexity, SQL, Git, Linux, and cybersecurity.",
    fieldGroup: "STEM & Computing",
    subcategories: [
      "binary_hex_bitwise",
      "networking_ports_http",
      "algorithms_data_structures",
      "databases_web_git",
      "cybersecurity_ai",
    ],
    highlights: ["Convert binary and hexadecimal values and solve bitwise problems.","Test networking, ports, HTTP and algorithm complexity.","Practise SQL, Git, Linux, web concepts and cybersecurity."],
    questionCount: QUIZ_PACK_COUNTS.computing_tech,
  },
  {
    id: "english_literature",
    title: "English Vocabulary, Idioms & Literature",
    shortTitle: "English & Lit",
    badge: "Words & Classics",
    description:
      "Academic vocabulary definitions, synonyms, antonyms, idioms, literary devices, and landmark African, Nigerian, and World literature.",
    fieldGroup: "Humanities & World",
    subcategories: [
      "vocabulary_definitions",
      "synonyms_antonyms",
      "idioms_devices",
      "african_world_literature",
    ],
    highlights: ["Build vocabulary with definitions, synonyms and antonyms.","Recognise idioms, literary devices and language patterns.","Explore African, Nigerian and world literature."],
    questionCount: QUIZ_PACK_COUNTS.english_literature,
  },
  {
    id: "business_finance",
    title: "Economics, Business & Finance",
    shortTitle: "Business & Finance",
    badge: "Markets & Accounting",
    description:
      "Profit margins, ROI, break-even analysis, simple and compound interest, financial ratios, macroeconomics, and CBN/NGX/CAC institutions.",
    fieldGroup: "Business, Law & Sports",
    subcategories: [
      "profit_margins_roi",
      "interest_banking",
      "accounting_ratios",
      "nigerian_global_markets",
    ],
    highlights: ["Calculate profit margins, ROI and break-even points.","Work through interest, accounting ratios and finance problems.","Test knowledge of Nigerian and global market institutions."],
    questionCount: QUIZ_PACK_COUNTS.business_finance,
  },
  {
    id: "sports_athletics",
    title: "World Sports & Football",
    shortTitle: "Sports & Football",
    badge: "AFCON, World Cup & More",
    description:
      "FIFA World Cup, AFCON, Champions League, Premier League, Olympics, athletics, basketball, tennis, boxing, and Nigerian sporting legends.",
    fieldGroup: "Business, Law & Sports",
    subcategories: [
      "football_afcon_worldcup",
      "olympics_athletics",
      "basketball_tennis_boxing",
      "nigerian_legends",
    ],
    highlights: ["Test FIFA World Cup, AFCON and Champions League knowledge.","Explore Olympics, athletics, basketball, tennis and boxing.","Recognise Nigerian and international sporting legends."],
    questionCount: QUIZ_PACK_COUNTS.sports_athletics,
  },
  {
    id: "music_film_arts",
    title: "Music, Nollywood, Film & Arts",
    shortTitle: "Music, Film & Arts",
    badge: "Afrobeats & Cinema",
    description:
      "Afrobeats, Highlife, Juju, world music genres, Nollywood classics, international cinema, fine arts, architecture, and cultural awards.",
    fieldGroup: "Nigeria & Culture",
    subcategories: [
      "afrobeats_music",
      "nollywood_cinema",
      "fine_arts_architecture",
      "awards_instruments",
    ],
    highlights: ["Explore Afrobeats, Highlife, Juju and world music.","Test Nollywood, international cinema and film history.","Recognise fine art, architecture, instruments and cultural awards."],
    questionCount: QUIZ_PACK_COUNTS.music_film_arts,
  },
  {
    id: "law_civics",
    title: "Law, Governance & Civics",
    shortTitle: "Law & Civics",
    badge: "Constitution & Global",
    description:
      "Nigerian constitutional governance, separation of powers, legal maxims, human rights, and international bodies (UN, AU, ECOWAS, WHO, IMF).",
    fieldGroup: "Business, Law & Sports",
    subcategories: [
      "constitutional_civics",
      "nigerian_institutions",
      "international_bodies",
      "legal_terminology",
    ],
    highlights: ["Understand Nigerian constitutional government and separation of powers.","Learn legal terms, maxims and human-rights concepts.","Test knowledge of the UN, AU, ECOWAS and other global bodies."],
    questionCount: QUIZ_PACK_COUNTS.law_civics,
  },
  {
    id: "logic_puzzles",
    title: "Logic, Puzzles & Critical Thinking",
    shortTitle: "Logic & Puzzles",
    badge: "Sequences & Brainteasers",
    description:
      "Pattern sequences, clock hand angles, West Africa Time arithmetic, calendar puzzles, unit conversions, work-rate reasoning, and classic riddles.",
    fieldGroup: "STEM & Computing",
    subcategories: [
      "number_sequences",
      "clock_calendar_time",
      "work_rate_distance",
      "unit_conversions",
      "riddles_deduction",
    ],
    highlights: ["Solve number patterns, sequences and deduction puzzles.","Work through clock, calendar and West Africa Time questions.","Apply unit conversions, work-rate and distance reasoning."],
    questionCount: QUIZ_PACK_COUNTS.logic_puzzles,
  },
] as const;

export const QUIZ_PACK_BY_ID: Record<QuizPackId, QuizPackMetadata> = Object.fromEntries(
  QUIZ_PACK_CATALOG.map((pack) => [pack.id, pack]),
) as Record<QuizPackId, QuizPackMetadata>;

export const ALL_QUIZ_PACK_IDS: readonly QuizPackId[] = QUIZ_PACK_CATALOG.map((p) => p.id);

export const TOTAL_QUIZ_PACK_QUESTIONS: number = QUIZ_PACK_CATALOG.reduce(
  (sum, pack) => sum + pack.questionCount,
  0,
);

export function isValidQuizPackId(value: unknown): value is QuizPackId {
  return typeof value === "string" && Object.prototype.hasOwnProperty.call(QUIZ_PACK_BY_ID, value);
}
