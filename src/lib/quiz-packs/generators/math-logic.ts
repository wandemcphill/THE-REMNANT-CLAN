import {
  buildNumericDistractors,
  createSeededRng,
  makePackQuestion,
} from "@/lib/quiz-packs/prng";
import { INSTITUTIONS } from "@/lib/quiz-packs/data/sports-arts-finance-law-gk";
import type { CanonicalPackQuestion } from "@/lib/quiz-packs/types";
import { generateSharedWorldKnowledgeQuestion } from "@/lib/quiz-packs/generators/shared-world-knowledge";

function gcd(a: number, b: number): number {
  let x = Math.abs(a);
  let y = Math.abs(b);
  while (y !== 0) {
    const t = x % y;
    x = y;
    y = t;
  }
  return x;
}

const PYTHAGOREAN_TRIPLES: readonly [number, number, number][] = [
  [3, 4, 5],
  [5, 12, 13],
  [8, 15, 17],
  [7, 24, 25],
  [9, 40, 41],
  [20, 21, 29],
  [12, 35, 37],
  [11, 60, 61],
];

const DAYS_OF_WEEK = [
  "Sunday",
  "Monday",
  "Tuesday",
  "Wednesday",
  "Thursday",
  "Friday",
  "Saturday",
] as const;

/**
 * Generates any of the 90,000 addressable Mathematics & Quantitative questions (0..89,999).
 */
export function generateMathQuestion(index: number): CanonicalPackQuestion {
  if (index >= 90_000) return generateSharedWorldKnowledgeQuestion("mathematics", index - 90_000);
  const bucket = index % 9;
  const k = Math.floor(index / 9); // 0..9,999
  const rng = createSeededRng(`math:${index}`);

  switch (bucket) {
    case 0: {
      // Multi-step arithmetic & order of operations (easy)
      const a = 12 + (k % 88);
      const b = 3 + (Math.floor(k / 88) % 19);
      const c = 4 + (Math.floor(k / 1672) % 25);
      const opAdd = k % 2 === 0;
      const answer = opAdd ? a + b * c : a * c + b;
      const prompt = opAdd
        ? `Evaluate using order of operations: ${a} + ${b} × ${c}`
        : `Evaluate using order of operations: ${a} × ${c} + ${b}`;
      return makePackQuestion({
        packId: "mathematics",
        index,
        familyKey: `arith:${opAdd ? 1 : 0}:${a}:${b}:${c}`,
        subcategory: "arithmetic_percentages",
        difficulty: "easy",
        prompt,
        correctAnswer: String(answer),
        distractors: buildNumericDistractors(answer, `m0:${index}`, { nonNegative: true, step: Math.max(2, b) }),
        explanation: opAdd
          ? `Multiply first: ${b} × ${c} = ${b * c}, then add ${a} to get ${answer}.`
          : `Multiply first: ${a} × ${c} = ${a * c}, then add ${b} to get ${answer}.`,
      });
    }
    case 1: {
      // Exact percentage & discount problems (easy/medium)
      const pctList = [5, 10, 12, 15, 20, 25, 30, 35, 40, 45, 50, 60, 75];
      const pct = pctList[k % pctList.length];
      const base = (2 + (Math.floor(k / pctList.length) % 180)) * 20;
      const mode = Math.floor(k / 2340) % 3;
      if (mode === 0) {
        const answer = (base * pct) / 100;
        return makePackQuestion({
          packId: "mathematics",
          index,
          familyKey: `pct:of:${pct}:${base}`,
          subcategory: "arithmetic_percentages",
          difficulty: "easy",
          prompt: `What is ${pct}% of ${base.toLocaleString("en-US")}?`,
          correctAnswer: String(answer),
          distractors: buildNumericDistractors(answer, `m1a:${index}`, { nonNegative: true, step: Math.max(5, Math.round(base / 40)) }),
          explanation: `${pct}% of ${base} = (${pct} / 100) × ${base} = ${answer}.`,
        });
      }
      if (mode === 1) {
        const answer = base + (base * pct) / 100;
        return makePackQuestion({
          packId: "mathematics",
          index,
          familyKey: `pct:inc:${pct}:${base}`,
          subcategory: "arithmetic_percentages",
          difficulty: "medium",
          prompt: `A number ${base.toLocaleString("en-US")} is increased by ${pct}%. What is the new value?`,
          correctAnswer: String(answer),
          distractors: buildNumericDistractors(answer, `m1b:${index}`, { nonNegative: true, step: Math.max(10, Math.round(base / 25)) }),
          explanation: `Increase = (${pct}% × ${base}) = ${(base * pct) / 100}. New value = ${base} + ${(base * pct) / 100} = ${answer}.`,
        });
      }
      const answer = base - (base * pct) / 100;
      return makePackQuestion({
        packId: "mathematics",
        index,
        familyKey: `pct:dec:${pct}:${base}`,
        subcategory: "arithmetic_percentages",
        difficulty: "medium",
        prompt: `An item priced at ${base.toLocaleString("en-US")} receives a ${pct}% discount. What is the final price?`,
        correctAnswer: String(answer),
        distractors: buildNumericDistractors(answer, `m1c:${index}`, { nonNegative: true, step: Math.max(10, Math.round(base / 25)) }),
        explanation: `Discount = (${pct}% × ${base}) = ${(base * pct) / 100}. Final price = ${base} − ${(base * pct) / 100} = ${answer}.`,
      });
    }
    case 2: {
      // Linear equations ax + b = c (easy/medium)
      const a = 2 + (k % 14);
      const x = -15 + (Math.floor(k / 14) % 41);
      const b = 1 + (Math.floor(k / 574) % 35);
      const c = a * x + b;
      return makePackQuestion({
        packId: "mathematics",
        index,
        familyKey: `lin:${a}:${x}:${b}`,
        subcategory: "algebra_equations",
        difficulty: x < 0 ? "medium" : "easy",
        prompt: `Solve for x: ${a}x + ${b} = ${c}`,
        correctAnswer: `x = ${x}`,
        distractors: buildNumericDistractors(x, `m2:${index}`, { prefix: "x = ", step: 1 }),
        explanation: `Subtract ${b} from both sides: ${a}x = ${c - b}. Divide by ${a}: x = ${x}.`,
      });
    }
    case 3: {
      // Quadratic equations & sum/product of roots (hard)
      const r1 = 1 + (k % 15);
      const r2 = 2 + (Math.floor(k / 15) % 16);
      const b = -(r1 + r2);
      const c = r1 * r2;
      const askLarger = Math.floor(k / 240) % 2 === 0;
      const larger = Math.max(r1, r2);
      const smaller = Math.min(r1, r2);
      const answer = askLarger ? larger : smaller;
      const expr = `x² ${b < 0 ? "−" : "+"} ${Math.abs(b)}x + ${c} = 0`;
      return makePackQuestion({
        packId: "mathematics",
        index,
        familyKey: `quad:${smaller}:${larger}:${askLarger ? 1 : 0}`,
        subcategory: "algebra_equations",
        difficulty: "hard",
        prompt: askLarger
          ? `What is the larger root of the quadratic equation ${expr}?`
          : `What is the smaller root of the quadratic equation ${expr}?`,
        correctAnswer: String(answer),
        distractors: buildNumericDistractors(answer, `m3:${index}`, { nonNegative: true, step: 1 }),
        explanation: `Factoring gives (x − ${smaller})(x − ${larger}) = 0, so the roots are ${smaller} and ${larger}.`,
      });
    }
    case 4: {
      // Arithmetic sequences nth term & sums (medium)
      const first = 2 + (k % 25);
      const diff = 2 + (Math.floor(k / 25) % 13);
      const n = 5 + (Math.floor(k / 325) % 16);
      const askSum = Math.floor(k / 5200) % 2 === 1;
      const nth = first + (n - 1) * diff;
      if (!askSum) {
        return makePackQuestion({
          packId: "mathematics",
          index,
          familyKey: `seq:nth:${first}:${diff}:${n}`,
          subcategory: "sequences_series",
          difficulty: "medium",
          prompt: `An arithmetic sequence starts at ${first} with a common difference of ${diff}. What is term #${n}?`,
          correctAnswer: String(nth),
          distractors: buildNumericDistractors(nth, `m4a:${index}`, { nonNegative: true, step: diff }),
          explanation: `aₙ = a₁ + (n − 1)d = ${first} + (${n} − 1) × ${diff} = ${nth}.`,
        });
      }
      const sum = (n * (first + nth)) / 2;
      return makePackQuestion({
        packId: "mathematics",
        index,
        familyKey: `seq:sum:${first}:${diff}:${n}`,
        subcategory: "sequences_series",
        difficulty: "hard",
        prompt: `What is the sum of the first ${n} terms of the arithmetic series starting at ${first} with common difference ${diff}?`,
        correctAnswer: String(sum),
        distractors: buildNumericDistractors(sum, `m4b:${index}`, { nonNegative: true, step: Math.max(diff, n) }),
        explanation: `Term #${n} is ${nth}. Sum Sₙ = n(a₁ + aₙ)/2 = ${n}(${first} + ${nth})/2 = ${sum}.`,
      });
    }
    case 5: {
      // Geometry: rectangles, triangles, Pythagorean triples, polygon angles (easy/medium)
      const sub = k % 4;
      if (sub === 0) {
        const [a, b, c] = PYTHAGOREAN_TRIPLES[Math.floor(k / 4) % PYTHAGOREAN_TRIPLES.length];
        const scale = 1 + (Math.floor(k / 32) % 12);
        const legA = a * scale;
        const legB = b * scale;
        const hyp = c * scale;
        return makePackQuestion({
          packId: "mathematics",
          index,
          familyKey: `geo:pyth:${legA}:${legB}`,
          subcategory: "geometry_trigonometry",
          difficulty: scale > 3 ? "medium" : "easy",
          prompt: `A right-angled triangle has legs of length ${legA} cm and ${legB} cm. What is the length of its hypotenuse?`,
          correctAnswer: `${hyp} cm`,
          distractors: buildNumericDistractors(hyp, `m5a:${index}`, { nonNegative: true, suffix: " cm", step: scale }),
          explanation: `By the Pythagorean theorem, √(${legA}² + ${legB}²) = √${legA * legA + legB * legB} = ${hyp} cm.`,
        });
      }
      if (sub === 1) {
        const sides = 3 + (Math.floor(k / 4) % 24);
        const angleSum = (sides - 2) * 180;
        return makePackQuestion({
          packId: "mathematics",
          index,
          familyKey: `geo:poly:${sides}`,
          subcategory: "geometry_trigonometry",
          difficulty: "medium",
          prompt: `What is the sum of the interior angles of a ${sides}-sided polygon?`,
          correctAnswer: `${angleSum}°`,
          distractors: buildNumericDistractors(angleSum, `m5b:${index}`, { nonNegative: true, suffix: "°", step: 180 }),
          explanation: `Interior angle sum = (n − 2) × 180° = (${sides} − 2) × 180° = ${angleSum}°.`,
        });
      }
      if (sub === 2) {
        const w = 4 + (Math.floor(k / 4) % 45);
        const h = 3 + (Math.floor(k / 180) % 35);
        const area = w * h;
        return makePackQuestion({
          packId: "mathematics",
          index,
          familyKey: `geo:rect:${w}:${h}`,
          subcategory: "geometry_trigonometry",
          difficulty: "easy",
          prompt: `What is the area of a rectangle with length ${w} m and width ${h} m?`,
          correctAnswer: `${area} m²`,
          distractors: buildNumericDistractors(area, `m5c:${index}`, { nonNegative: true, suffix: " m²", step: Math.max(2, h) }),
          explanation: `Area = length × width = ${w} × ${h} = ${area} m².`,
        });
      }
      const l = 3 + (Math.floor(k / 4) % 18);
      const w = 2 + (Math.floor(k / 72) % 15);
      const h = 2 + (Math.floor(k / 1080) % 12);
      const vol = l * w * h;
      return makePackQuestion({
        packId: "mathematics",
        index,
        familyKey: `geo:box:${l}:${w}:${h}`,
        subcategory: "geometry_trigonometry",
        difficulty: "medium",
        prompt: `What is the volume of a rectangular prism measuring ${l} cm × ${w} cm × ${h} cm?`,
        correctAnswer: `${vol} cm³`,
        distractors: buildNumericDistractors(vol, `m5d:${index}`, { nonNegative: true, suffix: " cm³", step: l * w }),
        explanation: `Volume = l × w × h = ${l} × ${w} × ${h} = ${vol} cm³.`,
      });
    }
    case 6: {
      // Number theory: GCD, LCM, modular arithmetic (medium/hard)
      const sub = k % 3;
      const g = 2 + (Math.floor(k / 3) % 14);
      const m1 = 2 + (Math.floor(k / 42) % 11);
      let m2 = 3 + (Math.floor(k / 462) % 13);
      while (gcd(m1, m2) !== 1) m2 += 1;
      const a = g * m1;
      const b = g * m2;
      if (sub === 0) {
        return makePackQuestion({
          packId: "mathematics",
          index,
          familyKey: `nt:gcd:${a}:${b}`,
          subcategory: "number_theory",
          difficulty: "medium",
          prompt: `What is the Greatest Common Divisor (GCD / HCF) of ${a} and ${b}?`,
          correctAnswer: String(g),
          distractors: buildNumericDistractors(g, `m6a:${index}`, { nonNegative: true, step: 1 }),
          explanation: `${a} = ${g} × ${m1} and ${b} = ${g} × ${m2} where gcd(${m1}, ${m2}) = 1, so GCD = ${g}.`,
        });
      }
      if (sub === 1) {
        const lcm = g * m1 * m2;
        return makePackQuestion({
          packId: "mathematics",
          index,
          familyKey: `nt:lcm:${a}:${b}`,
          subcategory: "number_theory",
          difficulty: "hard",
          prompt: `What is the Least Common Multiple (LCM) of ${a} and ${b}?`,
          correctAnswer: String(lcm),
          distractors: buildNumericDistractors(lcm, `m6b:${index}`, { nonNegative: true, step: g }),
          explanation: `LCM(${a}, ${b}) = (${a} × ${b}) / GCD(${a}, ${b}) = ${(a * b)} / ${g} = ${lcm}.`,
        });
      }
      const mod = 5 + (Math.floor(k / 3) % 15);
      const n = 40 + (Math.floor(k / 45) % 220);
      const rem = n % mod;
      return makePackQuestion({
        packId: "mathematics",
        index,
        familyKey: `nt:mod:${n}:${mod}`,
        subcategory: "number_theory",
        difficulty: "medium",
        prompt: `What is the remainder when ${n} is divided by ${mod} (${n} mod ${mod})?`,
        correctAnswer: String(rem),
        distractors: buildNumericDistractors(rem, `m6c:${index}`, { nonNegative: true, step: 1 }),
        explanation: `${n} = ${Math.floor(n / mod)} × ${mod} + ${rem}, leaving a remainder of ${rem}.`,
      });
    }
    case 7: {
      // Ratios, means & probability (medium)
      const sub = k % 2;
      if (sub === 0) {
        const p1 = 2 + (Math.floor(k / 2) % 7);
        const p2 = 3 + (Math.floor(k / 14) % 8);
        const unit = 5 + (Math.floor(k / 112) % 45);
        const total = (p1 + p2) * unit;
        const largerShare = Math.max(p1, p2) * unit;
        return makePackQuestion({
          packId: "mathematics",
          index,
          familyKey: `ratio:${p1}:${p2}:${unit}`,
          subcategory: "probability_stats",
          difficulty: "medium",
          prompt: `A total of ${total} is shared between two partners in the ratio ${p1}:${p2}. What is the larger share?`,
          correctAnswer: String(largerShare),
          distractors: buildNumericDistractors(largerShare, `m7a:${index}`, { nonNegative: true, step: unit }),
          explanation: `Total parts = ${p1} + ${p2} = ${p1 + p2}. One part = ${total}/${p1 + p2} = ${unit}. Larger share = ${Math.max(p1, p2)} × ${unit} = ${largerShare}.`,
        });
      }
      const red = 2 + (Math.floor(k / 2) % 10);
      const blue = 3 + (Math.floor(k / 20) % 12);
      const green = 1 + (Math.floor(k / 240) % 9);
      const total = red + blue + green;
      const g = gcd(red, total);
      const ans = `${red / g}/${total / g}`;
      const alt1 = `${blue / gcd(blue, total)}/${total / gcd(blue, total)}`;
      const alt2 = `${green / gcd(green, total)}/${total / gcd(green, total)}`;
      const alt3 = `${Math.min(total - 1, red + 1)}/${total}`;
      return makePackQuestion({
        packId: "mathematics",
        index,
        familyKey: `prob:${red}:${blue}:${green}`,
        subcategory: "probability_stats",
        difficulty: "medium",
        prompt: `A bag holds ${red} red, ${blue} blue, and ${green} green marbles. What is the simplified probability of drawing a red marble?`,
        correctAnswer: ans,
        distractors: [alt1, alt2, alt3],
        explanation: `Total marbles = ${red} + ${blue} + ${green} = ${total}. Probability = ${red}/${total} = ${ans}.`,
      });
    }
    default: {
      // Coordinate geometry: slope & midpoint + powers/roots (hard)
      const x1 = -10 + Math.floor(rng() * 20);
      const y1 = -10 + Math.floor(rng() * 20);
      const dx = 1 + (k % 9);
      const slope = -6 + (Math.floor(k / 9) % 13);
      const x2 = x1 + dx;
      const y2 = y1 + dx * slope;
      return makePackQuestion({
        packId: "mathematics",
        index,
        familyKey: `slope:${x1}:${y1}:${x2}:${y2}`,
        subcategory: "geometry_trigonometry",
        difficulty: "hard",
        prompt: `What is the slope (gradient) of the line passing through (${x1}, ${y1}) and (${x2}, ${y2})?`,
        correctAnswer: String(slope),
        distractors: buildNumericDistractors(slope, `m8:${index}`, { step: 1 }),
        explanation: `Slope m = (y₂ − y₁) / (x₂ − x₁) = (${y2} − ${y1}) / (${x2} − ${x1}) = ${y2 - y1} / ${dx} = ${slope}.`,
      });
    }
  }
}

/**
 * Generates any of the 28,000 addressable Logic, Puzzles & Critical Thinking questions (0..27,999).
 */
export function generateLogicQuestion(index: number): CanonicalPackQuestion {
  if (index >= 28_000) return generateSharedWorldKnowledgeQuestion("logic_puzzles", index - 28_000);
  const bucket = index % 5;
  const k = Math.floor(index / 5); // 0..5,599

  switch (bucket) {
    case 0: {
      // Second-order & alternating sequences (medium/hard)
      const start = 1 + (k % 15);
      const step0 = 2 + (Math.floor(k / 15) % 8);
      const accel = 1 + (Math.floor(k / 120) % 5);
      const seq: number[] = [start];
      for (let i = 0; i < 5; i += 1) {
        seq.push(seq[i] + step0 + i * accel);
      }
      const nextVal = seq[5];
      return makePackQuestion({
        packId: "logic_puzzles",
        index,
        familyKey: `lseq:${start}:${step0}:${accel}`,
        subcategory: "number_sequences",
        difficulty: accel > 2 ? "hard" : "medium",
        prompt: `Find the next number in the pattern: ${seq.slice(0, 5).join(", ")}, ...?`,
        correctAnswer: String(nextVal),
        distractors: buildNumericDistractors(nextVal, `l0:${index}`, { nonNegative: true, step: accel }),
        explanation: `Differences grow by +${accel} each step (+${step0}, +${step0 + accel}, +${step0 + 2 * accel}, +${step0 + 3 * accel}, +${step0 + 4 * accel}), so ${seq[4]} + ${step0 + 4 * accel} = ${nextVal}.`,
      });
    }
    case 1: {
      // Clock angle & elapsed time (WAT / everyday travel) (easy/medium/hard)
      if (k % 2 === 0) {
        const hour = 1 + (Math.floor(k / 2) % 12);
        const minute = ((Math.floor(k / 24) % 12) * 5);
        const hAngle = (hour % 12) * 30 + minute * 0.5;
        const mAngle = minute * 6;
        const diff = Math.abs(hAngle - mAngle);
        const exact = Math.min(diff, 360 - diff);
        const timeStr = `${hour}:${String(minute).padStart(2, "0")}`;
        return makePackQuestion({
          packId: "logic_puzzles",
          index,
          familyKey: `clock:${hour}:${minute}`,
          subcategory: "clock_calendar_time",
          difficulty: minute % 15 === 0 ? "medium" : "hard",
          prompt: `What is the smaller angle between the hour and minute hands of an analog clock at ${timeStr}?`,
          correctAnswer: `${exact}°`,
          distractors: buildNumericDistractors(exact, `l1a:${index}`, {
            nonNegative: true,
            decimals: exact % 1 === 0 ? 0 : 1,
            suffix: "°",
            step: 5,
          }),
          explanation: `At ${timeStr}, minute hand = ${mAngle}°, hour hand = ${hAngle}°. Smaller angle = ${exact}°.`,
        });
      }
      const startH = 6 + (Math.floor(k / 2) % 14);
      const startM = (Math.floor(k / 28) % 12) * 5;
      const dur = 25 + (Math.floor(k / 336) % 18) * 10;
      const totalMins = startH * 60 + startM + dur;
      const endH = Math.floor(totalMins / 60) % 24;
      const endM = totalMins % 60;
      const fmt = (h: number, m: number) =>
        `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
      const ans = fmt(endH, endM);
      const d1 = fmt(Math.floor((totalMins + 10) / 60) % 24, (totalMins + 10) % 60);
      const d2 = fmt(Math.floor((totalMins - 10) / 60) % 24, (totalMins - 10 + 1440) % 60);
      const d3 = fmt(Math.floor((totalMins + 15) / 60) % 24, (totalMins + 15) % 60);
      return makePackQuestion({
        packId: "logic_puzzles",
        index,
        familyKey: `trip:${startH}:${startM}:${dur}`,
        subcategory: "clock_calendar_time",
        difficulty: "easy",
        prompt: `A bus departs Lagos at ${fmt(startH, startM)} WAT and the journey lasts ${dur} minutes. What time does it arrive?`,
        correctAnswer: ans,
        distractors: [d1, d2, d3],
        explanation: `Adding ${dur} minutes (${Math.floor(dur / 60)}h ${dur % 60}m) to ${fmt(startH, startM)} gives ${ans}.`,
      });
    }
    case 2: {
      // Calendar day-of-week arithmetic (easy/medium)
      const startIdx = k % 7;
      const offset = 3 + (Math.floor(k / 7) % 180);
      const endIdx = (startIdx + offset) % 7;
      const distractors = DAYS_OF_WEEK.filter((_, i) => i !== endIdx).slice(0, 3);
      return makePackQuestion({
        packId: "logic_puzzles",
        index,
        familyKey: `cal:${startIdx}:${offset}`,
        subcategory: "clock_calendar_time",
        difficulty: offset > 21 ? "medium" : "easy",
        prompt: `If today is ${DAYS_OF_WEEK[startIdx]}, what day of the week will it be in ${offset} days?`,
        correctAnswer: DAYS_OF_WEEK[endIdx],
        distractors,
        explanation: `${offset} mod 7 = ${offset % 7}. Counting ${offset % 7} days after ${DAYS_OF_WEEK[startIdx]} lands on ${DAYS_OF_WEEK[endIdx]}.`,
      });
    }
    case 3: {
      // Speed, distance, time & parallel work-rate problems (medium)
      const speed = 30 + (k % 18) * 5;
      const hours = 2 + (Math.floor(k / 18) % 9);
      const dist = speed * hours;
      const askSpeed = Math.floor(k / 162) % 2 === 1;
      if (!askSpeed) {
        return makePackQuestion({
          packId: "logic_puzzles",
          index,
          familyKey: `dst:d:${speed}:${hours}`,
          subcategory: "work_rate_distance",
          difficulty: "easy",
          prompt: `A train travels at a steady speed of ${speed} km/h for ${hours} hours. What total distance does it cover?`,
          correctAnswer: `${dist} km`,
          distractors: buildNumericDistractors(dist, `l3a:${index}`, { nonNegative: true, suffix: " km", step: speed / 2 }),
          explanation: `Distance = speed × time = ${speed} km/h × ${hours} h = ${dist} km.`,
        });
      }
      return makePackQuestion({
        packId: "logic_puzzles",
        index,
        familyKey: `dst:s:${dist}:${hours}`,
        subcategory: "work_rate_distance",
        difficulty: "medium",
        prompt: `A delivery van covers ${dist} km in ${hours} hours. What is its average speed?`,
        correctAnswer: `${speed} km/h`,
        distractors: buildNumericDistractors(speed, `l3b:${index}`, { nonNegative: true, suffix: " km/h", step: 5 }),
        explanation: `Average speed = distance / time = ${dist} / ${hours} = ${speed} km/h.`,
      });
    }
    default: {
      // Metric & speed unit conversions (easy/medium)
      const sub = k % 3;
      if (sub === 0) {
        const km = 2 + (Math.floor(k / 3) % 450);
        const meters = km * 1000;
        return makePackQuestion({
          packId: "logic_puzzles",
          index,
          familyKey: `unit:km:${km}`,
          subcategory: "unit_conversions",
          difficulty: "easy",
          prompt: `Convert ${km} kilometres into metres.`,
          correctAnswer: `${meters.toLocaleString("en-US")} m`,
          distractors: [
            `${(km * 100).toLocaleString("en-US")} m`,
            `${(km * 10_000).toLocaleString("en-US")} m`,
            `${(meters + 500).toLocaleString("en-US")} m`,
          ],
          explanation: `1 kilometre = 1,000 metres, so ${km} km = ${meters.toLocaleString("en-US")} m.`,
        });
      }
      if (sub === 1) {
        const mps = 5 + (Math.floor(k / 3) % 40);
        const kmh = mps * 3.6;
        const exact = Number(kmh.toFixed(1));
        return makePackQuestion({
          packId: "logic_puzzles",
          index,
          familyKey: `unit:spd:${mps}`,
          subcategory: "unit_conversions",
          difficulty: "medium",
          prompt: `Convert a speed of ${mps} m/s into km/h.`,
          correctAnswer: `${exact} km/h`,
          distractors: buildNumericDistractors(exact, `l4b:${index}`, { nonNegative: true, suffix: " km/h", step: 3.6, decimals: 1 }),
          explanation: `Multiply m/s by 3.6: ${mps} × 3.6 = ${exact} km/h.`,
        });
      }
      const hours = 2 + (Math.floor(k / 3) % 72);
      const mins = hours * 60;
      return makePackQuestion({
        packId: "logic_puzzles",
        index,
        familyKey: `unit:hr:${hours}`,
        subcategory: "unit_conversions",
        difficulty: "easy",
        prompt: `How many minutes are there in ${hours} full hours?`,
        correctAnswer: `${mins.toLocaleString("en-US")} minutes`,
        distractors: buildNumericDistractors(mins, `l4c:${index}`, { nonNegative: true, suffix: " minutes", step: 30 }),
        explanation: `${hours} hours × 60 minutes/hour = ${mins.toLocaleString("en-US")} minutes.`,
      });
    }
  }
}

/**
 * Generates any of the 28,000 addressable Economics, Business & Finance questions (0..27,999).
 */
export function generateFinanceQuestion(index: number): CanonicalPackQuestion {
  if (index >= 28_000) return generateSharedWorldKnowledgeQuestion("business_finance", index - 28_000);
  const bucket = index % 5;
  const k = Math.floor(index / 5);

  switch (bucket) {
    case 0: {
      // Trading profit & gross margin (NGN) (easy/medium)
      const qty = (1 + (k % 25)) * 10;
      const buyPrice = 100 + (Math.floor(k / 25) % 40) * 50;
      const spread = 20 + (Math.floor(k / 1000) % 15) * 10;
      const sellPrice = buyPrice + spread;
      const profit = qty * spread;
      return makePackQuestion({
        packId: "business_finance",
        index,
        familyKey: `fin:profit:${qty}:${buyPrice}:${spread}`,
        subcategory: "profit_margins_roi",
        difficulty: "easy",
        prompt: `A merchant buys ${qty} units at ₦${buyPrice.toLocaleString("en-US")} each and sells all of them at ₦${sellPrice.toLocaleString("en-US")} each. What is the total gross profit?`,
        correctAnswer: `₦${profit.toLocaleString("en-US")}`,
        distractors: buildNumericDistractors(profit, `bf0:${index}`, { nonNegative: true, prefix: "₦", step: qty * 10 }).map((s) => {
          const num = Number(s.replace(/[^0-9.-]/g, ""));
          return `₦${num.toLocaleString("en-US")}`;
        }),
        explanation: `Unit profit = ₦${sellPrice} − ₦${buyPrice} = ₦${spread}. Total profit = ${qty} × ₦${spread} = ₦${profit.toLocaleString("en-US")}.`,
      });
    }
    case 1: {
      // Simple interest I = P * r * t (medium)
      const principal = (1 + (k % 40)) * 5_000;
      const rate = 4 + (Math.floor(k / 40) % 15);
      const years = 1 + (Math.floor(k / 600) % 6);
      const interest = (principal * rate * years) / 100;
      return makePackQuestion({
        packId: "business_finance",
        index,
        familyKey: `fin:si:${principal}:${rate}:${years}`,
        subcategory: "interest_banking",
        difficulty: "medium",
        prompt: `Calculate the simple interest earned on ₦${principal.toLocaleString("en-US")} invested at ${rate}% per year for ${years} year${years > 1 ? "s" : ""}.`,
        correctAnswer: `₦${interest.toLocaleString("en-US")}`,
        distractors: buildNumericDistractors(interest, `bf1:${index}`, { nonNegative: true, step: Math.max(500, Math.round(interest * 0.15)) }).map((n) => `₦${Number(n).toLocaleString("en-US")}`),
        explanation: `Simple Interest = (P × R × T) / 100 = (${principal.toLocaleString("en-US")} × ${rate} × ${years}) / 100 = ₦${interest.toLocaleString("en-US")}.`,
      });
    }
    case 2: {
      // Break-even unit economics (medium/hard)
      const unitMargin = 100 + (k % 30) * 50;
      const costPrice = 200 + (Math.floor(k / 30) % 25) * 50;
      const sellPrice = costPrice + unitMargin;
      const breakEvenUnits = 20 + (Math.floor(k / 750) % 80) * 5;
      const fixedCosts = breakEvenUnits * unitMargin;
      return makePackQuestion({
        packId: "business_finance",
        index,
        familyKey: `fin:be:${fixedCosts}:${unitMargin}`,
        subcategory: "profit_margins_roi",
        difficulty: "hard",
        prompt: `A business has fixed monthly costs of ₦${fixedCosts.toLocaleString("en-US")}, variable cost of ₦${costPrice.toLocaleString("en-US")}/unit, and sells at ₦${sellPrice.toLocaleString("en-US")}/unit. How many units must it sell to break even?`,
        correctAnswer: `${breakEvenUnits} units`,
        distractors: buildNumericDistractors(breakEvenUnits, `bf2:${index}`, { nonNegative: true, suffix: " units", step: 10 }),
        explanation: `Contribution margin per unit = ₦${sellPrice} − ₦${costPrice} = ₦${unitMargin}. Break-even = ₦${fixedCosts.toLocaleString("en-US")} / ₦${unitMargin} = ${breakEvenUnits} units.`,
      });
    }
    case 3: {
      // Accounting ratios: Current Ratio & ROI (hard)
      if (k % 2 === 0) {
        const liabilities = (2 + (Math.floor(k / 2) % 45)) * 10_000;
        const ratioTimes10 = 12 + (Math.floor(k / 90) % 25); // 1.2 to 3.6
        const assets = Math.round((liabilities * ratioTimes10) / 10);
        const exact = Number((assets / liabilities).toFixed(1));
        return makePackQuestion({
          packId: "business_finance",
          index,
          familyKey: `fin:cr:${assets}:${liabilities}`,
          subcategory: "accounting_ratios",
          difficulty: "hard",
          prompt: `A company reports Current Assets of ₦${assets.toLocaleString("en-US")} and Current Liabilities of ₦${liabilities.toLocaleString("en-US")}. What is its Current Ratio?`,
          correctAnswer: exact.toFixed(1),
          distractors: buildNumericDistractors(exact, `bf3a:${index}`, { nonNegative: true, decimals: 1, step: 0.3 }),
          explanation: `Current Ratio = Current Assets / Current Liabilities = ${assets.toLocaleString("en-US")} / ${liabilities.toLocaleString("en-US")} = ${exact.toFixed(1)}.`,
        });
      }
      const investment = (2 + (Math.floor(k / 2) % 40)) * 25_000;
      const roiPct = 10 + (Math.floor(k / 80) % 18) * 5;
      const netGain = (investment * roiPct) / 100;
      return makePackQuestion({
        packId: "business_finance",
        index,
        familyKey: `fin:roi:${investment}:${roiPct}`,
        subcategory: "accounting_ratios",
        difficulty: "medium",
        prompt: `An investor deploys ₦${investment.toLocaleString("en-US")} and earns a net profit of ₦${netGain.toLocaleString("en-US")}. What is the Return on Investment (ROI)?`,
        correctAnswer: `${roiPct}%`,
        distractors: buildNumericDistractors(roiPct, `bf3b:${index}`, { nonNegative: true, suffix: "%", step: 5 }),
        explanation: `ROI = (Net Profit / Investment) × 100 = (${netGain.toLocaleString("en-US")} / ${investment.toLocaleString("en-US")}) × 100 = ${roiPct}%.`,
      });
    }
    default: {
      // Financial institutions & VAT calculations (easy/medium)
      if (k % 3 === 0) {
        const inst = INSTITUTIONS[Math.floor(k / 3) % INSTITUTIONS.length];
        const others = INSTITUTIONS.filter((x) => x.acronym !== inst.acronym);
        const offset = Math.floor(k / (3 * INSTITUTIONS.length)) % (others.length - 2);
        return makePackQuestion({
          packId: "business_finance",
          index,
          familyKey: `fin:inst:${inst.acronym}:${offset}`,
          subcategory: "nigerian_global_markets",
          difficulty: "easy",
          prompt: `In finance and governance, what does the acronym '${inst.acronym}' stand for?`,
          correctAnswer: inst.fullName,
          distractors: [
            others[offset].fullName,
            others[(offset + 1) % others.length].fullName,
            others[(offset + 2) % others.length].fullName,
          ],
          explanation: `${inst.acronym} stands for ${inst.fullName} (HQ: ${inst.headquarters}) — ${inst.mandate}.`,
        });
      }
      const net = (2 + (k % 80)) * 2_000;
      const vat = (net * 7.5) / 100;
      const gross = net + vat;
      return makePackQuestion({
        packId: "business_finance",
        index,
        familyKey: `fin:vat:${net}`,
        subcategory: "nigerian_global_markets",
        difficulty: "medium",
        prompt: `An invoice subtotal in Nigeria is ₦${net.toLocaleString("en-US")} before 7.5% VAT. What is the VAT-inclusive total?`,
        correctAnswer: `₦${gross.toLocaleString("en-US")}`,
        distractors: buildNumericDistractors(gross, `bf4:${index}`, { nonNegative: true, step: Math.max(150, Math.round(vat / 2)) }).map((n) => `₦${Number(n).toLocaleString("en-US")}`),
        explanation: `7.5% VAT on ₦${net.toLocaleString("en-US")} is ₦${vat.toLocaleString("en-US")}, giving ₦${gross.toLocaleString("en-US")} total.`,
      });
    }
  }
}
