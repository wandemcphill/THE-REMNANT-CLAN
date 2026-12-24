import { makePackQuestion } from "@/lib/quiz-packs/prng";
import { COUNTRIES_FACTS, GEO_FEATURE_FACTS } from "@/lib/quiz-packs/data/nations-geo";
import { HISTORY_EVENTS } from "@/lib/quiz-packs/data/history-events";
import {
  NAIJA_CURATED_FACTS,
  NAIJA_PHRASES,
  NIGERIAN_STATES,
} from "@/lib/quiz-packs/data/nigeria-facts";
import { INVENTIONS, LANDMARKS } from "@/lib/quiz-packs/data/sports-arts-finance-law-gk";
import type { CanonicalPackQuestion } from "@/lib/quiz-packs/types";
import { generateSharedWorldKnowledgeQuestion } from "@/lib/quiz-packs/generators/shared-world-knowledge";

/**
 * Generates any of the 52,000 World Geography & Nations questions (0..51,999).
 */
export function generateGeographyQuestion(index: number): CanonicalPackQuestion {
  if (index >= 52_000) return generateSharedWorldKnowledgeQuestion("world_geography", index - 52_000);
  const bucket = index % 5;
  const k = Math.floor(index / 5);
  const n = COUNTRIES_FACTS.length;

  switch (bucket) {
    case 0: {
      // Direct country -> capital (with diverse distractor triples across all 195 nations)
      const c = COUNTRIES_FACTS[k % n];
      const step = 1 + (Math.floor(k / n) % 60);
      const d1 = COUNTRIES_FACTS[(k + step) % n];
      const d2 = COUNTRIES_FACTS[(k + step * 2 + 5) % n];
      const d3 = COUNTRIES_FACTS[(k + step * 3 + 11) % n];
      return makePackQuestion({
        packId: "world_geography",
        index,
        familyKey: `geo:cap:${c.iso2}:${step}`,
        subcategory: "capitals_countries",
        difficulty: c.continent === "Africa" || c.continent === "Europe" ? "easy" : "medium",
        prompt: `What is the capital city of ${c.name}?`,
        correctAnswer: c.capital,
        distractors: [d1.capital, d2.capital, d3.capital],
        explanation: `${c.capital} is the capital of ${c.name} (${c.subregion}, ${c.continent}).`,
      });
    }
    case 1: {
      // Reverse capital -> country
      const c = COUNTRIES_FACTS[k % n];
      const step = 1 + (Math.floor(k / n) % 60);
      const d1 = COUNTRIES_FACTS[(k + step + 2) % n];
      const d2 = COUNTRIES_FACTS[(k + step * 2 + 7) % n];
      const d3 = COUNTRIES_FACTS[(k + step * 3 + 13) % n];
      return makePackQuestion({
        packId: "world_geography",
        index,
        familyKey: `geo:rcap:${c.iso2}:${step}`,
        subcategory: "capitals_countries",
        difficulty: "medium",
        prompt: `${c.capital} is the capital city of which sovereign country?`,
        correctAnswer: c.name,
        distractors: [d1.name, d2.name, d3.name],
        explanation: `${c.capital} is the capital of ${c.name}, located in ${c.subregion}.`,
      });
    }
    case 2: {
      // Valid country-capital pair identification (195 × 50+ verified distinct combinations)
      const c = COUNTRIES_FACTS[k % n];
      const s = 1 + (Math.floor(k / n) % 55);
      const a1 = COUNTRIES_FACTS[(k + s) % n];
      const a2 = COUNTRIES_FACTS[(k + s + 1) % n];
      const b1 = COUNTRIES_FACTS[(k + s * 2 + 3) % n];
      const b2 = COUNTRIES_FACTS[(k + s * 2 + 4) % n];
      const e1 = COUNTRIES_FACTS[(k + s * 3 + 7) % n];
      const e2 = COUNTRIES_FACTS[(k + s * 3 + 8) % n];
      return makePackQuestion({
        packId: "world_geography",
        index,
        familyKey: `geo:pair:${c.iso2}:${a1.iso2}:${b1.iso2}`,
        subcategory: "capitals_countries",
        difficulty: "hard",
        prompt: `Which of the following pairs correctly matches a country with its official capital city?`,
        correctAnswer: `${c.name} — ${c.capital}`,
        distractors: [
          `${a1.name} — ${a2.capital}`,
          `${b1.name} — ${b2.capital}`,
          `${e1.name} — ${e2.capital}`,
        ],
        explanation: `${c.capital} is the true capital of ${c.name} (whereas ${a1.name}'s capital is ${a1.capital}).`,
      });
    }
    case 3: {
      // Currencies, ISO codes & subregions
      const c = COUNTRIES_FACTS[k % n];
      const variant = Math.floor(k / n) % 3;
      const step = 1 + (Math.floor(k / (n * 3)) % 25);
      if (variant === 0) {
        const others = COUNTRIES_FACTS.filter((x) => x.currencyCode !== c.currencyCode);
        return makePackQuestion({
          packId: "world_geography",
          index,
          familyKey: `geo:cur:${c.iso2}:${step}`,
          subcategory: "currencies_languages",
          difficulty: "medium",
          prompt: `What is the official currency of ${c.name}?`,
          correctAnswer: `${c.currency} (${c.currencyCode})`,
          distractors: [
            `${others[step % others.length].currency} (${others[step % others.length].currencyCode})`,
            `${others[(step + 7) % others.length].currency} (${others[(step + 7) % others.length].currencyCode})`,
            `${others[(step + 19) % others.length].currency} (${others[(step + 19) % others.length].currencyCode})`,
          ],
          explanation: `${c.name} uses the ${c.currency} (ISO code ${c.currencyCode}).`,
        });
      }
      if (variant === 1) {
        const outside = COUNTRIES_FACTS.filter((x) => x.continent !== c.continent);
        return makePackQuestion({
          packId: "world_geography",
          index,
          familyKey: `geo:cont:${c.iso2}:${step}`,
          subcategory: "continents_regions",
          difficulty: "easy",
          prompt: `Which of these countries is located in ${c.continent}?`,
          correctAnswer: c.name,
          distractors: [
            outside[step % outside.length].name,
            outside[(step + 13) % outside.length].name,
            outside[(step + 31) % outside.length].name,
          ],
          explanation: `${c.name} lies in ${c.subregion}, ${c.continent}.`,
        });
      }
      const others = COUNTRIES_FACTS.filter((x) => x.iso2 !== c.iso2);
      return makePackQuestion({
        packId: "world_geography",
        index,
        familyKey: `geo:iso:${c.iso2}:${step}`,
        subcategory: "currencies_languages",
        difficulty: "hard",
        prompt: `What is the official two-letter ISO 3166-1 country code for ${c.name}?`,
        correctAnswer: c.iso2,
        distractors: [
          others[step % others.length].iso2,
          others[(step + 9) % others.length].iso2,
          others[(step + 23) % others.length].iso2,
        ],
        explanation: `${c.name}'s international ISO-2 code is ${c.iso2} (capital: ${c.capital}).`,
      });
    }
    default: {
      // Major world rivers, mountains, oceans, deserts, straits & lakes
      const feat = GEO_FEATURE_FACTS[k % GEO_FEATURE_FACTS.length];
      const sameKind = GEO_FEATURE_FACTS.filter((x) => x.name !== feat.name && x.kind === feat.kind);
      const fallback = GEO_FEATURE_FACTS.filter((x) => x.name !== feat.name);
      const pool = sameKind.length >= 3 ? sameKind : fallback;
      const shift = Math.floor(k / GEO_FEATURE_FACTS.length) % Math.max(1, pool.length - 2);
      return makePackQuestion({
        packId: "world_geography",
        index,
        familyKey: `geo:feat:${feat.name}:${shift}`,
        subcategory: feat.kind === "River" || feat.kind === "Mountain" ? "rivers_mountains" : "oceans_landmarks",
        difficulty: "easy",
        prompt: `Which famous ${feat.kind.toLowerCase()} matches this geographic fact: "${feat.detail}"?`,
        correctAnswer: feat.name,
        distractors: [
          pool[shift % pool.length].name,
          pool[(shift + 1) % pool.length].name,
          pool[(shift + 2) % pool.length].name,
        ],
        explanation: `${feat.name} (${feat.region}): ${feat.detail}`,
      });
    }
  }
}

/**
 * Generates any of the 32,000 World & African History questions (0..31,999).
 */
export function generateHistoryQuestion(index: number): CanonicalPackQuestion {
  if (index >= 32_000) return generateSharedWorldKnowledgeQuestion("world_history", index - 32_000);
  const bucket = index % 4;
  const k = Math.floor(index / 4);
  const n = HISTORY_EVENTS.length;

  switch (bucket) {
    case 0: {
      // Exact historical year
      const ev = HISTORY_EVENTS[k % n];
      const delta = 1 + (Math.floor(k / n) % 8);
      return makePackQuestion({
        packId: "world_history",
        index,
        familyKey: `hist:yr:${ev.year}:${ev.label.slice(0, 20)}:${delta}`,
        subcategory: ev.region === "Nigeria" || ev.region === "Africa" ? "african_history" : "modern_world",
        difficulty: ev.year >= 1945 ? "easy" : "medium",
        prompt: `In what year did this historical milestone occur: ${ev.label}?`,
        correctAnswer: String(ev.year),
        distractors: [
          String(ev.year - delta * 2),
          String(ev.year + delta * 3),
          String(ev.year - delta * 5),
        ],
        explanation: `${ev.label} occurred in ${ev.year} (${ev.figure}). ${ev.summary}`,
      });
    }
    case 1: {
      // Chronological ordering: "Which of these four historical events happened FIRST?"
      const i0 = k % n;
      const step = 1 + (Math.floor(k / n) % 13);
      const chosen = [
        HISTORY_EVENTS[i0],
        HISTORY_EVENTS[(i0 + step) % n],
        HISTORY_EVENTS[(i0 + step * 2 + 2) % n],
        HISTORY_EVENTS[(i0 + step * 3 + 5) % n],
      ];
      // Ensure strictly unique earliest year
      const byYear = [...chosen].sort((a, b) => a.year - b.year);
      const earliest = byYear[0];
      const rest = chosen.filter((x) => x.label !== earliest.label && x.year > earliest.year);
      const fallback = HISTORY_EVENTS.filter((x) => x.year > earliest.year && !rest.includes(x));
      while (rest.length < 3 && fallback.length > 0) {
        const next = fallback.shift();
        if (next) rest.push(next);
      }
      return makePackQuestion({
        packId: "world_history",
        index,
        familyKey: `hist:first:${earliest.year}:${rest.map((r) => r.year).join("-")}`,
        subcategory: "chronology_centuries",
        difficulty: "medium",
        prompt: `Which of these historical events occurred EARLIEST in history?`,
        correctAnswer: earliest.label,
        distractors: rest.slice(0, 3).map((r) => r.label),
        explanation: `${earliest.label} happened first in ${earliest.year} (before ${rest.slice(0, 3).map((r) => `${r.year}`).join(", ")}).`,
      });
    }
    case 2: {
      // Elapsed years between two milestones
      const i1 = k % n;
      const i2 = (i1 + 1 + (Math.floor(k / n) % (n - 1))) % n;
      let a = HISTORY_EVENTS[i1];
      let b = HISTORY_EVENTS[i2];
      if (a.year === b.year) b = HISTORY_EVENTS[(i2 + 1) % n];
      const earlier = a.year < b.year ? a : b;
      const later = a.year < b.year ? b : a;
      const diff = later.year - earlier.year;
      return makePackQuestion({
        packId: "world_history",
        index,
        familyKey: `hist:gap:${earlier.year}:${later.year}`,
        subcategory: "chronology_centuries",
        difficulty: "hard",
        prompt: `How many years passed between ${earlier.label} (${earlier.year}) and ${later.label} (${later.year})?`,
        correctAnswer: `${diff} years`,
        distractors: [
          `${Math.max(1, diff - 4)} years`,
          `${diff + 6} years`,
          `${diff + 10} years`,
        ],
        explanation: `${later.year} − ${earlier.year} = ${diff} years.`,
      });
    }
    default: {
      // Key historical figure & event identification
      const ev = HISTORY_EVENTS[k % n];
      const others = HISTORY_EVENTS.filter((x) => x.figure !== ev.figure);
      const shift = Math.floor(k / n) % (others.length - 2);
      return makePackQuestion({
        packId: "world_history",
        index,
        familyKey: `hist:fig:${ev.year}:${shift}`,
        subcategory: "leaders_treaties",
        difficulty: "medium",
        prompt: `Who is centrally associated with the ${ev.year} milestone: ${ev.label}?`,
        correctAnswer: ev.figure,
        distractors: [
          others[shift].figure,
          others[(shift + 1) % others.length].figure,
          others[(shift + 2) % others.length].figure,
        ],
        explanation: `${ev.figure} — ${ev.summary} (${ev.year}).`,
      });
    }
  }
}

/**
 * Generates any of the 26,000 Naija Culture, States & Heritage questions (0..25,999).
 */
export function generateNaijaCultureQuestion(index: number): CanonicalPackQuestion {
  if (index >= 26_000) return generateSharedWorldKnowledgeQuestion("naija_culture", index - 26_000);
  const bucket = index % 5;
  const k = Math.floor(index / 5);
  const sn = NIGERIAN_STATES.length;

  switch (bucket) {
    case 0: {
      // All 36 Nigerian states + FCT capitals
      const st = NIGERIAN_STATES[k % sn];
      const step = 1 + (Math.floor(k / sn) % 30);
      const d1 = NIGERIAN_STATES[(k + step) % sn];
      const d2 = NIGERIAN_STATES[(k + step * 2 + 1) % sn];
      const d3 = NIGERIAN_STATES[(k + step * 3 + 2) % sn];
      return makePackQuestion({
        packId: "naija_culture",
        index,
        familyKey: `ng:cap:${st.state}:${step}`,
        subcategory: "states_capitals",
        difficulty: "easy",
        prompt: `What is the official capital of ${st.state}${st.state.includes("Territory") ? "" : " State"} in Nigeria?`,
        correctAnswer: st.capital,
        distractors: [d1.capital, d2.capital, d3.capital],
        explanation: `${st.capital} is the capital of ${st.state} (${st.zone} zone, slogan: "${st.slogan}").`,
      });
    }
    case 1: {
      // Official state slogans & geopolitical zones
      const st = NIGERIAN_STATES[k % sn];
      const step = 1 + (Math.floor(k / sn) % 30);
      const variant = Math.floor(k / (sn * 30)) % 2;
      if (variant === 0) {
        const d1 = NIGERIAN_STATES[(k + step) % sn];
        const d2 = NIGERIAN_STATES[(k + step + 3) % sn];
        const d3 = NIGERIAN_STATES[(k + step + 7) % sn];
        return makePackQuestion({
          packId: "naija_culture",
          index,
          familyKey: `ng:slog:${st.state}:${step}`,
          subcategory: "slogans_zones",
          difficulty: "medium",
          prompt: `Which Nigerian state carries the official slogan "${st.slogan}"?`,
          correctAnswer: st.state,
          distractors: [d1.state, d2.state, d3.state],
          explanation: `${st.state} (capital: ${st.capital}) is proudly known as "${st.slogan}".`,
        });
      }
      const otherZones = Array.from(new Set(NIGERIAN_STATES.map((x) => x.zone))).filter((z) => z !== st.zone);
      return makePackQuestion({
        packId: "naija_culture",
        index,
        familyKey: `ng:zone:${st.state}:${step}`,
        subcategory: "slogans_zones",
        difficulty: "medium",
        prompt: `In which Nigerian geopolitical zone is ${st.state} located?`,
        correctAnswer: st.zone,
        distractors: [
          otherZones[step % otherZones.length],
          otherZones[(step + 1) % otherZones.length],
          otherZones[(step + 2) % otherZones.length],
        ],
        explanation: `${st.state} (capital: ${st.capital}) is in Nigeria's ${st.zone} geopolitical zone.`,
      });
    }
    case 2: {
      // State landmarks & verified state-capital pair matching
      const st = NIGERIAN_STATES[k % sn];
      const s = 1 + (Math.floor(k / sn) % 28);
      if (k % 2 === 0) {
        const d1 = NIGERIAN_STATES[(k + s) % sn];
        const d2 = NIGERIAN_STATES[(k + s + 4) % sn];
        const d3 = NIGERIAN_STATES[(k + s + 9) % sn];
        return makePackQuestion({
          packId: "naija_culture",
          index,
          familyKey: `ng:land:${st.state}:${s}`,
          subcategory: "landmarks_heritage",
          difficulty: "hard",
          prompt: `In which Nigerian state would you visit ${st.landmark}?`,
          correctAnswer: st.state,
          distractors: [d1.state, d2.state, d3.state],
          explanation: `${st.landmark} is a famous landmark in ${st.state} (${st.zone}, created ${st.createdYear}).`,
        });
      }
      const a1 = NIGERIAN_STATES[(k + s) % sn];
      const a2 = NIGERIAN_STATES[(k + s + 1) % sn];
      const b1 = NIGERIAN_STATES[(k + s + 3) % sn];
      const b2 = NIGERIAN_STATES[(k + s + 4) % sn];
      const c1 = NIGERIAN_STATES[(k + s + 6) % sn];
      const c2 = NIGERIAN_STATES[(k + s + 7) % sn];
      return makePackQuestion({
        packId: "naija_culture",
        index,
        familyKey: `ng:pair:${st.state}:${a1.state}:${b1.state}`,
        subcategory: "states_capitals",
        difficulty: "medium",
        prompt: `Which pair correctly matches a Nigerian state with its capital city?`,
        correctAnswer: `${st.state} — ${st.capital}`,
        distractors: [
          `${a1.state} — ${a2.capital}`,
          `${b1.state} — ${b2.capital}`,
          `${c1.state} — ${c2.capital}`,
        ],
        explanation: `${st.capital} is the official capital of ${st.state}.`,
      });
    }
    case 3: {
      // Yoruba, Igbo, Hausa & Nigerian Pidgin expressions
      const ph = NAIJA_PHRASES[k % NAIJA_PHRASES.length];
      const others = NAIJA_PHRASES.filter((x) => x.meaning !== ph.meaning);
      const shift = Math.floor(k / NAIJA_PHRASES.length) % (others.length - 2);
      return makePackQuestion({
        packId: "naija_culture",
        index,
        familyKey: `ng:phr:${ph.expression}:${shift}`,
        subcategory: "languages_proverbs",
        difficulty: "easy",
        prompt: `In ${ph.language}, what does the expression "${ph.expression}" mean?`,
        correctAnswer: ph.meaning,
        distractors: [
          others[shift].meaning,
          others[(shift + 1) % others.length].meaning,
          others[(shift + 2) % others.length].meaning,
        ],
        explanation: `"${ph.expression}" (${ph.language}) means "${ph.meaning}". ${ph.note}`,
      });
    }
    default: {
      // Curated Nigerian dishes, festivals, heritage & history
      const item = NAIJA_CURATED_FACTS[k % NAIJA_CURATED_FACTS.length];
      return makePackQuestion({
        packId: "naija_culture",
        index,
        familyKey: `ng:cur:${k % NAIJA_CURATED_FACTS.length}`,
        subcategory: item.subcategory,
        difficulty: item.difficulty,
        prompt: item.prompt,
        correctAnswer: item.answer,
        distractors: item.distractors,
        explanation: item.explanation,
      });
    }
  }
}

/**
 * Generates any of the 28,000 General Knowledge & World Trivia questions (0..27,999).
 */
export function generateGeneralKnowledgeQuestion(index: number): CanonicalPackQuestion {
  if (index >= 28_000) return generateSharedWorldKnowledgeQuestion("general_knowledge", index - 28_000);
  const bucket = index % 4;
  const k = Math.floor(index / 4);

  switch (bucket) {
    case 0: {
      // World Inventions & Inventors
      const inv = INVENTIONS[k % INVENTIONS.length];
      const others = INVENTIONS.filter((x) => x.inventor !== inv.inventor);
      const shift = Math.floor(k / INVENTIONS.length) % (others.length - 2);
      const askYear = Math.floor(k / (INVENTIONS.length * 4)) % 2 === 1;
      if (!askYear) {
        return makePackQuestion({
          packId: "general_knowledge",
          index,
          familyKey: `gk:inv:${inv.invention}:${shift}`,
          subcategory: "inventions",
          difficulty: "easy",
          prompt: `Who is famously credited with inventing or pioneering the ${inv.invention} (${inv.year})?`,
          correctAnswer: inv.inventor,
          distractors: [
            others[shift].inventor,
            others[(shift + 1) % others.length].inventor,
            others[(shift + 2) % others.length].inventor,
          ],
          explanation: `${inv.inventor} pioneered the ${inv.invention} in ${inv.year} (${inv.category}).`,
        });
      }
      return makePackQuestion({
        packId: "general_knowledge",
        index,
        familyKey: `gk:invyr:${inv.invention}:${shift}`,
        subcategory: "inventions",
        difficulty: "hard",
        prompt: `In what year did ${inv.inventor} introduce the ${inv.invention}?`,
        correctAnswer: String(inv.year),
        distractors: [
          String(inv.year - 9),
          String(inv.year + 11),
          String(inv.year + 23),
        ],
        explanation: `${inv.inventor} introduced the ${inv.invention} in ${inv.year}.`,
      });
    }
    case 1: {
      // World Landmarks & Cities
      const lm = LANDMARKS[k % LANDMARKS.length];
      const others = LANDMARKS.filter((x) => x.country !== lm.country);
      const shift = Math.floor(k / LANDMARKS.length) % (others.length - 2);
      return makePackQuestion({
        packId: "general_knowledge",
        index,
        familyKey: `gk:lm:${lm.landmark}:${shift}`,
        subcategory: "landmarks",
        difficulty: "easy",
        prompt: `In which country is the famous landmark "${lm.landmark}" (${lm.city}) located?`,
        correctAnswer: lm.country,
        distractors: [
          others[shift].country,
          others[(shift + 1) % others.length].country,
          others[(shift + 2) % others.length].country,
        ],
        explanation: `${lm.landmark} is in ${lm.city}, ${lm.country} — ${lm.note}.`,
      });
    }
    case 2: {
      // Global Currencies & Languages trivia
      const c = COUNTRIES_FACTS[k % COUNTRIES_FACTS.length];
      const others = COUNTRIES_FACTS.filter((x) => x.currency !== c.currency);
      const shift = Math.floor(k / COUNTRIES_FACTS.length) % (others.length - 2);
      return makePackQuestion({
        packId: "general_knowledge",
        index,
        familyKey: `gk:cur:${c.iso2}:${shift}`,
        subcategory: "symbols_awards",
        difficulty: "medium",
        prompt: `Which country uses the ${c.currency} (${c.currencyCode}) as its official currency?`,
        correctAnswer: c.name,
        distractors: [
          others[shift].name,
          others[(shift + 7) % others.length].name,
          others[(shift + 17) % others.length].name,
        ],
        explanation: `${c.name} (capital: ${c.capital}) uses the ${c.currency} (${c.currencyCode}).`,
      });
    }
    default: {
      // Everyday world facts & chronological trivia across inventions/landmarks
      const i1 = k % INVENTIONS.length;
      const i2 = (i1 + 1 + (Math.floor(k / INVENTIONS.length) % (INVENTIONS.length - 1))) % INVENTIONS.length;
      const a = INVENTIONS[i1];
      let b = INVENTIONS[i2];
      if (a.year === b.year) b = INVENTIONS[(i2 + 1) % INVENTIONS.length];
      const earlier = a.year < b.year ? a : b;
      const later = a.year < b.year ? b : a;
      const rest = INVENTIONS.filter((x) => x.year > earlier.year && x.invention !== later.invention).slice(0, 2);
      return makePackQuestion({
        packId: "general_knowledge",
        index,
        familyKey: `gk:ord:${earlier.year}:${later.year}`,
        subcategory: "everyday_facts",
        difficulty: "medium",
        prompt: `Which of these groundbreaking inventions came FIRST in history?`,
        correctAnswer: earlier.invention,
        distractors: [
          later.invention,
          rest[0]?.invention ?? "World Wide Web (HTTP/HTML)",
          rest[1]?.invention ?? "GPS Mathematical Satellite Modelling",
        ],
        explanation: `The ${earlier.invention} (${earlier.year}) predates the ${later.invention} (${later.year}).`,
      });
    }
  }
}
