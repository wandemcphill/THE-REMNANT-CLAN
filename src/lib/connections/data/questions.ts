import type { Dimension, Pillar } from "../types";

export interface QuestionSeed {
  id: string;
  category: string;
  pillars: Pillar[];
  type: "single_choice" | "multiple_choice" | "a_or_b" | "yes_no" | "rating_scale" | "numeric" | "short_text" | "long_text";
  prompt: string;
  options?: string[];
  min?: number;
  max?: number;
  weight: number;
  dimension: Dimension;
  dealbreaker?: boolean;
}

const L: Pillar[] = ["love"];
const LN: Pillar[] = ["love", "nikah"];
const LFN: Pillar[] = ["love", "friends", "nikah"];
const F: Pillar[] = ["friends"];

/** Applied only when a live row still has the previous wording, so an admin edit is left alone. */
export const QUESTION_PROMPT_UPDATES: Record<string, { from: string; to: string }> = {
  "int-activities": { from: "Activities you would do with a friend", to: "Activities you enjoy" },
};

/** Admin-managed in production (connections_question_bank). This is the first-run seed. */
export const QUESTION_SEED: QuestionSeed[] = [
  { id: "rel-intent", category: "Relationship intentions", pillars: L, type: "single_choice", prompt: "What are you looking for right now?", options: ["Marriage", "A serious relationship", "Dating to see where it goes", "Something casual"], weight: 5, dimension: "goals", dealbreaker: true },
  { id: "rel-timeline", category: "Relationship intentions", pillars: LN, type: "single_choice", prompt: "Ideal timeline to marriage?", options: ["Within 1 year", "1 to 2 years", "2 to 4 years", "No fixed timeline"], weight: 4, dimension: "goals", dealbreaker: true },
  { id: "mar-children", category: "Children and family", pillars: LN, type: "single_choice", prompt: "Do you want children?", options: ["Yes", "No", "Open to it", "Not sure yet"], weight: 5, dimension: "goals", dealbreaker: true },
  { id: "mar-children-count", category: "Children and family", pillars: LN, type: "single_choice", prompt: "How many children would you ideally like?", options: ["None", "1 to 2", "3 to 4", "5 or more", "No preference"], weight: 3, dimension: "goals" },
  { id: "fam-closeness", category: "Children and family", pillars: LN, type: "rating_scale", prompt: "How central is extended family in your day-to-day life? (1 = not much, 5 = very)", min: 1, max: 5, weight: 3, dimension: "values" },
  { id: "fam-inlaws", category: "Children and family", pillars: LN, type: "single_choice", prompt: "Where would you ideally live after marriage?", options: ["Own place, just us", "Near family", "With family for a while", "Flexible"], weight: 3, dimension: "lifestyle" },
  { id: "faith-practice", category: "Religion", pillars: LFN, type: "single_choice", prompt: "How would you describe your faith practice?", options: ["Very active", "Regular", "Occasional", "Cultural / private", "Not religious"], weight: 4, dimension: "faith", dealbreaker: true },
  { id: "faith-partner", category: "Religion", pillars: LN, type: "single_choice", prompt: "How important is it that your partner shares your faith?", options: ["Essential", "Very important", "Somewhat important", "Not important"], weight: 5, dimension: "faith", dealbreaker: true },
  { id: "faith-worship", category: "Religion", pillars: F, type: "yes_no", prompt: "Would you enjoy attending worship or fellowship together?", weight: 2, dimension: "faith" },
  { id: "val-honesty", category: "Values", pillars: LFN, type: "rating_scale", prompt: "How strongly do you value complete honesty, even when it is uncomfortable? (1 to 5)", min: 1, max: 5, weight: 4, dimension: "values" },
  { id: "val-ambition", category: "Values", pillars: LFN, type: "single_choice", prompt: "Which best describes your approach to ambition?", options: ["Career first", "Balanced", "Family first", "Still deciding"], weight: 3, dimension: "values" },
  { id: "val-tradition", category: "Values", pillars: LN, type: "a_or_b", prompt: "Traditional roles at home, or shared roles?", options: ["Traditional roles", "Shared roles"], weight: 3, dimension: "values" },
  { id: "val-giving", category: "Values", pillars: LFN, type: "yes_no", prompt: "Is regularly giving to charity or community important to you?", weight: 2, dimension: "values" },
  { id: "life-smoking", category: "Lifestyle", pillars: LFN, type: "single_choice", prompt: "Smoking?", options: ["Never", "Socially", "Regularly"], weight: 3, dimension: "lifestyle", dealbreaker: true },
  { id: "life-drinking", category: "Lifestyle", pillars: LFN, type: "single_choice", prompt: "Alcohol?", options: ["Never", "Socially", "Regularly"], weight: 3, dimension: "lifestyle", dealbreaker: true },
  { id: "life-social", category: "Lifestyle", pillars: LFN, type: "a_or_b", prompt: "Perfect weekend: out with people, or quiet at home?", options: ["Out with people", "Quiet at home"], weight: 2, dimension: "lifestyle" },
  { id: "life-fitness", category: "Lifestyle", pillars: LFN, type: "single_choice", prompt: "How often do you exercise?", options: ["Daily", "A few times a week", "Rarely", "Never"], weight: 2, dimension: "lifestyle" },
  { id: "life-travel", category: "Lifestyle", pillars: LFN, type: "single_choice", prompt: "How often do you travel for leisure?", options: ["Often", "A few times a year", "Rarely"], weight: 2, dimension: "lifestyle" },
  { id: "life-early", category: "Lifestyle", pillars: LFN, type: "a_or_b", prompt: "Early bird or night owl?", options: ["Early bird", "Night owl"], weight: 1, dimension: "lifestyle" },
  { id: "pers-intro", category: "Personality", pillars: LFN, type: "rating_scale", prompt: "How outgoing are you? (1 = very reserved, 5 = very outgoing)", min: 1, max: 5, weight: 2, dimension: "values" },
  { id: "pers-humour", category: "Personality", pillars: LFN, type: "single_choice", prompt: "Your humour is mostly…", options: ["Playful and teasing", "Dry and witty", "Gentle and warm", "Serious, rarely joking"], weight: 2, dimension: "lifestyle" },
  { id: "comm-conflict", category: "Communication", pillars: LN, type: "single_choice", prompt: "When we disagree, I prefer to…", options: ["Talk it out straight away", "Cool off, then talk", "Write it down", "Involve a trusted elder"], weight: 4, dimension: "values" },
  { id: "comm-checkin", category: "Communication", pillars: LN, type: "single_choice", prompt: "How often do you like to be in touch with a partner?", options: ["Many times daily", "Once or twice daily", "Every few days", "When there is something to say"], weight: 3, dimension: "lifestyle" },
  { id: "fin-style", category: "Financial expectations", pillars: LN, type: "single_choice", prompt: "How should finances work in a marriage?", options: ["Fully shared", "Shared plus personal funds", "Mostly separate", "Open to discuss"], weight: 4, dimension: "values", dealbreaker: true },
  { id: "fin-saver", category: "Financial expectations", pillars: LN, type: "a_or_b", prompt: "Are you more of a saver or a spender?", options: ["Saver", "Spender"], weight: 2, dimension: "values" },
  { id: "car-work", category: "Career", pillars: LN, type: "single_choice", prompt: "After marriage, your partner working is…", options: ["Expected", "Welcome", "Their choice", "I would prefer they did not"], weight: 4, dimension: "goals", dealbreaker: true },
  { id: "car-relocate-job", category: "Career", pillars: LN, type: "yes_no", prompt: "Would you move cities for a major career opportunity?", weight: 2, dimension: "goals" },
  { id: "int-music", category: "Interests", pillars: LFN, type: "multiple_choice", prompt: "Music you enjoy", options: ["Afrobeats", "Gospel", "Hip-hop / Rap", "R&B", "Highlife", "Amapiano", "Afro house", "Dancehall", "Alté", "Fuji", "Reggae", "Soul", "Jazz", "Classical", "Rock"], weight: 1, dimension: "lifestyle" },
  { id: "int-activities", category: "Interests", pillars: LFN, type: "multiple_choice", prompt: "Activities you enjoy", options: ["Football", "Basketball", "Gym", "Track and field", "Swimming", "Hiking", "Dancing", "Rave", "Clubbing", "Concerts", "Karaoke", "Arcade", "Beach going", "Video games", "Gaming", "Board games", "Movies", "Comedy shows", "Restaurants", "Cooking", "Travel", "Art", "Photography", "Fashion", "Reading", "Volunteering", "Study sessions", "Bible study", "Mosque / Jumu'ah"], weight: 3, dimension: "lifestyle" },
  { id: "vg-types", category: "Interests", pillars: LFN, type: "multiple_choice", prompt: "What kinds of video games do you play?", options: ["Sports", "Football", "Fighting", "Shooter", "Racing", "Battle royale", "Role-playing", "Adventure", "Strategy", "Simulation", "Puzzle", "Party", "Horror", "Rhythm", "Card and board", "Mobile"], weight: 1, dimension: "lifestyle" },
  { id: "phys-height-pref", category: "Physical preferences", pillars: L, type: "single_choice", prompt: "Height preference in a partner", options: ["Taller than me", "Similar to me", "Shorter than me", "No preference"], weight: 1, dimension: "other" },
  { id: "reloc-open", category: "Relocation", pillars: LN, type: "single_choice", prompt: "Would you relocate for a partner?", options: ["Yes, internationally", "Yes, within my country", "Prefer to stay local"], weight: 4, dimension: "goals", dealbreaker: true },
  { id: "ld-open", category: "Long-distance relationships", pillars: LN, type: "single_choice", prompt: "Long-distance relationships?", options: ["Open", "Temporary only", "Local only"], weight: 3, dimension: "goals", dealbreaker: true },
  { id: "nik-prayer", category: "Religion", pillars: ["nikah"], type: "single_choice", prompt: "Expectation around prayer in the home", options: ["Five daily prayers essential", "Encourage each other", "A personal journey"], weight: 4, dimension: "faith" },
  { id: "nik-hijab", category: "Religion", pillars: ["nikah"], type: "single_choice", prompt: "Expectation around modest dress", options: ["Essential", "Preferred", "Personal choice"], weight: 3, dimension: "faith" },
  { id: "nik-family", category: "Marriage", pillars: ["nikah"], type: "single_choice", prompt: "Family involvement in getting to know each other", options: ["Early and direct", "After initial compatibility", "Mutual agreement"], weight: 4, dimension: "goals" },
  { id: "date-ideal", category: "Dating", pillars: L, type: "single_choice", prompt: "What is your ideal first date?", options: ["Coffee or a meal out", "A walk", "A film or a show", "Something active", "A cultural event", "Cooking together", "No fixed idea"], weight: 2, dimension: "lifestyle" },
  { id: "fam-parents", category: "Children and family", pillars: LFN, type: "single_choice", prompt: "Do you have a relationship with your parents and siblings?", options: ["Close with parents and siblings", "Close with my parents", "Close with my siblings", "It's complicated", "Limited contact"], weight: 2, dimension: "values" },
  { id: "soc-friend-mix", category: "Personality", pillars: LFN, type: "single_choice", prompt: "Do you have more male friends than female friends?", options: ["More men", "More women", "About even", "I don't keep count"], weight: 1, dimension: "lifestyle" },
  { id: "origin-hail", category: "Background", pillars: LFN, type: "short_text", prompt: "Where do you hail from?", weight: 2, dimension: "other" },
  { id: "taste-series", category: "Watching and listening", pillars: LFN, type: "short_text", prompt: "Series you love. Separate titles with commas.", weight: 1, dimension: "lifestyle" },
  { id: "taste-movies", category: "Watching and listening", pillars: LFN, type: "short_text", prompt: "Films you love. Separate titles with commas.", weight: 1, dimension: "lifestyle" },
  { id: "taste-music-titles", category: "Watching and listening", pillars: LFN, type: "short_text", prompt: "Music you love: artists, songs or albums. Separate with commas.", weight: 1, dimension: "lifestyle" },
  { id: "taste-genres", category: "Watching and listening", pillars: LFN, type: "multiple_choice", prompt: "Genres you enjoy", options: ["Drama", "Comedy", "Romance", "Action", "Thriller", "Horror", "Documentary", "Reality", "Anime", "Nollywood", "Faith"], weight: 1, dimension: "lifestyle" },
  { id: "life-model", category: "Values", pillars: LFN, type: "short_text", prompt: "Aside from your relatives, who do you model your life after?", weight: 1, dimension: "values" },
  { id: "work-off-days", category: "Career", pillars: LFN, type: "numeric", prompt: "How many off days do you get in a week?", min: 0, max: 7, weight: 1, dimension: "lifestyle" },
  { id: "work-pattern", category: "Career", pillars: LFN, type: "single_choice", prompt: "What is your work pattern?", options: ["9 to 5, on site", "Shift work", "Remote", "Hybrid", "Self-employed", "Student", "Not working right now"], weight: 2, dimension: "lifestyle" },
  { id: "love-language", category: "Communication", pillars: LN, type: "multiple_choice", prompt: "What is your love language?", options: ["Words of affirmation", "Quality time", "Receiving gifts", "Acts of service", "Physical touch"], weight: 3, dimension: "values" },
  { id: "fam-birth-order", category: "Children and family", pillars: LFN, type: "single_choice", prompt: "Are you an only child, a first born, or a last born?", options: ["Only child", "First born", "Middle child", "Last born"], weight: 1, dimension: "other" },
  { id: "nik-about", category: "Personality", pillars: LFN, type: "short_text", prompt: "One thing people should know about you before meeting. (Shown to people you match with.)", weight: 1, dimension: "other" },
  { id: "pers-flaw", category: "Personality", pillars: LFN, type: "short_text", prompt: "A flaw you are upfront about. (Shown to people you match with.)", weight: 1, dimension: "other" },
];
