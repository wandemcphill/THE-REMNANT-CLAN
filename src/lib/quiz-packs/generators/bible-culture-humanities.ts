import {
  buildNumericDistractors,
  makePackQuestion,
} from "@/lib/quiz-packs/prng";
import { BIBLE_BOOKS, BIBLE_CURATED_FACTS } from "@/lib/quiz-packs/data/bible-knowledge";
import {
  IDIOM_FACTS,
  LITERATURE_FACTS,
  VOCAB_FACTS,
} from "@/lib/quiz-packs/data/computing-english";
import { CLAN_CURATED_FACTS } from "@/lib/quiz-packs/data/nigeria-facts";
import {
  ARTS_WORKS,
  INSTITUTIONS,
  SPORTS_EVENTS,
} from "@/lib/quiz-packs/data/sports-arts-finance-law-gk";
import type { CanonicalPackQuestion } from "@/lib/quiz-packs/types";
import { generateSharedWorldKnowledgeQuestion } from "@/lib/quiz-packs/generators/shared-world-knowledge";

/**
 * Generates any of the 24,000 Bible & Scripture questions (0..23,999).
 */
export function generateBibleQuestion(index: number): CanonicalPackQuestion {
  if (index >= 24_000) return generateSharedWorldKnowledgeQuestion("bible_quiz", index - 24_000);
  const bucket = index % 5;
  const k = Math.floor(index / 5);
  const n = BIBLE_BOOKS.length;

  switch (bucket) {
    case 0: {
      // Bible book ordering ("Which book immediately follows / precedes X?")
      const askNext = k % 2 === 0;
      const pos = Math.floor(k / 2) % (n - 1); // 0..64
      const cur = BIBLE_BOOKS[askNext ? pos : pos + 1];
      const target = BIBLE_BOOKS[askNext ? pos + 1 : pos];
      const step = 1 + (Math.floor(k / (2 * (n - 1))) % 25);
      const others = BIBLE_BOOKS.filter((b) => b.order !== target.order && b.order !== cur.order);
      return makePackQuestion({
        packId: "bible_quiz",
        index,
        familyKey: `bib:ord:${askNext ? "next" : "prev"}:${cur.order}:${step}`,
        subcategory: "book_order",
        difficulty: "medium",
        prompt: askNext
          ? `Which book of the Bible comes immediately AFTER ${cur.name}?`
          : `Which book of the Bible comes immediately BEFORE ${cur.name}?`,
        correctAnswer: target.name,
        distractors: [
          others[step % others.length].name,
          others[(step + 7) % others.length].name,
          others[(step + 15) % others.length].name,
        ],
        explanation: `${target.name} is book #${target.order} of the 66 books (${target.testament} — ${target.division}).`,
      });
    }
    case 1: {
      // Testament, division & chapters
      const bk = BIBLE_BOOKS[k % n];
      const variant = Math.floor(k / n) % 3;
      const step = 1 + (Math.floor(k / (n * 3)) % 15);
      if (variant === 0) {
        const divisions = Array.from(new Set(BIBLE_BOOKS.map((b) => b.division))).filter(
          (d) => d !== bk.division,
        );
        return makePackQuestion({
          packId: "bible_quiz",
          index,
          familyKey: `bib:div:${bk.order}:${step}`,
          subcategory: bk.testament === "Old Testament" ? "old_testament" : "new_testament",
          difficulty: "easy",
          prompt: `To which biblical division does the Book of ${bk.name} belong?`,
          correctAnswer: bk.division,
          distractors: [
            divisions[step % divisions.length],
            divisions[(step + 1) % divisions.length],
            divisions[(step + 2) % divisions.length],
          ],
          explanation: `${bk.name} is in the ${bk.division} of the ${bk.testament} (${bk.chapters} chapters).`,
        });
      }
      if (variant === 1) {
        return makePackQuestion({
          packId: "bible_quiz",
          index,
          familyKey: `bib:ch:${bk.order}:${step}`,
          subcategory: bk.testament === "Old Testament" ? "old_testament" : "new_testament",
          difficulty: "hard",
          prompt: `How many chapters are in the Book of ${bk.name}?`,
          correctAnswer: `${bk.chapters} chapter${bk.chapters === 1 ? "" : "s"}`,
          distractors: buildNumericDistractors(bk.chapters, `bb1:${index}`, {
            nonNegative: true,
            step: bk.chapters > 20 ? 4 : 1,
          }).map((v) => `${v} chapter${v === "1" ? "" : "s"}`),
          explanation: `${bk.name} contains ${bk.chapters} chapter${bk.chapters === 1 ? "" : "s"} (${bk.keyTheme}).`,
        });
      }
      const others = BIBLE_BOOKS.filter((b) => b.order !== bk.order);
      return makePackQuestion({
        packId: "bible_quiz",
        index,
        familyKey: `bib:thm:${bk.order}:${step}`,
        subcategory: "verses_teachings",
        difficulty: "medium",
        prompt: `Which book of the Bible is characterized by this core theme: "${bk.keyTheme}"?`,
        correctAnswer: bk.name,
        distractors: [
          others[step % others.length].name,
          others[(step + 9) % others.length].name,
          others[(step + 21) % others.length].name,
        ],
        explanation: `${bk.name} (${bk.testament}, ${bk.division}) focuses on: ${bk.keyTheme}.`,
      });
    }
    case 2: {
      // Earliest book comparison ("Which book appears earliest in canonical order?")
      const i0 = k % (n - 10);
      const step = 2 + (Math.floor(k / (n - 10)) % 12);
      const b0 = BIBLE_BOOKS[i0];
      const b1 = BIBLE_BOOKS[Math.min(n - 1, i0 + step)];
      const b2 = BIBLE_BOOKS[Math.min(n - 1, i0 + step * 2)];
      const b3 = BIBLE_BOOKS[Math.min(n - 1, i0 + step * 3)];
      const distractors = Array.from(new Set([b1.name, b2.name, b3.name])).filter((x) => x !== b0.name);
      while (distractors.length < 3) {
        distractors.push(BIBLE_BOOKS[n - 1 - distractors.length].name);
      }
      return makePackQuestion({
        packId: "bible_quiz",
        index,
        familyKey: `bib:early:${b0.order}:${b1.order}:${b2.order}`,
        subcategory: "book_order",
        difficulty: "medium",
        prompt: `Which of these books appears EARLIEST in the Bible?`,
        correctAnswer: b0.name,
        distractors,
        explanation: `${b0.name} is book #${b0.order}, ahead of ${b1.name} (#${b1.order}), ${b2.name} (#${b2.order}), and ${b3.name} (#${b3.order}).`,
      });
    }
    case 3: {
      // Traditional author & division membership
      const bk = BIBLE_BOOKS[k % n];
      const otherDiv = BIBLE_BOOKS.filter((b) => b.division !== bk.division);
      const shift = Math.floor(k / n) % (otherDiv.length - 2);
      return makePackQuestion({
        packId: "bible_quiz",
        index,
        familyKey: `bib:mem:${bk.order}:${shift}`,
        subcategory: bk.testament === "Old Testament" ? "old_testament" : "new_testament",
        difficulty: "easy",
        prompt: `Which of these Bible books belongs to the "${bk.division}" section?`,
        correctAnswer: bk.name,
        distractors: [
          otherDiv[shift].name,
          otherDiv[(shift + 5) % otherDiv.length].name,
          otherDiv[(shift + 13) % otherDiv.length].name,
        ],
        explanation: `${bk.name} is part of ${bk.division} in the ${bk.testament}.`,
      });
    }
    default: {
      // Curated biblical stories, miracles, prophets & verses
      const item = BIBLE_CURATED_FACTS[k % BIBLE_CURATED_FACTS.length];
      return makePackQuestion({
        packId: "bible_quiz",
        index,
        familyKey: `bib:cur:${k % BIBLE_CURATED_FACTS.length}`,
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
 * Generates any of the 32,000 English Vocabulary, Idioms & Literature questions (0..31,999).
 */
export function generateEnglishLitQuestion(index: number): CanonicalPackQuestion {
  if (index >= 32_000) return generateSharedWorldKnowledgeQuestion("english_literature", index - 32_000);
  const bucket = index % 4;
  const k = Math.floor(index / 4);

  switch (bucket) {
    case 0: {
      // Vocabulary definitions & synonyms
      const v = VOCAB_FACTS[k % VOCAB_FACTS.length];
      const others = VOCAB_FACTS.filter((x) => x.word !== v.word);
      const shift = Math.floor(k / VOCAB_FACTS.length) % (others.length - 2);
      const askSyn = Math.floor(k / (VOCAB_FACTS.length * 4)) % 2 === 1;
      if (!askSyn) {
        return makePackQuestion({
          packId: "english_literature",
          index,
          familyKey: `eng:def:${v.word}:${shift}`,
          subcategory: "vocabulary_definitions",
          difficulty: v.difficulty,
          prompt: `What is the best definition of the ${v.partOfSpeech.toLowerCase()} "${v.word}"?`,
          correctAnswer: v.definition,
          distractors: [
            others[shift].definition,
            others[(shift + 1) % others.length].definition,
            others[(shift + 2) % others.length].definition,
          ],
          explanation: `"${v.word}" (${v.partOfSpeech}) means: ${v.definition}. Synonym: ${v.synonym}.`,
        });
      }
      return makePackQuestion({
        packId: "english_literature",
        index,
        familyKey: `eng:syn:${v.word}:${shift}`,
        subcategory: "synonyms_antonyms",
        difficulty: v.difficulty,
        prompt: `Which word is the closest SYNONYM to "${v.word}"?`,
        correctAnswer: v.synonym,
        distractors: [
          others[shift].synonym,
          others[(shift + 1) % others.length].synonym,
          v.antonym,
        ],
        explanation: `"${v.synonym}" is synonymous with "${v.word}" (${v.definition}); its opposite is "${v.antonym}".`,
      });
    }
    case 1: {
      // Antonyms
      const v = VOCAB_FACTS[k % VOCAB_FACTS.length];
      const others = VOCAB_FACTS.filter((x) => x.word !== v.word);
      const shift = Math.floor(k / VOCAB_FACTS.length) % (others.length - 2);
      return makePackQuestion({
        packId: "english_literature",
        index,
        familyKey: `eng:ant:${v.word}:${shift}`,
        subcategory: "synonyms_antonyms",
        difficulty: v.difficulty,
        prompt: `Which word is the strongest ANTONYM (opposite) of "${v.word}"?`,
        correctAnswer: v.antonym,
        distractors: [
          v.synonym,
          others[shift].antonym,
          others[(shift + 2) % others.length].synonym,
        ],
        explanation: `"${v.word}" means ${v.definition.toLowerCase()}, so its antonym is "${v.antonym}".`,
      });
    }
    case 2: {
      // Idioms
      const idm = IDIOM_FACTS[k % IDIOM_FACTS.length];
      const others = IDIOM_FACTS.filter((x) => x.idiom !== idm.idiom);
      const shift = Math.floor(k / IDIOM_FACTS.length) % (others.length - 2);
      return makePackQuestion({
        packId: "english_literature",
        index,
        familyKey: `eng:idm:${idm.idiom}:${shift}`,
        subcategory: "idioms_devices",
        difficulty: "easy",
        prompt: `What does the English idiom "${idm.idiom}" mean?`,
        correctAnswer: idm.meaning,
        distractors: [
          others[shift].meaning,
          others[(shift + 1) % others.length].meaning,
          others[(shift + 2) % others.length].meaning,
        ],
        explanation: `"${idm.idiom}" means to ${idm.meaning.toLowerCase()}.`,
      });
    }
    default: {
      // African, Nigerian & World Literature
      const lit = LITERATURE_FACTS[k % LITERATURE_FACTS.length];
      const others = LITERATURE_FACTS.filter((x) => x.author !== lit.author);
      const shift = Math.floor(k / LITERATURE_FACTS.length) % (others.length - 2);
      const askTitle = Math.floor(k / (LITERATURE_FACTS.length * 4)) % 2 === 1;
      if (!askTitle) {
        return makePackQuestion({
          packId: "english_literature",
          index,
          familyKey: `eng:lit:${lit.title}:${shift}`,
          subcategory: "african_world_literature",
          difficulty: lit.origin === "Nigeria" ? "easy" : "medium",
          prompt: `Who authored the literary classic "${lit.title}" (${lit.origin})?`,
          correctAnswer: lit.author,
          distractors: [
            others[shift].author,
            others[(shift + 1) % others.length].author,
            others[(shift + 2) % others.length].author,
          ],
          explanation: `${lit.author} wrote "${lit.title}" (${lit.year > 0 ? lit.year : `${Math.abs(lit.year)} BCE`}) — ${lit.highlight}.`,
        });
      }
      return makePackQuestion({
        packId: "english_literature",
        index,
        familyKey: `eng:lit2:${lit.title}:${shift}`,
        subcategory: "african_world_literature",
        difficulty: "medium",
        prompt: `Which famous work by ${lit.author} matches this description: "${lit.highlight}"?`,
        correctAnswer: lit.title,
        distractors: [
          others[shift].title,
          others[(shift + 1) % others.length].title,
          others[(shift + 2) % others.length].title,
        ],
        explanation: `"${lit.title}" by ${lit.author} (${lit.origin}): ${lit.highlight}.`,
      });
    }
  }
}

/**
 * Generates any of the 20,000 Sports & Football questions (0..19,999).
 */
export function generateSportsQuestion(index: number): CanonicalPackQuestion {
  if (index >= 20_000) return generateSharedWorldKnowledgeQuestion("sports_athletics", index - 20_000);
  const bucket = index % 3;
  const k = Math.floor(index / 3);
  const n = SPORTS_EVENTS.length;
  const ev = SPORTS_EVENTS[k % n];
  const others = SPORTS_EVENTS.filter((x) => x.winner !== ev.winner);
  const shift = Math.floor(k / n) % Math.max(1, others.length - 2);

  if (bucket === 0) {
    return makePackQuestion({
      packId: "sports_athletics",
      index,
      familyKey: `sp:win:${ev.competition}:${shift}`,
      subcategory: "football_afcon_worldcup",
      difficulty: "easy",
      prompt: `Who won the championship / gold medal in ${ev.competition} (hosted in ${ev.host})?`,
      correctAnswer: ev.winner,
      distractors: [
        others[shift % others.length].winner,
        others[(shift + 1) % others.length].winner,
        others[(shift + 2) % others.length].winner,
      ],
      explanation: `${ev.winner} won ${ev.competition} (${ev.year}). ${ev.note}`,
    });
  }

  if (bucket === 1) {
    const hOthers = SPORTS_EVENTS.filter((x) => x.host !== ev.host);
    const hShift = Math.floor(k / n) % Math.max(1, hOthers.length - 2);
    return makePackQuestion({
      packId: "sports_athletics",
      index,
      familyKey: `sp:host:${ev.competition}:${hShift}`,
      subcategory: "olympics_athletics",
      difficulty: "medium",
      prompt: `Which nation hosted ${ev.competition} (won by ${ev.winner})?`,
      correctAnswer: ev.host,
      distractors: [
        hOthers[hShift % hOthers.length].host,
        hOthers[(hShift + 1) % hOthers.length].host,
        hOthers[(hShift + 2) % hOthers.length].host,
      ],
      explanation: `${ev.host} hosted ${ev.competition}. ${ev.note}`,
    });
  }

  // Football league point & match scoring math (wins=3, draws=1, losses=0)
  const wins = 3 + (k % 28);
  const draws = 1 + (Math.floor(k / 28) % 14);
  const losses = Math.floor(k / 392) % 15;
  const pts = wins * 3 + draws;
  return makePackQuestion({
    packId: "sports_athletics",
    index,
    familyKey: `sp:pts:${wins}:${draws}:${losses}`,
    subcategory: "football_afcon_worldcup",
    difficulty: "easy",
    prompt: `In standard football league scoring (3 pts per win, 1 pt per draw, 0 per loss), how many points does a club have after ${wins} wins, ${draws} draws, and ${losses} losses?`,
    correctAnswer: `${pts} points`,
    distractors: buildNumericDistractors(pts, `sp2:${index}`, { nonNegative: true, suffix: " points", step: 2 }),
    explanation: `Points = (${wins} × 3) + (${draws} × 1) = ${wins * 3} + ${draws} = ${pts} points.`,
  });
}

/**
 * Generates any of the 18,000 Music, Film, Nollywood & Arts questions (0..17,999).
 */
export function generateMusicArtsQuestion(index: number): CanonicalPackQuestion {
  if (index >= 18_000) return generateSharedWorldKnowledgeQuestion("music_film_arts", index - 18_000);
  const bucket = index % 3;
  const k = Math.floor(index / 3);
  const n = ARTS_WORKS.length;
  const item = ARTS_WORKS[k % n];
  const others = ARTS_WORKS.filter((x) => x.creator !== item.creator);
  const shift = Math.floor(k / n) % Math.max(1, others.length - 2);

  if (bucket === 0) {
    return makePackQuestion({
      packId: "music_film_arts",
      index,
      familyKey: `art:cr:${item.title}:${shift}`,
      subcategory: item.medium === "Nollywood & Cinema" ? "nollywood_cinema" : "afrobeats_music",
      difficulty: "easy",
      prompt: `Who created or directed "${item.title}" (${item.medium}, ${item.year})?`,
      correctAnswer: item.creator,
      distractors: [
        others[shift % others.length].creator,
        others[(shift + 1) % others.length].creator,
        others[(shift + 2) % others.length].creator,
      ],
      explanation: `${item.creator} created "${item.title}" (${item.year}). ${item.note}`,
    });
  }

  if (bucket === 1) {
    return makePackQuestion({
      packId: "music_film_arts",
      index,
      familyKey: `art:desc:${item.title}:${shift}`,
      subcategory: "awards_instruments",
      difficulty: "medium",
      prompt: `Which acclaimed work by ${item.creator} fits this note: "${item.note}"?`,
      correctAnswer: item.title,
      distractors: [
        others[shift % others.length].title,
        others[(shift + 1) % others.length].title,
        others[(shift + 2) % others.length].title,
      ],
      explanation: `"${item.title}" (${item.year}) by ${item.creator}: ${item.note}`,
    });
  }

  return makePackQuestion({
    packId: "music_film_arts",
    index,
    familyKey: `art:yr:${item.title}:${shift}`,
    subcategory: "fine_arts_architecture",
    difficulty: "hard",
    prompt: `In what year was "${item.title}" by ${item.creator} released or created?`,
    correctAnswer: String(item.year),
    distractors: [
      String(item.year - 4),
      String(item.year + 3),
      String(item.year + 7),
    ],
    explanation: `"${item.title}" dates to ${item.year} — ${item.note}`,
  });
}

/**
 * Generates any of the 15,000 Law, Governance & Civics questions (0..14,999).
 */
export function generateLawCivicsQuestion(index: number): CanonicalPackQuestion {
  if (index >= 15_000) return generateSharedWorldKnowledgeQuestion("law_civics", index - 15_000);
  const bucket = index % 3;
  const k = Math.floor(index / 3);
  const n = INSTITUTIONS.length;
  const inst = INSTITUTIONS[k % n];
  const others = INSTITUTIONS.filter((x) => x.acronym !== inst.acronym);
  const shift = Math.floor(k / n) % Math.max(1, others.length - 2);

  if (bucket === 0) {
    return makePackQuestion({
      packId: "law_civics",
      index,
      familyKey: `law:man:${inst.acronym}:${shift}`,
      subcategory: inst.scope === "Nigeria" ? "nigerian_institutions" : "international_bodies",
      difficulty: "easy",
      prompt: `Which institution (${inst.scope}) has the core mandate: "${inst.mandate}"?`,
      correctAnswer: `${inst.acronym} — ${inst.fullName}`,
      distractors: [
        `${others[shift % others.length].acronym} — ${others[shift % others.length].fullName}`,
        `${others[(shift + 1) % others.length].acronym} — ${others[(shift + 1) % others.length].fullName}`,
        `${others[(shift + 2) % others.length].acronym} — ${others[(shift + 2) % others.length].fullName}`,
      ],
      explanation: `${inst.fullName} (${inst.acronym}), headquartered in ${inst.headquarters}, handles ${inst.mandate.toLowerCase()}.`,
    });
  }

  if (bucket === 1) {
    const hqOthers = INSTITUTIONS.filter((x) => x.headquarters !== inst.headquarters);
    const hqShift = Math.floor(k / n) % Math.max(1, hqOthers.length - 2);
    return makePackQuestion({
      packId: "law_civics",
      index,
      familyKey: `law:hq:${inst.acronym}:${hqShift}`,
      subcategory: "international_bodies",
      difficulty: "medium",
      prompt: `In which city is the headquarters of ${inst.fullName} (${inst.acronym}) located?`,
      correctAnswer: inst.headquarters,
      distractors: [
        hqOthers[hqShift % hqOthers.length].headquarters,
        hqOthers[(hqShift + 1) % hqOthers.length].headquarters,
        hqOthers[(hqShift + 2) % hqOthers.length].headquarters,
      ],
      explanation: `${inst.fullName} (${inst.acronym}) is headquartered in ${inst.headquarters}.`,
    });
  }

  // Constitutional & legislative math / representation facts
  const states = 36;
  const senatorsPerState = 3;
  const fctSenators = 1;
  const totalSenators = states * senatorsPerState + fctSenators;
  const sub = k % 3;
  if (sub === 0) {
    return makePackQuestion({
      packId: "law_civics",
      index,
      familyKey: `law:sen:${Math.floor(k / 3) % 10}`,
      subcategory: "constitutional_civics",
      difficulty: "easy",
      prompt: `Under the 1999 Constitution of Nigeria, how many total Senators sit in the Nigerian Senate (3 per state across 36 states + 1 for the FCT)?`,
      correctAnswer: `${totalSenators} Senators`,
      distractors: ["108 Senators", "110 Senators", "72 Senators"],
      explanation: `36 states × 3 Senators + 1 FCT Senator = 109 Senators in the upper chamber of the National Assembly.`,
    });
  }
  const seatCount = 60 + (k % 180) * 2;
  const majority = Math.floor(seatCount / 2) + 1;
  return makePackQuestion({
    packId: "law_civics",
    index,
    familyKey: `law:maj:${seatCount}`,
    subcategory: "constitutional_civics",
    difficulty: "medium",
    prompt: `In a legislative chamber with ${seatCount} voting members, what is the minimum number of votes required for an absolute simple majority (>50%)?`,
    correctAnswer: `${majority} votes`,
    distractors: buildNumericDistractors(majority, `lw2:${index}`, { nonNegative: true, suffix: " votes", step: 1 }),
    explanation: `Half of ${seatCount} is ${seatCount / 2}; an absolute majority requires strictly more than half, i.e. ${majority} votes.`,
  });
}

/**
 * Generates any of the 4,500 TRC & Creator Show Trivia questions (0..4,499).
 */
export function generateClanTriviaQuestion(index: number): CanonicalPackQuestion {
  const bucket = index % 3;
  const k = Math.floor(index / 3);

  if (bucket === 0) {
    const item = CLAN_CURATED_FACTS[k % CLAN_CURATED_FACTS.length];
    return makePackQuestion({
      packId: "clan_trivia",
      index,
      familyKey: `trc:cur:${k % CLAN_CURATED_FACTS.length}`,
      subcategory: item.subcategory,
      difficulty: item.difficulty,
      prompt: item.prompt,
      correctAnswer: item.answer,
      distractors: item.distractors,
      explanation: item.explanation,
      source: "The Remnant Clan Official Guide",
    });
  }

  if (bucket === 1) {
    // Live CHASE scoring strategy scenario puzzles!
    const correctQs = 1 + (k % 7);
    const catches = Math.floor(k / 7) % 5;
    const caughtCount = Math.floor(k / 35) % 4;
    const misdirections = Math.floor(k / 140) % 4;
    const total = correctQs * 2 + catches * 6 - caughtCount * 2 + misdirections;
    return makePackQuestion({
      packId: "clan_trivia",
      index,
      familyKey: `trc:chase:${correctQs}:${catches}:${caughtCount}:${misdirections}`,
      subcategory: "chase_strategy",
      difficulty: "medium",
      prompt: `In TRC CHASE (+2 normal correct, +6 chaser capture, -2 hot-seat caught, +1 misdirection), what is a player's stage score with ${correctQs} correct answers, ${catches} chaser capture${catches === 1 ? "" : "s"}, caught ${caughtCount} time${caughtCount === 1 ? "" : "s"}, and ${misdirections} misdirection bonus${misdirections === 1 ? "" : "es"}?`,
      correctAnswer: `${total} pts`,
      distractors: buildNumericDistractors(total, `cl1:${index}`, { suffix: " pts", step: 2 }),
      explanation: `Score = (${correctQs} × 2) + (${catches} × 6) − (${caughtCount} × 2) + ${misdirections} = ${total} pts.`,
      source: "TRC CHASE Official Rulebook",
    });
  }

  // TRC DM Access Score = PLAYER_LEVEL + 5 * GIFTER_TIER scenarios
  const playerLevel = k % 71; // 0..70
  const gifterTier = Math.floor(k / 71) % 7; // 0..6
  const score = playerLevel + 5 * gifterTier;
  return makePackQuestion({
    packId: "clan_trivia",
    index,
    familyKey: `trc:dm:${playerLevel}:${gifterTier}`,
    subcategory: "clan_hq",
    difficulty: "easy",
    prompt: `A TRC member has Player Level ${playerLevel} and Gifter Tier ${gifterTier}. Using DM_ACCESS_SCORE = PLAYER_LEVEL + (5 × GIFTER_TIER), what is their DM Access Score?`,
    correctAnswer: String(score),
    distractors: buildNumericDistractors(score, `cl2:${index}`, { nonNegative: true, step: 3 }),
    explanation: `DM_ACCESS_SCORE = ${playerLevel} + (5 × ${gifterTier}) = ${playerLevel} + ${5 * gifterTier} = ${score}.`,
    source: "TRC Progression & Safety Specification",
  });
}
