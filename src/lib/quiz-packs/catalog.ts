import type { QuizPackId, QuizPackMetadata } from "@/lib/quiz-packs/types";

/**
 * Addressable deterministic question indices across 18 TRC Quiz Packs.
 * Counts include generated variants and shared curated facts; they are not a claim
 * that every address is a separately authored or independently verified fact record.
 * Client-safe metadata ONLY — zero answer keys or solver tables are imported here.
 */
export const QUIZ_PACK_COUNTS: Record<QuizPackId, number> = {
  bible_quiz: 24_010,
  naija_culture: 26_038,
  clan_trivia: 4_500,
  general_knowledge: 28_247,
  mathematics: 90_012,
  science_physics: 36_029,
  science_chemistry: 40_012,
  science_biology: 24_063,
  astronomy_space: 18_012,
  world_geography: 52_035,
  world_history: 32_015,
  computing_tech: 44_013,
  english_literature: 32_010,
  business_finance: 28_010,
  sports_athletics: 20_041,
  music_film_arts: 18_064,
  law_civics: 15_010,
  logic_puzzles: 28_010,
};

export const QUIZ_PACK_CATALOG: readonly QuizPackMetadata[] = [
  {
    id: "bible_quiz",
    title: "Bible & Scripture Pack",
    shortTitle: "Bible Quiz",
    badge: "Scripture & Stories",
    description:
      "All 66 Bible books, testaments, the Pentateuch, Gospels, Acts, psalms, parables, epistles, covenants and scriptural literacy.",
    fieldGroup: "Faith & Community",
    subcategories: [
      "old_testament",
      "new_testament",
      "book_order",
      "parables_miracles",
      "prophets_kings",
      "verses_teachings",
      "scripture_literacy",
    ],
    highlights: ["Recall Bible books and the first five books of the Pentateuch.","Learn how the Gospels, Acts, psalms and epistles fit together.","Explore parables, teachings and scriptural themes."],
    questionCount: QUIZ_PACK_COUNTS.bible_quiz,
  },
  {
    id: "naija_culture",
    title: "Naija Culture, States & Heritage",
    shortTitle: "Naija Culture",
    badge: "36 States & Heritage",
    description:
      "All 36 Nigerian states plus FCT, capitals, Yoruba heritage, Lagos history, Eyo traditions, landmarks, transport, cuisine and festivals.",
    fieldGroup: "Nigeria & Culture",
    subcategories: [
      "states_capitals",
      "slogans_zones",
      "languages_proverbs",
      "cuisine_festivals",
      "landmarks_heritage",
      "nigeria_geography",
      "lagos-history-culture",
    ],
    highlights: ["Learn Lagos geography, waterways, boundaries and wetlands.","Understand Eyo symbols and traditions, plus Lagos transport systems.","Explore Nigerian languages, proverbs, food, festivals and living culture."],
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
      "World inventions, countries, continents, animals, plants, weather, Earth science, African history, Nigerian geography, internet foundations, sport, ecosystems and global culture.",
    fieldGroup: "Humanities & World",
    subcategories: [
      "inventions",
      "landmarks",
      "world_records",
      "everyday_facts",
      "symbols_awards",
      "animal_life",
      "continents_geography",
      "plants_ecology",
      "weather_water_cycle",
      "earth_science",
      "world_history",
      "nigeria",
      "digital_literacy",
      "sports",
    ],
    highlights: ["Explore countries, continents, animals and plants.","Understand weather, water cycles, Earth science and African history.","Build everyday digital, Nigerian geography and sports knowledge."],
    questionCount: QUIZ_PACK_COUNTS.general_knowledge,
  },
  {
    id: "mathematics",
    title: "Mathematics & Quantitative Mastery",
    shortTitle: "Mathematics",
    badge: "Algebra, Geo & Quant",
    description:
      "Mental arithmetic, percentages, ratios, averages, primes, geometry, probability and quantitative reasoning for everyday decisions.",
    fieldGroup: "STEM & Computing",
    subcategories: [
      "arithmetic_percentages",
      "algebra_equations",
      "sequences_series",
      "geometry_trigonometry",
      "number_theory",
      "probability_stats",
      "math_foundations",
    ],
    highlights: ["Build fluency with numbers, percentages and ratios.","Understand averages, primes, geometry and probability.","Apply quantitative reasoning to everyday problems."],
    questionCount: QUIZ_PACK_COUNTS.mathematics,
  },
  {
    id: "science_physics",
    title: "Physics & Engineering",
    shortTitle: "Physics",
    badge: "Mechanics & Energy",
    description:
      "Kinematics, forces, energy, circuits, waves, optics, thermodynamics, the water cycle, weather, Earth structure and geology.",
    fieldGroup: "STEM & Computing",
    subcategories: [
      "kinematics_forces",
      "energy_power",
      "electricity_circuits",
      "waves_optics",
      "thermodynamics_units",
      "water_weather_climate",
      "earth_science",
    ],
    highlights: ["Test motion, forces, work, energy and power.","Explore circuits, waves, water cycles and weather.","Understand Earth layers, rocks, faults and volcanic processes."],
    questionCount: QUIZ_PACK_COUNTS.science_physics,
  },
  {
    id: "science_chemistry",
    title: "Chemistry & Periodic Table",
    shortTitle: "Chemistry",
    badge: "118 Elements & Lab",
    description:
      "All 118 elements, atomic numbers, isotopes, ionic and covalent bonds, acids, bases, catalysts and energy changes.",
    fieldGroup: "STEM & Computing",
    subcategories: [
      "periodic_table",
      "symbols_numbers",
      "compounds_formulas",
      "molar_mass",
      "acids_bases_ph",
      "chemistry_foundations",
    ],
    highlights: ["Understand elements, atomic numbers and isotopes.","Learn how ionic and covalent bonds form.","Explore acids, catalysts and energy changes in reactions."],
    questionCount: QUIZ_PACK_COUNTS.science_chemistry,
  },
  {
    id: "science_biology",
    title: "Biology, Medicine & Health",
    shortTitle: "Biology & Health",
    badge: "Anatomy & Genetics",
    description:
      "Human anatomy, nutrition, genetics, animal classification, animal young, plant biology, pollination, photosynthesis and ecology.",
    fieldGroup: "STEM & Computing",
    subcategories: [
      "human_anatomy",
      "hormones_vitamins",
      "blood_genetics",
      "taxonomy_ecology",
      "medicine_health",
      "animal_life",
      "plant_biology",
    ],
    highlights: ["Explore anatomy, nutrition, hormones and genetics.","Learn animal classification, plant parts, photosynthesis and pollination.","Connect biology topics to habitats, growth and ecology."],
    questionCount: QUIZ_PACK_COUNTS.science_biology,
  },
  {
    id: "astronomy_space",
    title: "Astronomy & Space Exploration",
    shortTitle: "Space & Cosmos",
    badge: "Planets & Missions",
    description:
      "The Sun, planets, moons, eclipses, orbits, gravity, planetary conditions and astronomy foundations.",
    fieldGroup: "STEM & Computing",
    subcategories: [
      "solar_system",
      "stars_constellations",
      "space_missions",
      "astrophysics",
      "astronomy_solar_system",
    ],
    highlights: ["Understand the Sun, planets and the Moon.","Learn about eclipses, rotation, orbits and gravity.","Explore planetary conditions and our solar system."],
    questionCount: QUIZ_PACK_COUNTS.astronomy_space,
  },
  {
    id: "world_geography",
    title: "World Geography & Nations",
    shortTitle: "World Geography",
    badge: "195 Countries & Maps",
    description:
      "All 195 sovereign countries, capitals, continents, subregions, currencies, languages, ISO codes, rivers, mountains, oceans, straits and geological features.",
    fieldGroup: "Humanities & World",
    subcategories: [
      "capitals_countries",
      "continents_regions",
      "currencies_languages",
      "rivers_mountains",
      "oceans_landmarks",
      "mountains_volcanoes",
    ],
    highlights: ["Match countries with capitals, continents and regions.","Test currencies, languages and country codes.","Explore rivers, mountains, volcanoes and major landforms."],
    questionCount: QUIZ_PACK_COUNTS.world_geography,
  },
  {
    id: "world_history",
    title: "World & African History",
    shortTitle: "History",
    badge: "Empires & Chronology",
    description:
      "Ancient civilisations, African kingdoms, Aksum, Timbuktu, Great Zimbabwe, Nigerian heritage, revolutions, treaties and historical timelines.",
    fieldGroup: "Humanities & World",
    subcategories: [
      "african_history",
      "ancient_empires",
      "modern_world",
      "chronology_centuries",
      "leaders_treaties",
    ],
    highlights: ["Explore ancient civilisations, Aksum, Timbuktu and Great Zimbabwe.","Learn how trade, scholarship and heritage shaped African societies.","Place empires, leaders and milestones in historical context."],
    questionCount: QUIZ_PACK_COUNTS.world_history,
  },
  {
    id: "computing_tech",
    title: "Computing, Coding & Cybersecurity",
    shortTitle: "Tech & Coding",
    badge: "CS, Web & Security",
    description:
      "Binary, networking, DNS, TCP/IP, HTTP, web standards, HTML, CSS, algorithms, memory, storage, SQL, Git, Linux and cybersecurity.",
    fieldGroup: "STEM & Computing",
    subcategories: [
      "binary_hex_bitwise",
      "networking_ports_http",
      "algorithms_data_structures",
      "databases_web_git",
      "cybersecurity_ai",
      "internet_networking",
    ],
    highlights: ["Understand DNS, IP addresses, TCP/IP and the Internet.","Learn how HTTP, HTML and CSS support the Web.","Build computing foundations in algorithms, memory, storage and security."],
    questionCount: QUIZ_PACK_COUNTS.computing_tech,
  },
  {
    id: "english_literature",
    title: "English Vocabulary, Idioms & Literature",
    shortTitle: "English & Lit",
    badge: "Words & Classics",
    description:
      "Vocabulary, idioms, literary devices, narrative roles, poetic forms and African, Nigerian and world literature.",
    fieldGroup: "Humanities & World",
    subcategories: [
      "vocabulary_definitions",
      "synonyms_antonyms",
      "idioms_devices",
      "african_world_literature",
      "literary_terms",
    ],
    highlights: ["Build vocabulary and recognise literary devices.","Understand protagonists, themes, irony and poetic forms.","Explore African, Nigerian and world literature."],
    questionCount: QUIZ_PACK_COUNTS.english_literature,
  },
  {
    id: "business_finance",
    title: "Economics, Business & Finance",
    shortTitle: "Business & Finance",
    badge: "Markets & Accounting",
    description:
      "Budgeting, inflation, saving, interest, cash flow, net worth, diversification, insurance and financial decision-making.",
    fieldGroup: "Business, Law & Sports",
    subcategories: [
      "profit_margins_roi",
      "interest_banking",
      "accounting_ratios",
      "nigerian_global_markets",
      "financial_literacy",
    ],
    highlights: ["Learn budgeting, saving, interest and inflation.","Understand cash flow, assets, liabilities and net worth.","Explore diversification, insurance and financial choices."],
    questionCount: QUIZ_PACK_COUNTS.business_finance,
  },
  {
    id: "sports_athletics",
    title: "World Sports & Football",
    shortTitle: "Sports & Football",
    badge: "AFCON, World Cup & More",
    description:
      "FIFA World Cup, AFCON, current football laws, offside and restart scenarios, referee decisions, Nigerian football milestones, athletics and global competitions.",
    fieldGroup: "Business, Law & Sports",
    subcategories: [
      "football_afcon_worldcup",
      "olympics_athletics",
      "basketball_tennis_boxing",
      "nigerian_legends",
      "sports_fundamentals",
      "football_rules",
    ],
    highlights: ["Apply offside, deliberate-play, handball and restart laws to match situations.","Understand 2026/27 rule changes and referee decisions.","Explore Nigeria's football history alongside international competitions."],
    questionCount: QUIZ_PACK_COUNTS.sports_athletics,
  },
  {
    id: "music_film_arts",
    title: "Music, Nollywood, Film & Arts",
    shortTitle: "Music, Film & Arts",
    badge: "Afrobeats & Cinema",
    description:
      "Afrobeat listening and rhythm analysis, syncopation, instrument layers, Nollywood industry history, film classification, digital distribution, visual arts and world culture.",
    fieldGroup: "Nigeria & Culture",
    subcategories: [
      "afrobeats_music",
      "nollywood_cinema",
      "fine_arts_architecture",
      "awards_instruments",
      "arts_music_fundamentals",
      "afrobeat-afrobeats-history",
      "nollywood-history-regulation",
    ],
    highlights: ["Understand Afrobeat's roots, modern Afrobeats and West African sounds.","Explore Nollywood's video-film history, theatre roots and classification system.","Learn music theory, visual arts, cinema and creative-industry context."],
    questionCount: QUIZ_PACK_COUNTS.music_film_arts,
  },
  {
    id: "law_civics",
    title: "Law, Governance & Civics",
    shortTitle: "Law & Civics",
    badge: "Constitution & Global",
    description:
      "Nigerian constitutional structure, branches of government, federalism, fundamental rights, courts and legal principles.",
    fieldGroup: "Business, Law & Sports",
    subcategories: [
      "constitutional_civics",
      "nigerian_institutions",
      "international_bodies",
      "legal_terminology",
      "civic_law",
    ],
    highlights: ["Understand Nigeria's three branches of government.","Explore constitutional supremacy, federalism and fundamental rights.","Learn the roles of legislatures, executives and courts."],
    questionCount: QUIZ_PACK_COUNTS.law_civics,
  },
  {
    id: "logic_puzzles",
    title: "Logic, Puzzles & Critical Thinking",
    shortTitle: "Logic & Puzzles",
    badge: "Sequences & Brainteasers",
    description:
      "Deduction, induction, valid arguments, common logical fallacies, evidence, representative samples and everyday critical thinking.",
    fieldGroup: "STEM & Computing",
    subcategories: [
      "number_sequences",
      "clock_calendar_time",
      "work_rate_distance",
      "unit_conversions",
      "riddles_deduction",
      "reasoning_foundations",
    ],
    highlights: ["Distinguish deduction, induction and sound arguments.","Recognise common fallacies and weak reasoning.","Evaluate evidence, samples and claims in everyday life."],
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
