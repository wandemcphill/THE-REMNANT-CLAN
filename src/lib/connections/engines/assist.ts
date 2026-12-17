/**
 * Conversation assist: tappable opener / reply / question chips drawn ONLY from what the other member chose to
 * disclose to a match (profile interests, headline, public attributes, their "upfront flaw" and "about me" answers,
 * and the TOPICS of their dealbreaker questions, never the answers). Pure and deterministic; no external model.
 */
import type { MemberFacts, Pillar, QuestionRow } from "../types";

export interface Chip { id: string; text: string; source: "interest" | "shared" | "flaw" | "topic" | "about" | "generic" | "reply" }
export interface AssistResult { openers: Chip[]; replies: Chip[]; questions: Chip[] }

export const DISCLOSED_TO_MATCH_QUESTION_IDS = ["pers-flaw", "nik-about"] as const;
const clip = (s: string, n = 120) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
const first = (name: string) => name.split(/\s+/)[0] ?? name;

export function suggestConversation(
  viewer: MemberFacts, other: MemberFacts, pillar: Pillar, questions: readonly QuestionRow[], lastIncoming?: string | null,
): AssistResult {
  const name = first(other.profile.displayName);
  const openers: Chip[] = [];
  const qs: Chip[] = [];
  const add = (list: Chip[], c: Chip) => { if (!list.some((x) => x.text === c.text)) list.push(c); };

  const sharedInterests = other.profile.interests.filter((i) => viewer.profile.interests.some((v) => v.toLowerCase() === i.toLowerCase()));
  for (const i of sharedInterests.slice(0, 2)) {
    add(openers, { id: `o-shared-${i}`, text: `Hi ${name}! I saw we both like ${i}. What got you into it?`, source: "shared" });
  }
  for (const i of other.profile.interests.filter((x) => !sharedInterests.includes(x)).slice(0, 2)) {
    add(openers, { id: `o-int-${i}`, text: `Hi ${name}, I noticed you're into ${i}. Tell me more?`, source: "interest" });
    add(qs, { id: `q-int-${i}`, text: `What's your favourite thing about ${i}?`, source: "interest" });
  }
  if (other.profile.headline) add(openers, { id: "o-headline", text: `Your headline made me smile: “${clip(other.profile.headline, 60)}”. What's the story?`, source: "about" });
  const occ = (other.profile.attributes.occupation ?? other.profile.attributes.industry) as string | undefined;
  if (occ) add(qs, { id: "q-work", text: `What do you enjoy most about working in ${occ.toLowerCase()}?`, source: "about" });
  if (other.profile.languages.length > 1) add(qs, { id: "q-lang", text: `You speak ${other.profile.languages.slice(0, 2).join(" and ")}. Which feels most like home?`, source: "about" });

  for (const id of DISCLOSED_TO_MATCH_QUESTION_IDS) {
    const a = other.answers[id];
    const v = typeof a?.value === "string" ? a.value.trim() : "";
    if (!v) continue;
    if (id === "pers-flaw") add(qs, { id: "q-flaw", text: `You said you're upfront about “${clip(v, 70)}”. How does that show up day to day?`, source: "flaw" });
    else add(qs, { id: "q-about", text: `You mentioned “${clip(v, 70)}”. Can you say more?`, source: "about" });
  }

  // Dealbreaker TOPICS only (never the answer): nudges the pair to discuss what matters early.
  const topics = new Set<string>();
  for (const q of questions) {
    const a = other.answers[q.id];
    if (a?.isDealbreaker && q.pillars.includes(pillar) && q.isDealbreakerCapable) topics.add(q.category);
  }
  for (const t of [...topics].slice(0, 2)) {
    add(qs, { id: `q-topic-${t}`, text: `${t} seems important to a lot of people here. Where do you stand on it?`, source: "topic" });
  }

  if (pillar === "friends") add(qs, { id: "q-plan", text: "What would be a fun first meet-up for you?", source: "generic" });
  if (pillar === "nikah") add(qs, { id: "q-nikah", text: "What does a good marriage look like to you?", source: "generic" });
  if (pillar === "love") add(qs, { id: "q-love", text: "What does a perfect weekend look like for you?", source: "generic" });
  if (openers.length === 0) add(openers, { id: "o-generic", text: `Hi ${name}! How is your week going?`, source: "generic" });
  add(openers, { id: "o-generic-2", text: `Hey ${name}, glad we matched. What are you hoping to find here?`, source: "generic" });

  const replies: Chip[] = [];
  const t = (lastIncoming ?? "").trim();
  if (t) {
    if (/\?\s*$/.test(t)) {
      add(replies, { id: "r-q1", text: "Good question! Let me think about that for a second.", source: "reply" });
      add(replies, { id: "r-q2", text: "Honestly, it depends. What about you?", source: "reply" });
    }
    if (/\b(hi|hello|hey|good (morning|afternoon|evening))\b/i.test(t)) add(replies, { id: "r-hi", text: "Hey! Great to hear from you.", source: "reply" });
    if (/\b(thanks|thank you)\b/i.test(t)) add(replies, { id: "r-thx", text: "You're very welcome!", source: "reply" });
    if (/\b(lol|haha|😂|🤣)\b/i.test(t) || /[😂🤣]/.test(t)) add(replies, { id: "r-lol", text: "😂 You got me there!", source: "reply" });
    add(replies, { id: "r-more", text: "Tell me more about that.", source: "reply" });
    add(replies, { id: "r-same", text: "I feel the same way.", source: "reply" });
  }
  return { openers: openers.slice(0, 4), replies: replies.slice(0, 4), questions: qs.slice(0, 5) };
}
