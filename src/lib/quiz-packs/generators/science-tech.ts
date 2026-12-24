import {
  buildNumericDistractors,
  makePackQuestion,
} from "@/lib/quiz-packs/prng";
import { COMPOUNDS, ELEMENTS } from "@/lib/quiz-packs/data/chemistry-elements";
import {
  CODON_FACTS,
  HORMONE_FACTS,
  ORGAN_FACTS,
  PLANET_FACTS,
  SI_UNITS,
  SPACE_MISSIONS,
  VITAMIN_FACTS,
} from "@/lib/quiz-packs/data/biology-space-physics";
import {
  BIG_O_FACTS,
  HTTP_STATUSES,
  NETWORK_PORTS,
} from "@/lib/quiz-packs/data/computing-english";
import type { CanonicalPackQuestion } from "@/lib/quiz-packs/types";
import { generateSharedWorldKnowledgeQuestion } from "@/lib/quiz-packs/generators/shared-world-knowledge";

/**
 * Generates any of the 40,000 Chemistry & Periodic Table questions (0..39,999).
 */
export function generateChemistryQuestion(index: number): CanonicalPackQuestion {
  if (index >= 40_000) return generateSharedWorldKnowledgeQuestion("science_chemistry", index - 40_000);
  const bucket = index % 5;
  const k = Math.floor(index / 5);

  switch (bucket) {
    case 0: {
      // Element symbol / atomic number / category across all 118 elements
      const el = ELEMENTS[k % ELEMENTS.length];
      const variant = Math.floor(k / ELEMENTS.length) % 3;
      const step = 1 + (Math.floor(k / (ELEMENTS.length * 3)) % 20);
      const d1 = ELEMENTS[(el.number + step) % ELEMENTS.length];
      const d2 = ELEMENTS[(el.number + step * 2 + 3) % ELEMENTS.length];
      const d3 = ELEMENTS[(el.number + step * 3 + 7) % ELEMENTS.length];
      if (variant === 0) {
        return makePackQuestion({
          packId: "science_chemistry",
          index,
          familyKey: `chem:sym:${el.number}:${step}`,
          subcategory: "symbols_numbers",
          difficulty: el.number <= 36 ? "easy" : el.number <= 86 ? "medium" : "hard",
          prompt: `What is the official chemical symbol for the element ${el.name} (atomic number ${el.number})?`,
          correctAnswer: el.symbol,
          distractors: [d1.symbol, d2.symbol, d3.symbol],
          explanation: `${el.name} has atomic number ${el.number} and chemical symbol ${el.symbol} (${el.category}).`,
        });
      }
      if (variant === 1) {
        return makePackQuestion({
          packId: "science_chemistry",
          index,
          familyKey: `chem:name:${el.number}:${step}`,
          subcategory: "periodic_table",
          difficulty: el.number <= 30 ? "easy" : "medium",
          prompt: `Which element on the Periodic Table is represented by the symbol '${el.symbol}'?`,
          correctAnswer: el.name,
          distractors: [d1.name, d2.name, d3.name],
          explanation: `Symbol ${el.symbol} stands for ${el.name}, located in Period ${el.period}, Group ${el.group}.`,
        });
      }
      return makePackQuestion({
        packId: "science_chemistry",
        index,
        familyKey: `chem:z:${el.number}:${step}`,
        subcategory: "symbols_numbers",
        difficulty: el.number <= 20 ? "easy" : "hard",
        prompt: `How many protons (atomic number Z) are in a neutral atom of ${el.name} (${el.symbol})?`,
        correctAnswer: String(el.number),
        distractors: buildNumericDistractors(el.number, `ch0:${index}`, { nonNegative: true, step: 1 }),
        explanation: `${el.name} (${el.symbol}) is element #${el.number}, meaning every neutral atom has ${el.number} protons and ${el.number} electrons.`,
      });
    }
    case 1: {
      // Pairwise element comparisons: higher atomic number or matching symbol pair (118 * 117 combinations)
      const i = k % ELEMENTS.length;
      const offset = 1 + (Math.floor(k / ELEMENTS.length) % (ELEMENTS.length - 1));
      const j = (i + offset) % ELEMENTS.length;
      const e1 = ELEMENTS[i];
      const e2 = ELEMENTS[j];
      const e3 = ELEMENTS[(j + 11) % ELEMENTS.length];
      const e4 = ELEMENTS[(j + 29) % ELEMENTS.length];
      const four = [e1, e2, e3, e4].filter((x, idx, arr) => arr.findIndex((y) => y.number === x.number) === idx);
      while (four.length < 4) {
        four.push(ELEMENTS[(four[four.length - 1].number + 5) % ELEMENTS.length]);
      }
      const heaviest = [...four].sort((a, b) => b.number - a.number)[0];
      const distractors = four.filter((x) => x.number !== heaviest.number).map((x) => `${x.name} (${x.symbol})`);
      return makePackQuestion({
        packId: "science_chemistry",
        index,
        familyKey: `chem:heavy:${four.map((x) => x.number).sort((a, b) => a - b).join("-")}`,
        subcategory: "periodic_table",
        difficulty: "medium",
        prompt: `Which of these four elements has the highest atomic number on the Periodic Table?`,
        correctAnswer: `${heaviest.name} (${heaviest.symbol})`,
        distractors,
        explanation: `${heaviest.name} has atomic number ${heaviest.number}, higher than ${four.filter((x) => x.number !== heaviest.number).map((x) => `${x.name} (${x.number})`).join(", ")}.`,
      });
    }
    case 2: {
      // Chemical compound molar mass / stoichiometry calculations
      const comp = COMPOUNDS[k % COMPOUNDS.length];
      const moles = 2 + (Math.floor(k / COMPOUNDS.length) % 250);
      const grams = Number((comp.molarMass * moles).toFixed(1));
      return makePackQuestion({
        packId: "science_chemistry",
        index,
        familyKey: `chem:mol:${comp.formula}:${moles}`,
        subcategory: "molar_mass",
        difficulty: moles > 15 ? "hard" : "medium",
        prompt: `Given the molar mass of ${comp.name} (${comp.formula}) is ${comp.molarMass} g/mol, what is the mass of ${moles} moles?`,
        correctAnswer: `${grams} g`,
        distractors: buildNumericDistractors(grams, `ch2:${index}`, {
          nonNegative: true,
          decimals: grams % 1 === 0 ? 0 : 1,
          suffix: " g",
          step: comp.molarMass,
        }),
        explanation: `Mass = moles × molar mass = ${moles} × ${comp.molarMass} = ${grams} g.`,
      });
    }
    case 3: {
      // Chemical compound formula & classification
      const comp = COMPOUNDS[k % COMPOUNDS.length];
      const shift = 1 + (Math.floor(k / COMPOUNDS.length) % (COMPOUNDS.length - 3));
      const d1 = COMPOUNDS[(k + shift) % COMPOUNDS.length];
      const d2 = COMPOUNDS[(k + shift + 1) % COMPOUNDS.length];
      const d3 = COMPOUNDS[(k + shift + 2) % COMPOUNDS.length];
      const askFormula = Math.floor(k / (COMPOUNDS.length * 4)) % 2 === 0;
      if (askFormula) {
        return makePackQuestion({
          packId: "science_chemistry",
          index,
          familyKey: `chem:cf:${comp.formula}:${shift}`,
          subcategory: "compounds_formulas",
          difficulty: "easy",
          prompt: `What is the chemical formula for ${comp.name}?`,
          correctAnswer: comp.formula,
          distractors: [d1.formula, d2.formula, d3.formula],
          explanation: `${comp.name} (${comp.formula}) is a ${comp.kind.toLowerCase()}. ${comp.use}`,
        });
      }
      return makePackQuestion({
        packId: "science_chemistry",
        index,
        familyKey: `chem:cn:${comp.formula}:${shift}`,
        subcategory: "compounds_formulas",
        difficulty: "easy",
        prompt: `Which chemical compound has the formula ${comp.formula}?`,
        correctAnswer: comp.name,
        distractors: [d1.name, d2.name, d3.name],
        explanation: `${comp.formula} is ${comp.name} (molar mass ${comp.molarMass} g/mol). ${comp.use}`,
      });
    }
    default: {
      // pH + pOH = 14 calculations (at 25°C)
      const phTenths = 5 + (k % 130); // 0.5 to 13.4
      const ph = Number((phTenths / 10).toFixed(1));
      const poh = Number((14 - ph).toFixed(1));
      const nature = ph < 7 ? "Acidic" : ph > 7 ? "Basic (Alkaline)" : "Neutral";
      if (Math.floor(k / 130) % 2 === 0) {
        return makePackQuestion({
          packId: "science_chemistry",
          index,
          familyKey: `chem:poh:${phTenths}`,
          subcategory: "acids_bases_ph",
          difficulty: "medium",
          prompt: `At 25°C, an aqueous solution has a pH of ${ph.toFixed(1)}. What is its pOH?`,
          correctAnswer: poh.toFixed(1),
          distractors: buildNumericDistractors(poh, `ch4:${index}`, { nonNegative: true, decimals: 1, step: 0.5 }),
          explanation: `At 25°C, pH + pOH = 14.0, so pOH = 14.0 − ${ph.toFixed(1)} = ${poh.toFixed(1)} (${nature}).`,
        });
      }
      return makePackQuestion({
        packId: "science_chemistry",
        index,
        familyKey: `chem:nat:${phTenths}`,
        subcategory: "acids_bases_ph",
        difficulty: "easy",
        prompt: `A solution measured at 25°C has pH ${ph.toFixed(1)}. How is this solution classified?`,
        correctAnswer: nature,
        distractors: ["Acidic", "Basic (Alkaline)", "Neutral", "Amphoteric metal"].filter((x) => x !== nature),
        explanation: `Solutions with pH < 7 are acidic, pH = 7 are neutral, and pH > 7 are basic (alkaline).`,
      });
    }
  }
}

/**
 * Generates any of the 36,000 Physics & Engineering questions (0..35,999).
 */
export function generatePhysicsQuestion(index: number): CanonicalPackQuestion {
  if (index >= 36_000) return generateSharedWorldKnowledgeQuestion("science_physics", index - 36_000);
  const bucket = index % 6;
  const k = Math.floor(index / 6);

  switch (bucket) {
    case 0: {
      // Kinematics v = u + at
      const u = 2 + (k % 25);
      const a = 2 + (Math.floor(k / 25) % 12);
      const t = 2 + (Math.floor(k / 300) % 15);
      const v = u + a * t;
      return makePackQuestion({
        packId: "science_physics",
        index,
        familyKey: `phy:kin:${u}:${a}:${t}`,
        subcategory: "kinematics_forces",
        difficulty: "easy",
        prompt: `An object starts at ${u} m/s and accelerates uniformly at ${a} m/s² for ${t} seconds. What is its final velocity?`,
        correctAnswer: `${v} m/s`,
        distractors: buildNumericDistractors(v, `ph0:${index}`, { nonNegative: true, suffix: " m/s", step: a }),
        explanation: `Using v = u + at: v = ${u} + (${a} × ${t}) = ${v} m/s.`,
      });
    }
    case 1: {
      // Ohm's law V = IR & Electrical Power P = VI
      const current = 1 + (k % 25);
      const resistance = 2 + (Math.floor(k / 25) % 40);
      const voltage = current * resistance;
      const askPower = Math.floor(k / 1000) % 2 === 1;
      if (!askPower) {
        return makePackQuestion({
          packId: "science_physics",
          index,
          familyKey: `phy:ohm:${current}:${resistance}`,
          subcategory: "electricity_circuits",
          difficulty: "easy",
          prompt: `A current of ${current} A flows through a ${resistance} Ω resistor. What is the voltage drop across it?`,
          correctAnswer: `${voltage} V`,
          distractors: buildNumericDistractors(voltage, `ph1a:${index}`, { nonNegative: true, suffix: " V", step: Math.max(2, current) }),
          explanation: `By Ohm's Law (V = I × R): V = ${current} A × ${resistance} Ω = ${voltage} V.`,
        });
      }
      const power = voltage * current;
      return makePackQuestion({
        packId: "science_physics",
        index,
        familyKey: `phy:pwr:${voltage}:${current}`,
        subcategory: "electricity_circuits",
        difficulty: "medium",
        prompt: `An appliance operates at ${voltage} V and draws ${current} A of current. What electrical power does it consume?`,
        correctAnswer: `${power} W`,
        distractors: buildNumericDistractors(power, `ph1b:${index}`, { nonNegative: true, suffix: " W", step: voltage }),
        explanation: `Electrical Power P = V × I = ${voltage} V × ${current} A = ${power} W.`,
      });
    }
    case 2: {
      // Kinetic Energy KE = 0.5 * m * v^2 & Potential Energy PE = mgh
      if (k % 2 === 0) {
        const mass = (1 + (Math.floor(k / 2) % 30)) * 2;
        const speed = 2 + (Math.floor(k / 60) % 25);
        const ke = 0.5 * mass * speed * speed;
        return makePackQuestion({
          packId: "science_physics",
          index,
          familyKey: `phy:ke:${mass}:${speed}`,
          subcategory: "energy_power",
          difficulty: "medium",
          prompt: `Calculate the kinetic energy of a ${mass} kg object moving at ${speed} m/s.`,
          correctAnswer: `${ke.toLocaleString("en-US")} J`,
          distractors: buildNumericDistractors(ke, `ph2a:${index}`, { nonNegative: true, step: mass * speed }).map((n) => `${Number(n).toLocaleString("en-US")} J`),
          explanation: `KE = ½mv² = 0.5 × ${mass} × ${speed}² = ${ke.toLocaleString("en-US")} J.`,
        });
      }
      const mass = 2 + (Math.floor(k / 2) % 45);
      const height = 3 + (Math.floor(k / 90) % 40);
      const pe = mass * 10 * height;
      return makePackQuestion({
        packId: "science_physics",
        index,
        familyKey: `phy:pe:${mass}:${height}`,
        subcategory: "energy_power",
        difficulty: "easy",
        prompt: `Using g = 10 m/s², what is the gravitational potential energy of a ${mass} kg load raised ${height} m above ground?`,
        correctAnswer: `${pe.toLocaleString("en-US")} J`,
        distractors: buildNumericDistractors(pe, `ph2b:${index}`, { nonNegative: true, step: mass * 10 }).map((n) => `${Number(n).toLocaleString("en-US")} J`),
        explanation: `PE = mgh = ${mass} × 10 × ${height} = ${pe.toLocaleString("en-US")} J.`,
      });
    }
    case 3: {
      // Wave equation v = f * lambda
      const freq = 5 + (k % 60) * 5;
      const wavelength = 2 + (Math.floor(k / 60) % 35);
      const speed = freq * wavelength;
      return makePackQuestion({
        packId: "science_physics",
        index,
        familyKey: `phy:wave:${freq}:${wavelength}`,
        subcategory: "waves_optics",
        difficulty: "medium",
        prompt: `A wave has a frequency of ${freq} Hz and a wavelength of ${wavelength} m. What is its wave speed?`,
        correctAnswer: `${speed.toLocaleString("en-US")} m/s`,
        distractors: buildNumericDistractors(speed, `ph3:${index}`, { nonNegative: true, step: freq }).map((n) => `${Number(n).toLocaleString("en-US")} m/s`),
        explanation: `Wave speed v = f × λ = ${freq} Hz × ${wavelength} m = ${speed.toLocaleString("en-US")} m/s.`,
      });
    }
    case 4: {
      // Temperature conversions: Celsius <-> Fahrenheit & Kelvin
      const c = -40 + (k % 240) * 5; // multiples of 5 give exact integer Fahrenheit!
      if (Math.floor(k / 240) % 2 === 0) {
        const f = (c * 9) / 5 + 32;
        return makePackQuestion({
          packId: "science_physics",
          index,
          familyKey: `phy:cf:${c}`,
          subcategory: "thermodynamics_units",
          difficulty: "medium",
          prompt: `Convert ${c}°C to degrees Fahrenheit (°F).`,
          correctAnswer: `${f}°F`,
          distractors: buildNumericDistractors(f, `ph4a:${index}`, { suffix: "°F", step: 9 }),
          explanation: `°F = (°C × 9/5) + 32 = (${c} × 9/5) + 32 = ${f}°F.`,
        });
      }
      const kelvin = Number((c + 273.15).toFixed(2));
      return makePackQuestion({
        packId: "science_physics",
        index,
        familyKey: `phy:ck:${c}`,
        subcategory: "thermodynamics_units",
        difficulty: "easy",
        prompt: `Convert ${c}°C to Kelvin (K), using K = °C + 273.15.`,
        correctAnswer: `${kelvin} K`,
        distractors: buildNumericDistractors(kelvin, `ph4b:${index}`, { nonNegative: true, decimals: 2, suffix: " K", step: 10 }),
        explanation: `K = ${c} + 273.15 = ${kelvin} K.`,
      });
    }
    default: {
      // SI units & Newton's 2nd law F = ma
      if (k % 4 === 0) {
        const item = SI_UNITS[Math.floor(k / 4) % SI_UNITS.length];
        const others = SI_UNITS.filter((x) => x.unit !== item.unit);
        const shift = Math.floor(k / (4 * SI_UNITS.length)) % (others.length - 2);
        return makePackQuestion({
          packId: "science_physics",
          index,
          familyKey: `phy:si:${item.quantity}:${shift}`,
          subcategory: "thermodynamics_units",
          difficulty: "easy",
          prompt: `What is the standard SI unit used to measure ${item.quantity}?`,
          correctAnswer: `${item.unit} (${item.symbol})`,
          distractors: [
            `${others[shift].unit} (${others[shift].symbol})`,
            `${others[(shift + 1) % others.length].unit} (${others[(shift + 1) % others.length].symbol})`,
            `${others[(shift + 2) % others.length].unit} (${others[(shift + 2) % others.length].symbol})`,
          ],
          explanation: `${item.quantity} is measured in ${item.unit} (${item.symbol}), equivalent to ${item.formula}.`,
        });
      }
      const m = 3 + (k % 85);
      const a = 2 + (Math.floor(k / 85) % 25);
      const f = m * a;
      return makePackQuestion({
        packId: "science_physics",
        index,
        familyKey: `phy:fma:${m}:${a}`,
        subcategory: "kinematics_forces",
        difficulty: "easy",
        prompt: `What net force is required to accelerate a ${m} kg mass at ${a} m/s²?`,
        correctAnswer: `${f} N`,
        distractors: buildNumericDistractors(f, `ph5:${index}`, { nonNegative: true, suffix: " N", step: m }),
        explanation: `By Newton's Second Law (F = ma): F = ${m} kg × ${a} m/s² = ${f} N.`,
      });
    }
  }
}

/**
 * Generates any of the 24,000 Biology, Medicine & Health questions (0..23,999).
 */
export function generateBiologyQuestion(index: number): CanonicalPackQuestion {
  if (index >= 24_000) return generateSharedWorldKnowledgeQuestion("science_biology", index - 24_000);
  const bucket = index % 4;
  const k = Math.floor(index / 4);

  switch (bucket) {
    case 0: {
      // Organs & body systems
      const item = ORGAN_FACTS[k % ORGAN_FACTS.length];
      const variant = Math.floor(k / ORGAN_FACTS.length) % 2;
      const shift = Math.floor(k / (ORGAN_FACTS.length * 2)) % (ORGAN_FACTS.length - 4);
      const others = ORGAN_FACTS.filter((x) => x.organ !== item.organ);
      if (variant === 0) {
        return makePackQuestion({
          packId: "science_biology",
          index,
          familyKey: `bio:org:${item.organ}:${shift}`,
          subcategory: "human_anatomy",
          difficulty: "easy",
          prompt: `Which human body structure primarily performs this role: "${item.primaryRole}"?`,
          correctAnswer: item.organ,
          distractors: [
            others[shift % others.length].organ,
            others[(shift + 3) % others.length].organ,
            others[(shift + 7) % others.length].organ,
          ],
          explanation: `The ${item.organ} (${item.system} system): ${item.primaryRole}.`,
        });
      }
      const allSystems = Array.from(new Set(ORGAN_FACTS.map((x) => x.system))).filter((s) => s !== item.system);
      return makePackQuestion({
        packId: "science_biology",
        index,
        familyKey: `bio:sys:${item.organ}:${shift}`,
        subcategory: "human_anatomy",
        difficulty: "easy",
        prompt: `To which major human body system does the ${item.organ} primarily belong?`,
        correctAnswer: `${item.system} system`,
        distractors: [
          `${allSystems[shift % allSystems.length]} system`,
          `${allSystems[(shift + 1) % allSystems.length]} system`,
          `${allSystems[(shift + 2) % allSystems.length]} system`,
        ],
        explanation: `The ${item.organ} is part of the ${item.system} system — ${item.primaryRole}.`,
      });
    }
    case 1: {
      // Vitamins, minerals & deficiencies + Hormones
      if (k % 2 === 0) {
        const idx = Math.floor(k / 2);
        const item = VITAMIN_FACTS[idx % VITAMIN_FACTS.length];
        const others = VITAMIN_FACTS.filter((x) => x.vitamin !== item.vitamin);
        const shift = Math.floor(idx / VITAMIN_FACTS.length) % (others.length - 2);
        return makePackQuestion({
          packId: "science_biology",
          index,
          familyKey: `bio:vit:${item.vitamin}:${shift}`,
          subcategory: "hormones_vitamins",
          difficulty: "medium",
          prompt: `A severe deficiency of which nutrient causes ${item.deficiency}?`,
          correctAnswer: `${item.vitamin} (${item.chemicalName})`,
          distractors: [
            `${others[shift].vitamin} (${others[shift].chemicalName})`,
            `${others[(shift + 1) % others.length].vitamin} (${others[(shift + 1) % others.length].chemicalName})`,
            `${others[(shift + 2) % others.length].vitamin} (${others[(shift + 2) % others.length].chemicalName})`,
          ],
          explanation: `${item.vitamin} (${item.chemicalName}) prevents ${item.deficiency}. Dietary sources include ${item.source}.`,
        });
      }
      const idx = Math.floor(k / 2);
      const item = HORMONE_FACTS[idx % HORMONE_FACTS.length];
      const others = HORMONE_FACTS.filter((x) => x.hormone !== item.hormone);
      const shift = Math.floor(idx / HORMONE_FACTS.length) % (others.length - 2);
      return makePackQuestion({
        packId: "science_biology",
        index,
        familyKey: `bio:hor:${item.hormone}:${shift}`,
        subcategory: "hormones_vitamins",
        difficulty: "medium",
        prompt: `Which hormone secreted by the ${item.gland} performs this function: "${item.function}"?`,
        correctAnswer: item.hormone,
        distractors: [
          others[shift].hormone,
          others[(shift + 1) % others.length].hormone,
          others[(shift + 2) % others.length].hormone,
        ],
        explanation: `${item.hormone} is released by the ${item.gland} and ${item.function.toLowerCase()}.`,
      });
    }
    case 2: {
      // DNA transcription (A->U, T->A, C->G, G->C) — 4^6 = 4,096 distinct verified 6-base sequences!
      const bases = ["A", "T", "C", "G"] as const;
      const toRna: Record<string, string> = { A: "U", T: "A", C: "G", G: "C" };
      const code = k % 4096;
      let dna = "";
      let rna = "";
      let rem = code;
      for (let i = 0; i < 6; i += 1) {
        const b = bases[rem % 4];
        rem = Math.floor(rem / 4);
        dna += b;
        rna += toRna[b];
      }
      const wrong1 = rna.replace(/U/g, "T") === rna ? `${rna.slice(0, 5)}${rna[5] === "A" ? "G" : "A"}` : rna.replace(/U/g, "T");
      const wrong2 = dna.split("").reverse().join("").replace(/T/g, "U");
      const wrong3 = `${rna[0] === "G" ? "C" : "G"}${rna.slice(1)}`;
      return makePackQuestion({
        packId: "science_biology",
        index,
        familyKey: `bio:dna:${dna}`,
        subcategory: "blood_genetics",
        difficulty: "hard",
        prompt: `During transcription, what complementary mRNA sequence is built from the DNA template strand 3'-${dna}-5'?`,
        correctAnswer: `5'-${rna}-3'`,
        distractors: [`5'-${wrong1}-3'`, `5'-${wrong2}-3'`, `5'-${wrong3}-3'`],
        explanation: `In RNA transcription, DNA pairs A→U, T→A, C→G, and G→C, yielding 5'-${rna}-3'.`,
      });
    }
    default: {
      // Genetic code RNA codons -> amino acids
      const item = CODON_FACTS[k % CODON_FACTS.length];
      const others = CODON_FACTS.filter((x) => x.aminoAcid !== item.aminoAcid);
      const shift = Math.floor(k / CODON_FACTS.length) % (others.length - 2);
      return makePackQuestion({
        packId: "science_biology",
        index,
        familyKey: `bio:codon:${item.rna}:${shift}`,
        subcategory: "blood_genetics",
        difficulty: item.rna === "AUG" ? "easy" : "hard",
        prompt: `In the standard genetic code, what does the mRNA codon '${item.rna}' specify during protein translation?`,
        correctAnswer: item.aminoAcid,
        distractors: [
          others[shift].aminoAcid,
          others[(shift + 1) % others.length].aminoAcid,
          others[(shift + 2) % others.length].aminoAcid,
        ],
        explanation: `mRNA codon ${item.rna} encodes ${item.aminoAcid} (${item.code3}).`,
      });
    }
  }
}

/**
 * Generates any of the 18,000 Astronomy & Space Exploration questions (0..17,999).
 */
export function generateAstronomyQuestion(index: number): CanonicalPackQuestion {
  if (index >= 18_000) return generateSharedWorldKnowledgeQuestion("astronomy_space", index - 18_000);
  const bucket = index % 3;
  const k = Math.floor(index / 3);

  if (bucket === 0) {
    // Weight on planets W = m * g across planets & masses
    const planet = PLANET_FACTS[k % PLANET_FACTS.length];
    const mass = 10 + (Math.floor(k / PLANET_FACTS.length) % 250) * 2;
    const weight = Number((mass * planet.gravity).toFixed(1));
    return makePackQuestion({
      packId: "astronomy_space",
      index,
      familyKey: `astro:w:${planet.name}:${mass}`,
      subcategory: "astrophysics",
      difficulty: "medium",
      prompt: `On ${planet.name} (surface gravity ≈ ${planet.gravity} m/s²), approximately how much does a ${mass} kg astronaut + suit weigh?`,
      correctAnswer: `${weight} N`,
      distractors: buildNumericDistractors(weight, `as0:${index}`, {
        nonNegative: true,
        decimals: weight % 1 === 0 ? 0 : 1,
        suffix: " N",
        step: Math.max(10, Math.round(mass * 1.2)),
      }),
      explanation: `Weight W = m × g = ${mass} kg × ${planet.gravity} m/s² = ${weight} N on ${planet.name}.`,
    });
  }

  if (bucket === 1) {
    // Solar system planet ordering, classification & highlights
    const planet = PLANET_FACTS[k % PLANET_FACTS.length];
    const others = PLANET_FACTS.filter((p) => p.name !== planet.name);
    const shift = Math.floor(k / PLANET_FACTS.length) % (others.length - 2);
    const variant = Math.floor(k / (PLANET_FACTS.length * 4)) % 2;
    if (variant === 0) {
      return makePackQuestion({
        packId: "astronomy_space",
        index,
        familyKey: `astro:p:${planet.name}:${shift}`,
        subcategory: "solar_system",
        difficulty: "easy",
        prompt: `Which Solar System planet (orbit #${planet.orderFromSun} from the Sun) matches this description: "${planet.highlight}"?`,
        correctAnswer: planet.name,
        distractors: [
          others[shift].name,
          others[(shift + 1) % others.length].name,
          others[(shift + 2) % others.length].name,
        ],
        explanation: `${planet.name} is the #${planet.orderFromSun} planet (${planet.kind}, ${planet.moonsLabel}).`,
      });
    }
    const mission = SPACE_MISSIONS[k % SPACE_MISSIONS.length];
    const mOthers = SPACE_MISSIONS.filter((m) => m.mission !== mission.mission);
    const mShift = Math.floor(k / SPACE_MISSIONS.length) % (mOthers.length - 2);
    return makePackQuestion({
      packId: "astronomy_space",
      index,
      familyKey: `astro:m:${mission.mission}:${mShift}`,
      subcategory: "space_missions",
      difficulty: "medium",
      prompt: `Which landmark ${mission.year} space mission achieved this milestone: "${mission.achievement}"?`,
      correctAnswer: mission.mission,
      distractors: [
        mOthers[mShift].mission,
        mOthers[(mShift + 1) % mOthers.length].mission,
        mOthers[(mShift + 2) % mOthers.length].mission,
      ],
      explanation: `${mission.mission} (${mission.year}, ${mission.agency}): ${mission.achievement}.`,
    });
  }

  // Light travel distance calculations (c ≈ 300,000 km/s)
  const seconds = 2 + (k % 3000);
  const km = seconds * 300_000;
  return makePackQuestion({
    packId: "astronomy_space",
    index,
    familyKey: `astro:light:${seconds}`,
    subcategory: "astrophysics",
    difficulty: seconds > 60 ? "hard" : "medium",
    prompt: `Using c ≈ 300,000 km/s, how far does a beam of light travel in vacuum during ${seconds} seconds?`,
    correctAnswer: `${km.toLocaleString("en-US")} km`,
    distractors: buildNumericDistractors(km, `as2:${index}`, { nonNegative: true, step: 300_000 }).map((n) => `${Number(n).toLocaleString("en-US")} km`),
    explanation: `Distance = c × t = 300,000 km/s × ${seconds} s = ${km.toLocaleString("en-US")} km.`,
  });
}

/**
 * Generates any of the 44,000 Computing, Coding & Cybersecurity questions (0..43,999).
 */
export function generateComputingQuestion(index: number): CanonicalPackQuestion {
  if (index >= 44_000) return generateSharedWorldKnowledgeQuestion("computing_tech", index - 44_000);
  const bucket = index % 6;
  const k = Math.floor(index / 6);

  switch (bucket) {
    case 0: {
      // Binary <-> Decimal (1..1023)
      const val = 5 + (k % 1018);
      const bin = val.toString(2);
      const askDec = Math.floor(k / 1018) % 2 === 0;
      if (askDec) {
        return makePackQuestion({
          packId: "computing_tech",
          index,
          familyKey: `cs:b2d:${val}`,
          subcategory: "binary_hex_bitwise",
          difficulty: val <= 63 ? "easy" : val <= 255 ? "medium" : "hard",
          prompt: `What is the decimal (base-10) value of the binary number ${bin}₂?`,
          correctAnswer: String(val),
          distractors: buildNumericDistractors(val, `cs0a:${index}`, { nonNegative: true, step: 2 }),
          explanation: `Binary ${bin}₂ equals ${val} in base-10.`,
        });
      }
      const d1 = (val + 1).toString(2);
      const d2 = (val + 2).toString(2);
      const d3 = Math.max(1, val - 2).toString(2);
      return makePackQuestion({
        packId: "computing_tech",
        index,
        familyKey: `cs:d2b:${val}`,
        subcategory: "binary_hex_bitwise",
        difficulty: val <= 63 ? "easy" : "medium",
        prompt: `Convert the decimal integer ${val} to binary (base-2).`,
        correctAnswer: `${bin}₂`,
        distractors: [`${d1}₂`, `${d2}₂`, `${d3}₂`],
        explanation: `${val} in base-2 is ${bin}₂.`,
      });
    }
    case 1: {
      // Hexadecimal <-> Decimal (16..4095)
      const val = 16 + (k % 4080);
      const hex = val.toString(16).toUpperCase();
      return makePackQuestion({
        packId: "computing_tech",
        index,
        familyKey: `cs:h2d:${val}`,
        subcategory: "binary_hex_bitwise",
        difficulty: val <= 255 ? "medium" : "hard",
        prompt: `Convert the hexadecimal value 0x${hex} to decimal (base-10).`,
        correctAnswer: String(val),
        distractors: buildNumericDistractors(val, `cs1:${index}`, { nonNegative: true, step: 16 }),
        explanation: `0x${hex} in base-16 converts to ${val} in base-10.`,
      });
    }
    case 2: {
      // Bitwise AND / OR / XOR
      const a = 3 + (k % 61);
      const b = 5 + (Math.floor(k / 61) % 59);
      const opIdx = Math.floor(k / 3599) % 3;
      const op = opIdx === 0 ? "&" : opIdx === 1 ? "|" : "^";
      const opName = opIdx === 0 ? "AND" : opIdx === 1 ? "OR" : "XOR";
      const res = opIdx === 0 ? a & b : opIdx === 1 ? a | b : a ^ b;
      return makePackQuestion({
        packId: "computing_tech",
        index,
        familyKey: `cs:bit:${opName}:${a}:${b}`,
        subcategory: "binary_hex_bitwise",
        difficulty: "hard",
        prompt: `Evaluate the bitwise ${opName} expression: ${a} ${op} ${b}`,
        correctAnswer: String(res),
        distractors: buildNumericDistractors(res, `cs2:${index}`, { nonNegative: true, step: 1 }),
        explanation: `${a} (${a.toString(2)}₂) ${op} ${b} (${b.toString(2)}₂) = ${res} (${res.toString(2)}₂).`,
      });
    }
    case 3: {
      // Data storage conversions (bits/bytes/KB/MB/GB binary or decimal)
      const sub = k % 2;
      if (sub === 0) {
        const bytes = 4 + (Math.floor(k / 2) % 256);
        const bits = bytes * 8;
        return makePackQuestion({
          packId: "computing_tech",
          index,
          familyKey: `cs:bits:${bytes}`,
          subcategory: "binary_hex_bitwise",
          difficulty: "easy",
          prompt: `How many bits are contained in ${bytes} bytes?`,
          correctAnswer: `${bits} bits`,
          distractors: buildNumericDistractors(bits, `cs3a:${index}`, { nonNegative: true, suffix: " bits", step: 8 }),
          explanation: `1 byte = 8 bits, so ${bytes} × 8 = ${bits} bits.`,
        });
      }
      const prefix = 24 + (Math.floor(k / 2) % 7); // /24 to /30
      const hostBits = 32 - prefix;
      const usable = Math.pow(2, hostBits) - 2;
      return makePackQuestion({
        packId: "computing_tech",
        index,
        familyKey: `cs:cidr:${prefix}:${Math.floor(k / 14)}`,
        subcategory: "networking_ports_http",
        difficulty: "hard",
        prompt: `How many usable host IPv4 addresses are available inside a /${prefix} CIDR subnet?`,
        correctAnswer: `${usable} hosts`,
        distractors: [
          `${usable + 2} hosts`,
          `${Math.max(1, Math.floor(usable / 2))} hosts`,
          `${usable * 2 + 2} hosts`,
        ],
        explanation: `A /${prefix} subnet leaves ${hostBits} host bits: 2^${hostBits} − 2 (network & broadcast) = ${usable} usable hosts.`,
      });
    }
    case 4: {
      // TCP/UDP ports & HTTP Status Codes
      if (k % 2 === 0) {
        const idx = Math.floor(k / 2);
        const p = NETWORK_PORTS[idx % NETWORK_PORTS.length];
        const others = NETWORK_PORTS.filter((x) => x.port !== p.port);
        const shift = Math.floor(idx / NETWORK_PORTS.length) % (others.length - 2);
        return makePackQuestion({
          packId: "computing_tech",
          index,
          familyKey: `cs:port:${p.port}:${shift}`,
          subcategory: "networking_ports_http",
          difficulty: "medium",
          prompt: `Which well-known network port is the default for ${p.protocol} (${p.transport})?`,
          correctAnswer: `Port ${p.port}`,
          distractors: [
            `Port ${others[shift].port}`,
            `Port ${others[(shift + 1) % others.length].port}`,
            `Port ${others[(shift + 2) % others.length].port}`,
          ],
          explanation: `${p.protocol} uses ${p.transport} port ${p.port} — ${p.purpose}.`,
        });
      }
      const idx = Math.floor(k / 2);
      const h = HTTP_STATUSES[idx % HTTP_STATUSES.length];
      const others = HTTP_STATUSES.filter((x) => x.code !== h.code);
      const shift = Math.floor(idx / HTTP_STATUSES.length) % (others.length - 2);
      return makePackQuestion({
        packId: "computing_tech",
        index,
        familyKey: `cs:http:${h.code}:${shift}`,
        subcategory: "networking_ports_http",
        difficulty: "easy",
        prompt: `What does HTTP status code ${h.code} signify?`,
        correctAnswer: `${h.phrase} — ${h.meaning}`,
        distractors: [
          `${others[shift].phrase} — ${others[shift].meaning}`,
          `${others[(shift + 1) % others.length].phrase} — ${others[(shift + 1) % others.length].meaning}`,
          `${others[(shift + 2) % others.length].phrase} — ${others[(shift + 2) % others.length].meaning}`,
        ],
        explanation: `HTTP ${h.code} (${h.phrase}, ${h.category}): ${h.meaning}.`,
      });
    }
    default: {
      // Big-O algorithm time complexity
      const item = BIG_O_FACTS[k % BIG_O_FACTS.length];
      const allComplexities = Array.from(new Set(BIG_O_FACTS.map((x) => x.complexity))).filter(
        (c) => c !== item.complexity,
      );
      const shift = Math.floor(k / BIG_O_FACTS.length) % (allComplexities.length - 2);
      return makePackQuestion({
        packId: "computing_tech",
        index,
        familyKey: `cs:bigo:${item.algorithm}:${shift}`,
        subcategory: "algorithms_data_structures",
        difficulty: "medium",
        prompt: `What is the standard Big-O time complexity of: ${item.algorithm}?`,
        correctAnswer: item.complexity,
        distractors: [
          allComplexities[shift],
          allComplexities[(shift + 1) % allComplexities.length],
          allComplexities[(shift + 2) % allComplexities.length],
        ],
        explanation: `${item.algorithm} runs in ${item.complexity}. ${item.note}`,
      });
    }
  }
}
