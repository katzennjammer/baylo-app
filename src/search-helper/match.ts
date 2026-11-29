import type { BrowseFilters } from "../api/browse";
import type { Category } from "../api/post";
import { BRACKET_COUNT, bracketOf, bracketRange, type Bracket } from "../lib/brackets";
import {
  WANTED_KEYWORDS,
  buildKeywordTable,
  normalise,
  scanCategories,
} from "../post/wanted-keywords";

/**
 * The free search helper: typed words in, Marketplace filters out.
 * Deterministic, on the phone, no model and no request.
 *
 * ── WHAT IT UNDERSTANDS, EXACTLY ────────────────────────────────────────────
 *
 * Only what is written below. Categories come from the SAME keyword table the
 * post wizard reads "what are you hoping to get" with (wanted-keywords.ts),
 * plus a handful of search-only words. Around them, a short list of modifiers,
 * each one an explicit pattern:
 *
 *   value      "under 50 leaves", "over 1000", "between 1000 and 2000 leaves",
 *              "around 300 leaves", "bracket 3", "brackets 2 to 4", "cheap"
 *   condition  "brand new", "like new", "good condition", "for parts"...
 *   shops      "from shops", "store", "sari-sari", "cooperative", "farm"...
 *   perishable "fresh", "ulam", "home cooked"...
 *
 * There is no grammar and no negation: "not shoes" matches Fashion. That is
 * the honest limit of a keyword table, and the helper says so on screen -- it
 * shows what it understood as removable chips, and lists the words it did not
 * use, rather than pretending it understood the sentence.
 *
 * ── VALUE IS BRACKETS, AND ONLY BRACKET EDGES LEAVE ─────────────────────────
 *
 * "Under 50 Leaves" becomes Bracket 1 and is sent as that bracket's ceiling,
 * 100 -- never as 50. The FilterSheet's rule, for the FilterSheet's reason: a
 * range that can land on any number lets somebody narrow it until a listing
 * drops out and read its exact value off the edge.
 *
 * ── PURE ────────────────────────────────────────────────────────────────────
 *
 * Type-only imports from the API modules, so this file runs in Node
 * (scripts/verify-search-helper.ts) as well as on the phone. Labels for the
 * chips are resolved by the component, not here.
 */

/** What the helper decided, in its own vocabulary: brackets, not Leaves. */
export interface HelperFilters {
  categories: Category[];
  minBracket: Bracket | null;
  maxBracket: Bracket | null;
  condition: string | null;
  orgsOnly: boolean;
  businessCategories: string[];
  perishable: boolean | null;
  /** One word, only when no category was found. See pickQuery(). */
  q: string | null;
}

export interface HelperMatch {
  filters: HelperFilters;
  /** Words it read and did not use, in the order they were typed. */
  ignored: string[];
  /** Things it recognised but cannot do, said plainly (e.g. "near me"). */
  notes: string[];
  /** False when nothing at all was recognised: the "try simpler words" case. */
  understood: boolean;
  /**
   * Small talk or a question about Baylo instead of a search ("hi",
   * "thanks", "how do I trade?"). When set, the helper answers with
   * talkReply(talk) and runs no search.
   */
  talk: HelperTalk | null;
}

export type HelperTalk =
  | "greeting"
  | "thanks"
  | "bye"
  | "yes"
  | "no"
  | "rude"
  | "who"
  | "help"
  | "gibberish"
  | "sell"
  | "people"
  | "leaves"
  | "trade"
  | "hub"
  | "bracket"
  | "safety"
  | "all"
  | "laugh"
  | "howareyou"
  | "bored"
  | "free"
  | "gift";

export const EMPTY_HELPER_FILTERS: HelperFilters = {
  categories: [],
  minBracket: null,
  maxBracket: null,
  condition: null,
  orgsOnly: false,
  businessCategories: [],
  perishable: null,
  q: null,
};

/** Mirrors the server's MAX_CATEGORIES; /browse refuses a sixth. */
const MAX_CATEGORIES = 5;

/**
 * Words the post wizard's table leaves out that a SEARCH plainly means.
 * "Something for my kid" is Kids & Toys when you are looking for it; the
 * wizard's field asks what a poster wants in return, where "kid" is rarer.
 */
const SEARCH_EXTRA_KEYWORDS: Partial<Record<Category, readonly string[]>> = {
  TOYS: [
    "kid", "child", "toddler", "anak", "bata", "dulaan", "plush", "teddy bear", "stuffed animal",
    "puzzle", "rubik",
  ],
  ELECTRONICS: [
    "selpon", "mobile phone", "samsung", "oppo", "vivo", "xiaomi", "realme", "infinix", "huawei",
    "macbook", "keyboard", "mouse", "cable", "usb", "pocket wifi", "radio", "calculator", "flash drive",
    "hard drive", "ssd", "earphones", "gadgets",
  ],
  CLOTHING: ["sinina", "polo", "bestida", "pantalon", "shoes", "rubber shoes", "tsinelas", "medyas", "socks"],
  ACCESSORIES: ["relo", "cap", "ring", "singsing", "hikaw", "kwintas", "eyeglasses"],
  FURNITURE: [
    "lamesa", "silya", "bangko", "higdaan", "katre", "unlan", "habol", "kaldero", "kaldiro", "plato",
    "kutsara", "tinidor", "kettle", "dishes", "cup", "drinking glass", "baso", "fan", "aircon",
    "washing machine", "stove", "gas stove", "iron", "plantsa", "home", "house", "bahay", "balay",
  ],
  BOOKS: ["notebook", "reviewers", "bible", "dictionary", "encyclopedia"],
  ART: ["school supplies", "ballpen", "pen", "pencil", "eraser", "crayons", "crayon", "marker", "highlighter"],
  SPORTS: ["bola", "ball", "shuttlecock", "jump rope", "boxing gloves"],
  PETS: ["iro", "iring", "iring", "aso", "pusa", "fish tank"],
  PLANTS: ["tanom", "bulak", "flower", "pot plant", "bonsai"],
  FOOD: [
    "pagkaon", "sud an", "sudan", "kan on", "prutas", "gulay", "utan", "fish", "isda", "chicken",
    "manok", "pork", "baboy", "beef", "noodles", "pancit", "cake", "cookie", "dessert", "kakanin",
    "drinks", "juice", "milk", "gatas", "bigas", "tinapay", "pandesal", "pan de sal", "apple",
    "banana", "saging", "mango", "mangga", "mansanas", "biscuit", "chocolate", "candy", "groceries",
    "grocery", "baon",
  ],
};

const TABLE = buildKeywordTable(mergeTables(WANTED_KEYWORDS, SEARCH_EXTRA_KEYWORDS));

function mergeTables(
  a: Partial<Record<Category, readonly string[]>>,
  b: Partial<Record<Category, readonly string[]>>,
): Partial<Record<Category, readonly string[]>> {
  const out: Partial<Record<Category, readonly string[]>> = { ...a };
  for (const [k, words] of Object.entries(b) as [Category, readonly string[]][]) {
    out[k] = [...(out[k] ?? []), ...words];
  }
  return out;
}

/* ─────────────────────────── modifiers ─────────────────────────── */

/**
 * Longest phrases first within each list, because a match blanks its words:
 * "like new" must be read before "new" can claim half of it.
 */
const CONDITION_PHRASES: readonly [string, string][] = [
  ["brand new", "NEW"],
  ["brandnew", "NEW"],
  ["bnew", "NEW"],
  ["good as new", "LIKE_NEW"],
  ["slightly used", "LIKE_NEW"],
  ["gently used", "LIKE_NEW"],
  ["mint", "LIKE_NEW"],
  ["bag o", "NEW"],
  ["bago", "NEW"],
  ["defective", "POOR"],
  ["damaged", "POOR"],
  ["guba", "POOR"],
  ["like new", "LIKE_NEW"],
  ["almost new", "LIKE_NEW"],
  ["barely used", "LIKE_NEW"],
  ["good condition", "GOOD"],
  ["fair condition", "FAIR"],
  ["for parts", "POOR"],
  ["sealed", "NEW"],
  ["new", "NEW"],
  ["broken", "POOR"],
  ["sira", "POOR"],
];

/** Kinds of shop. Each one also means "from shops". */
const SHOP_TYPE_PHRASES: readonly [string, string][] = [
  ["sari sari store", "SARI_SARI"],
  ["sari sari", "SARI_SARI"],
  ["sarisari", "SARI_SARI"],
  ["repair shop", "ELECTRONICS_REPAIR"],
  ["non profit", "NONPROFIT"],
  ["nonprofit", "NONPROFIT"],
  ["charity", "NONPROFIT"],
  ["cooperative", "COOPERATIVE"],
  ["kooperatiba", "COOPERATIVE"],
  ["co op", "COOPERATIVE"],
  ["coop", "COOPERATIVE"],
  ["handicraft", "HANDICRAFT"],
  ["farmers", "AGRICULTURE"],
  ["farmer", "AGRICULTURE"],
  ["farm", "AGRICULTURE"],
];

const SHOP_WORDS: readonly string[] = [
  "organizations", "organisations", "organization", "organisation", "businesses",
  "business", "tindahan", "stores", "store", "shops", "shop", "orgs", "msme",
];

const PERISHABLE_PHRASES: readonly string[] = [
  "lutong bahay", "home cooked", "homecooked", "baked today", "perishables", "perishable",
  "freshly made", "freshly", "homemade", "home made", "fresh", "ulam", "luto", "lutong",
];

/** "Cheap" with no number: the bottom two brackets. */
const CHEAP_WORDS: readonly string[] = [
  "inexpensive", "affordable", "budget", "cheapest", "cheaper", "cheap", "murang", "mura", "barato",
  "lowest", "low value", "sulit",
];
/** "Expensive" with no number: Bracket 7 and up. */
const PRICEY_WORDS: readonly string[] = [
  "expensive", "high end", "highend", "high value", "luxury", "pricey", "mahal", "mahalon",
];
const PRICEY_MIN_BRACKET: Bracket = 7;
const CHEAP_MAX_BRACKET: Bracket = 2;

/** Recognised, not supported here -- said in a note, not silently dropped. */
const NEARBY_PHRASES: readonly string[] = ["near me", "nearby", "malapit", "close to me", "duol", "around here"];

/** Words that carry no search meaning, English and everyday Filipino. */
const STOPWORDS = new Set([
  "a", "an", "the", "some", "any", "something", "anything", "stuff", "things", "thing", "item",
  "items", "i", "im", "me", "my", "we", "our", "you", "your", "want", "wants", "need", "needs",
  "looking", "look", "find", "search", "show", "get", "buy", "trade", "swap", "have", "has",
  "for", "of", "to", "in", "on", "at", "with", "and", "or", "from", "by", "that", "this", "is",
  "are", "be", "it", "its", "please", "pls", "po", "can", "could", "would", "like", "just",
  "only", "also", "very", "really", "good", "nice", "used", "secondhand", "second", "hand",
  "preloved", "pre", "loved", "leaves", "leaf", "lvs", "condition", "ang", "ng", "mga", "sa",
  "na", "yung", "ung", "ko", "ako", "gusto", "hanap", "naghahanap", "may", "meron", "dito",
  "lang", "sana", "para", "kay", "si", "ba", "magkano", "how", "much", "many", "what", "where",
  "who", "which", "s", "t", "help", "tulong", "birthday", "gift", "gifts", "regalo", "present",
  // Everyday Bisaya and chat filler.
  "pangita", "nangita", "mangita", "pangitaa", "nako", "ako", "akong", "naa", "unsa", "palihug",
  "plz", "unta", "gyud", "jud", "ra", "og", "ug", "ni", "kini", "kana", "imong", "mo", "ka", "kaayo",
  "bai", "bro", "sis", "maam", "sir", "pre", "dol", "day", "teh", "tol", "lods", "idol", "boss",
  "pa", "pwede", "puwede", "pde", "pwd", "kuha", "kuhaon", "buy", "bili", "palit", "mopalit",
  "trade", "exchange", "barter", "ilisan", "baylo", "baylohan", "available", "avail", "sale",
  "listing", "listings", "anyone", "someone", "got", "there", "do", "does", "any", "else",
  "maybe", "kind", "type", "sort", "lot", "lots", "one", "ones", "piece", "pieces", "pcs", "pc s",
  "new", "old", "bit", "little", "big", "small", "ok", "okay", "hello", "hi", "hey",
  "u", "ur", "moy", "nimo", "ninyo", "nyo", "kayo", "mi", "kami", "namo", "size", "pro", "max",
  "medium", "large", "xl", "xs", "girlfriend", "boyfriend", "gf", "bf", "mom", "mama", "nanay", "mommy",
  "dad", "papa", "tatay", "daddy", "friend", "friends", "wife", "husband", "crush", "sister", "brother",
  "lola", "lolo", "tonight", "today", "now", "asap", "urgent", "school", "work", "office", "use",
  "pls", "thanks", "nga", "nang",
]);

/* ─────────────────────────── small talk ─────────────────────────── */

/**
 * Not searches. Read before anything else and blanked out, so "hi, I need a
 * bike" still searches bikes, and a plain "hi" gets a hello instead of a
 * search for the word "hi". Each list is whole words or phrases.
 */
const SOCIAL: readonly [HelperTalk, readonly string[]][] = [
  ["howareyou", [
    "how are you", "how r u", "how are u", "hows it going", "how s it going", "kumusta ka",
    "kamusta ka", "musta ka", "kumusta ka na", "kamusta ka na",
  ]],
  ["all", [
    "show me everything", "everything", "anything", "whatever", "what s new", "whats new",
    "what s available", "whats available", "latest", "newest", "bahala na", "all",
  ]],
  ["laugh", ["hahaha", "hahah", "haha", "hehehe", "hehe", "lol", "lmao", "xd", "lmfao", "rofl"]],
  ["bored", ["i m bored", "im bored", "bored", "boring", "nothing much", "nothing"]],
  ["free", ["for free", "free stuff", "freebie", "freebies", "free", "libre", "giveaway"]],
  ["who", [
    "who are you", "what are you", "are you a bot", "are you ai", "are you an ai", "are you real",
    "are you human", "are you a person", "what is your name", "whats your name", "your name",
    "kinsa ka", "sino ka",
  ]],
  ["rude", [
    "putang ina", "putangina", "tang ina", "tangina", "pakyu", "fuck you", "fuck", "fck", "shit",
    "wtf", "damn", "stupid", "dumb", "useless", "idiot", "bobo", "tanga", "gago", "inutil", "yawa",
    "piste", "pisti", "buang", "bwisit", "bwiset", "letse", "leche", "you suck", "sucks", "trash",
  ]],
  ["thanks", [
    "thank you so much", "thank you", "thanks a lot", "maraming salamat", "salamat kaayo", "thanks",
    "thank", "thx", "tnx", "ty", "tysm", "salamat", "salamuch", "nice one", "great", "awesome",
    "cool", "perfect",
  ]],
  ["bye", [
    "good bye", "goodbye", "bye bye", "bye", "babay", "see you", "see ya", "ingat", "later",
    "gtg",
  ]],
  ["greeting", [
    "good morning", "good afternoon", "good evening", "good day", "maayong buntag", "maayong udto",
    "maayong hapon", "maayong gabii", "magandang umaga", "magandang hapon", "magandang gabi",
    "hello there", "hi there", "hey there", "kumusta", "kamusta", "musta", "hello", "helo",
    "hellow", "hii", "hiii", "hiya", "hey", "heyy", "hi", "yo", "sup", "wassup", "whats up",
    "uy", "oy", "hoy", "gm", "testing", "test",
  ]],
  ["no", ["never mind", "nevermind", "nvm", "no thanks", "nope", "cancel", "ayaw lang", "wag na", "no"]],
  ["yes", ["okay", "oki", "okie", "ok", "yes", "yeah", "yep", "yup", "sure", "sige", "oo", "go"]],
];

/** Questions about Baylo, answered instead of searched. Need a question word too. */
const TOPICS: readonly [HelperTalk, readonly string[]][] = [
  ["sell", [
    "sell", "selling", "post", "posting", "list my", "put up", "upload", "ibaligya", "baligya",
    "ibenta", "benta", "magbenta",
  ]],
  ["people", [
    "find a person", "find someone", "find user", "find a user", "find my friend", "username",
    "user name", "a profile", "profile", "follow",
  ]],
  ["hub", ["safe hub", "safe hubs", "hub", "hubs", "meetup", "meet up", "where to meet", "meeting place"]],
  ["bracket", ["bracket", "brackets"]],
  ["leaves", ["leaves", "leaf", "points", "coins", "credits", "currency", "value", "worth"]],
  ["trade", ["trade", "trading", "offer", "offers", "swap", "barter", "exchange", "baylo"]],
  ["safety", ["scam", "scammer", "safe", "legit", "report", "fake", "trust"]],
];

const HELP_PHRASES: readonly string[] = [
  "help", "help me", "tulong", "tabang", "what can you do", "what do you do", "how does this work",
  "how to use", "how to use this", "how do i use", "how do i use this", "how do you work", "tips",
  "guide", "commands", "what to type", "what should i type",
];

const QUESTION_WORDS: readonly string[] = [
  "where", "nearest", "closest",
  "how", "what", "why", "when", "can i", "do i", "is it", "paano", "pano", "unsaon", "unsay",
  "unsa", "asa", "ngano", "explain", "what s", "whats", "tell me about", "meaning", "mean",
];

/** Selling never searches, question word or not: "I want to sell my bike". */
const SELL_ALWAYS: readonly string[] = ["sell my", "selling my", "i want to sell", "ibaligya", "ibenta", "magbenta"];

const has = (text: string, phrase: string) => text.includes(` ${phrase} `);

/** Keyboard mash: no vowels, a letter three times running, or absurdly long. */
function isGibberish(word: string): boolean {
  if (/^\d+$/.test(word)) return false;
  if (word.length > 20) return true;
  if (/(.)\1\1/.test(word)) return true;
  if (/[bcdfghjklmnpqrstvwxz]{6}/.test(word)) return true;
  return word.length >= 4 && !/[aeiouy]/.test(word);
}

/* ─────────────────────────── typos ─────────────────────────── */

/** Levenshtein distance, stopping early past `max`. */
function editDistance(a: string, b: string, max: number): number {
  if (Math.abs(a.length - b.length) > max) return max + 1;
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i);
  for (let i = 1; i <= a.length; i++) {
    const cur = [i];
    let best = i;
    for (let j = 1; j <= b.length; j++) {
      const v = Math.min(prev[j]! + 1, cur[j - 1]! + 1, prev[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1));
      cur.push(v);
      if (v < best) best = v;
    }
    if (best > max) return max + 1;
    prev = cur;
  }
  return prev[b.length]!;
}

/** Baylo's own words: never "corrected" into an item ("bracket" is not "racket"). */
const FUZZY_SKIP = new Set([
  "bracket", "brackets", "leaves", "offer", "offers", "trade", "trades", "hubs", "value", "worth",
  "premium", "quest", "quests", "badge", "level", "points", "seller", "owner", "baylo",
]);

/** Single-word keywords, for the typo pass. */
const SINGLE_WORDS: readonly { word: string; category: Category }[] = TABLE.filter((e) => !e.phrase.includes(" ")).map(
  (e) => ({ word: e.phrase, category: e.category }),
);

/**
 * "sneakrs" -> sneaker. Short words are left alone: at four letters one edit
 * turns "bake" into "bike". Five to seven letters allow one edit, eight and
 * up allow two.
 */
function fuzzyCategory(word: string): { category: Category; word: string } | null {
  if (word.length < 5 || /\d/.test(word) || FUZZY_SKIP.has(word)) return null;
  const max = word.length >= 8 ? 2 : 1;
  let best: { category: Category; word: string; d: number } | null = null;
  for (const k of SINGLE_WORDS) {
    if (k.word.length < 4) continue;
    for (const form of [k.word, `${k.word}s`]) {
      const d = editDistance(word, form, max);
      if (d <= max && (best === null || d < best.d)) best = { category: k.category, word: k.word, d };
    }
  }
  return best ? { category: best.category, word: best.word } : null;
}

/* ─────────────────────────── scanning ─────────────────────────── */

/** Blanks `phrase` (whole words) out of the padded text; true if it was there. */
function take(text: { v: string }, phrase: string): boolean {
  const needle = ` ${phrase} `;
  const at = text.v.indexOf(needle);
  if (at === -1) return false;
  text.v = text.v.slice(0, at + 1) + " ".repeat(phrase.length) + text.v.slice(at + 1 + phrase.length);
  return true;
}

/** Runs a regex over the padded text, blanking each match; returns the matches. */
function takeAll(text: { v: string }, re: RegExp): RegExpExecArray[] {
  const found: RegExpExecArray[] = [];
  const global = new RegExp(re.source, "g");
  let m: RegExpExecArray | null;
  while ((m = global.exec(text.v)) !== null) found.push(m);
  for (const m2 of found) {
    text.v = text.v.slice(0, m2.index) + " ".repeat(m2[0].length) + text.v.slice(m2.index + m2[0].length);
  }
  return found;
}

const clampBracket = (n: number): Bracket => Math.min(Math.max(Math.trunc(n), 1), BRACKET_COUNT);
const LEAVES = "(?: leaves| leaf| lvs| l)?";

/** Value phrases, most specific first. Numbers are Leaves unless "bracket" says otherwise. */
function readValue(text: { v: string }, f: HelperFilters) {
  const setRange = (a: Bracket, b: Bracket) => {
    f.minBracket = Math.min(a, b);
    f.maxBracket = Math.max(a, b);
  };

  // "bracket 3", "brackets 2 to 4", "bracket 2 and 4"
  for (const m of takeAll(text, / brackets? (\d+)(?: (?:to|and|hanggang) (\d+))?(?= )/)) {
    const a = clampBracket(Number(m[1]));
    setRange(a, m[2] ? clampBracket(Number(m[2])) : a);
  }
  // "between 1000 and 2000 leaves", "from 100 to 300"
  for (const m of takeAll(text, new RegExp(` (?:between|from) (\\d+) (?:and|to) (\\d+)${LEAVES}(?= )`))) {
    setRange(bracketOf(Number(m[1])), bracketOf(Number(m[2])));
  }
  // "1000 to 2000 leaves", "1000 2000 leaves" (a hyphen normalises to a space)
  for (const m of takeAll(text, / (\d+) (?:to )?(\d+) (?:leaves|leaf|lvs)(?= )/)) {
    setRange(bracketOf(Number(m[1])), bracketOf(Number(m[2])));
  }
  // STRICT bounds exclude the number itself, which matters exactly at a
  // bracket edge: 12000 is the top of Bracket 9, so "over 12000" is Bracket
  // 10, and "under 101" is still Bracket 1. INCLUSIVE bounds keep it.
  //
  // "under 50", "less than 100"
  for (const m of takeAll(text, new RegExp(` (?:under|below|less than|wala pang) (\\d+)${LEAVES}(?= )`))) {
    f.maxBracket = bracketOf(Math.max(Number(m[1]) - 1, 0));
  }
  // "up to 300 leaves", "at most 500"
  for (const m of takeAll(
    text,
    new RegExp(` (?:up to|upto|max|maximum|at most|within|hanggang) (\\d+)${LEAVES}(?= )`),
  )) {
    f.maxBracket = bracketOf(Number(m[1]));
  }
  // "over 1000", "more than 500"
  for (const m of takeAll(text, new RegExp(` (?:over|above|more than|higher than) (\\d+)${LEAVES}(?= )`))) {
    f.minBracket = bracketOf(Number(m[1]) + 1);
  }
  // "at least 500 leaves"
  for (const m of takeAll(text, new RegExp(` (?:at least|min|minimum) (\\d+)${LEAVES}(?= )`))) {
    f.minBracket = bracketOf(Number(m[1]));
  }
  // "around 300 leaves", "300 leaves"
  for (const m of takeAll(text, / (?:around |about |mga |nasa )?(\d+) (?:leaves|leaf|lvs)(?= )/)) {
    setRange(bracketOf(Number(m[1])), bracketOf(Number(m[1])));
  }
  // "cheap" only when no number already said it.
  const cheap = CHEAP_WORDS.some((w) => take(text, w));
  if (cheap && f.maxBracket === null) f.maxBracket = CHEAP_MAX_BRACKET;
  const pricey = PRICEY_WORDS.some((w) => take(text, w));
  if (pricey && f.minBracket === null) f.minBracket = PRICEY_MIN_BRACKET;

  // A lower bound above the upper one: keep what was said last as the
  // tighter side rather than send /browse an inverted range.
  if (f.minBracket !== null && f.maxBracket !== null && f.minBracket > f.maxBracket) {
    setRange(f.minBracket, f.maxBracket);
  }
}

/**
 * The one-word search, when the text named no category at all.
 *
 * /browse matches `q` as ONE substring of a title, description or shop name,
 * so a phrase finds nothing. The longest remaining word is the likeliest noun
 * ("drone", "ukulele"). With a category found, no `q` is set: an adjective
 * like "comfy" would narrow a good category search to nothing.
 */
function pickQuery(words: readonly string[]): string | null {
  // Longer than any real word is noise, and /browse refuses a q over 100.
  const candidates = words.filter((w) => w.length >= 3 && w.length <= MAX_Q_CHARS && !/^\d+$/.test(w));
  if (candidates.length === 0) return null;
  return [...candidates].sort((a, b) => b.length - a.length)[0];
}

const MAX_Q_CHARS = 40;

export function matchSearch(input: string): HelperMatch {
  const f: HelperFilters = { ...EMPTY_HELPER_FILTERS, categories: [], businessCategories: [] };
  const notes: string[] = [];
  const text = { v: normalise(input) };
  const whole = text.v;
  const none = (talk: HelperTalk | null): HelperMatch => ({ filters: f, ignored: [], notes: [], understood: false, talk });

  if (/^\s*\?+\s*$/.test(input)) return none("help");
  // Emoji or punctuation only.
  if (whole.trim() === "") return none(input.trim() ? "gibberish" : null);
  // "@maria": a person, which the top bar's search finds.
  if (/^\s*@\w/.test(input)) return none("people");
  // "What can you do?", "?", "help".
  const core = whole.replace(/ (?:pls|please|plz|po|naman|palihug|chiggy) /g, " ").replace(/ (?:pls|please|plz|po|naman|palihug|chiggy) /g, " ").trim();
  if (/^\s*\?+\s*$/.test(input) || HELP_PHRASES.includes(core)) return none("help");
  if (SELL_ALWAYS.some((p) => has(whole, p))) return none("sell");
  let topic: HelperTalk | null = null;
  if (QUESTION_WORDS.some((q) => has(whole, q)) || input.includes("?")) {
    topic = TOPICS.find(([, words]) => words.some((w) => has(whole, w)))?.[0] ?? null;
  }

  // "not shoes", "no clothes", "except books": leave that kind out.
  const skipped: string[] = [];
  text.v = text.v.replace(/ (?:not|no|except|without|dili|ayaw|di|hindi) ([a-z]+(?: [a-z]+)?)(?= )/g, (m, words: string) => {
    for (const candidate of [words, words.split(" ")[0]!]) {
      if (scanCategories(candidate, TABLE).categories.length > 0) {
        skipped.push(candidate);
        return " ".repeat(m.length - (words.length - candidate.length)) + words.slice(candidate.length);
      }
    }
    return m;
  });
  if (skipped.length) notes.push(`Left out ${skipped.map((w) => `"${w}"`).join(", ")}, like you said.`);

  // Small talk is read and blanked first; what is left may still be a search.
  let social: HelperTalk | null = null;
  for (const [talk, phrases] of SOCIAL) {
    for (const ph of phrases) {
      if (take(text, ph) && social === null) social = talk;
    }
  }

  // Pesos: Baylo counts in Leaves. "500 pesos" / "php 500" / "p500" are read as Leaves.
  let pesos = false;
  text.v = text.v.replace(/ (?:php|p) (\d+)(?= )/g, (_m, n: string) => ((pesos = true), ` ${n} leaves`));
  text.v = text.v.replace(/ p(\d+)(?= )/g, (_m, n: string) => ((pesos = true), ` ${n} leaves`));
  text.v = text.v.replace(/ (\d+) ?(?:pesos|peso|php|piso)(?= )/g, (_m, n: string) => ((pesos = true), ` ${n} leaves`));
  text.v = text.v.replace(/ (\d+) ?k(?= )/g, (_m, n: string) => ` ${Number(n) * 1000} `);
  if (pesos) notes.push("Baylo uses Leaves, not pesos, so I read that number as Leaves.");

  if (NEARBY_PHRASES.some((p) => take(text, p))) {
    notes.push("Nearby search isn't something I can do. Use the map in Marketplace for that.");
  }

  readValue(text, f);

  for (const [phrase, value] of SHOP_TYPE_PHRASES) {
    if (take(text, phrase) && !f.businessCategories.includes(value)) f.businessCategories.push(value);
  }
  if (SHOP_WORDS.some((w) => take(text, w)) || f.businessCategories.length > 0) f.orgsOnly = true;

  if (PERISHABLE_PHRASES.some((p) => take(text, p))) f.perishable = true;

  for (const [phrase, value] of CONDITION_PHRASES) {
    if (take(text, phrase) && f.condition === null) f.condition = value;
  }

  const scanned = scanCategories(text.v, TABLE);
  f.categories = scanned.categories.slice(0, MAX_CATEGORIES);

  let leftovers = scanned.rest
    .trim()
    .split(/\s+/)
    .filter((w) => w !== "" && !STOPWORDS.has(w));

  // Typos, only for words nothing else claimed.
  const fixed: string[] = [];
  leftovers = leftovers.filter((w) => {
    const hit = fuzzyCategory(w);
    if (!hit) return true;
    if (!f.categories.includes(hit.category) && f.categories.length < MAX_CATEGORIES) f.categories.push(hit.category);
    fixed.push(`"${w}" as "${hit.word}"`);
    return false;
  });
  if (fixed.length) notes.push(`Read ${fixed.join(", ")}.`);

  const mash = leftovers.filter(isGibberish);
  leftovers = leftovers.filter((w) => !isGibberish(w));

  if (f.categories.length === 0) f.q = pickQuery(leftovers);
  const ignored = [...leftovers.filter((w) => w !== f.q), ...mash];

  const understood =
    f.categories.length > 0 ||
    f.minBracket !== null ||
    f.maxBracket !== null ||
    f.condition !== null ||
    f.orgsOnly ||
    f.perishable !== null ||
    f.q !== null;

  // A question about Baylo ("what are safe hubs?") is answered, unless it
  // also named something real to search for ("how much are bikes?").
  const onlyWord = f.q !== null && f.categories.length === 0 && f.minBracket === null && f.maxBracket === null &&
    f.condition === null && !f.orgsOnly && f.perishable === null;
  if (topic && (!understood || onlyWord)) return none(topic);
  if (!understood) {
    const gift = ["gift", "gifts", "regalo", "present", "birthday", "bday", "anniversary", "christmas", "pasko"].some((w) => has(whole, w));
    const talk: HelperTalk | null = social ?? (gift ? "gift" : mash.length > 0 ? "gibberish" : null);
    return { filters: f, ignored: [...new Set(ignored)], notes: [], understood: false, talk };
  }
  return { filters: f, ignored: [...new Set(ignored)], notes, understood, talk: null };
}

/** Chiggy's answer to small talk and questions about Baylo. */
export function talkReply(talk: HelperTalk): string {
  switch (talk) {
    case "greeting":
      return 'Hi! Tell me what you\'re looking for, like "rice cooker", "shoes under 300 leaves" or "fresh food".';
    case "thanks":
      return "You're welcome! Type anything else you're looking for.";
    case "bye":
      return "Bye! Tap × to close. Your last search stays here for next time.";
    case "yes":
      return 'Okay! What should I look for? Name a thing, like "bag" or "books".';
    case "no":
      return "No problem. Type something whenever you're ready.";
    case "rude":
      return 'Sorry, I\'m not getting it right. I\'m a simple helper that looks for words like "phone", "cheap" or "like new". Try one of those, or a chip below.';
    case "who":
      return "I'm Chiggy! I look through Baylo's listings for you. I'm not a person or an AI. I just read the words you type and turn them into a search.";
    case "help":
      return 'I look through listings for you. Tell me:\n• a thing: "bike", "rice cooker"\n• a value: "cheap", "under 500 leaves", "bracket 3"\n• a condition: "brand new", "like new"\n• where from: "from shops", "fresh food"';
    case "gibberish":
      return 'I didn\'t catch that. Try one or two words for the thing you want, like "guitar" or "kitchen stuff".';
    case "sell":
      return 'To put something up, tap "What are you trading today?" on Home. I can only help you find things that are already listed.';
    case "people":
      return "To find a person or a shop, use the search button at the top of the screen. I only look through listings.";
    case "leaves":
      return "Leaves are how Baylo measures value. Every listing sits in a bracket of Leaves, and you can offer on anything up to one bracket above your best item.";
    case "bracket":
      return 'Brackets group listings by value, from Bracket 1 up to Bracket 10. You can offer up to one bracket above your best item. Try "bracket 3" or "cheap".';
    case "trade":
      return "Open a listing and tap Send offer. You pick what you'll give and a Safe Hub to meet at, then the owner accepts or declines.";
    case "hub":
      return "Safe Hubs are public places set for meetups. Each listing shows its hubs, and you pick one when you send your offer. Market's map view shows them all.";
    case "all":
      return 'Everything is in Market. Tell me one thing to narrow it down, like "bags", "under 200 leaves" or "from shops".';
    case "laugh":
      return "Haha! What can I find for you?";
    case "howareyou":
      return "I'm doing great, thanks for asking! What are you looking for today?";
    case "bored":
      return 'Let\'s find you something fun! Try "board games", "books" or "art supplies".';
    case "free":
      return 'Baylo is for trading, so nothing is free. Try "cheap" to see the lowest brackets.';
    case "gift":
      return 'Nice! What do they like? Try something like "perfume", "watch", "books" or "plushie".';
    case "safety":
      return "Meet only at a Safe Hub, check the item before you hand anything over, and use ··· on a listing to report it.";
  }
}

/** The helper's filters as /api/v1/browse filters: brackets become their edges. */
export function toBrowseFilters(f: HelperFilters): BrowseFilters {
  return {
    ...(f.q ? { q: f.q } : {}),
    categories: f.categories,
    condition: f.condition,
    // The bracket's own bounds, exactly as FilterSheet's Apply sends them.
    minLeaves: f.minBracket !== null ? bracketRange(f.minBracket).min : null,
    maxLeaves: f.maxBracket !== null ? bracketRange(f.maxBracket).max : null,
    orgsOnly: f.orgsOnly,
    businessCategories: f.orgsOnly ? f.businessCategories : [],
    perishable: f.perishable,
  };
}

/* ─────────────────────────── chips ─────────────────────────── */

/**
 * One "understood as" chip. `key` identifies what removing it clears; the
 * component turns `kind` + `value` into a label.
 */
export type HelperChip =
  | { key: string; kind: "category"; value: Category }
  | { key: string; kind: "value"; min: Bracket | null; max: Bracket | null }
  | { key: string; kind: "condition"; value: string }
  | { key: string; kind: "shops" }
  | { key: string; kind: "shopType"; value: string }
  | { key: string; kind: "perishable" }
  | { key: string; kind: "q"; value: string };

export function chipsOf(f: HelperFilters): HelperChip[] {
  const chips: HelperChip[] = [];
  for (const c of f.categories) chips.push({ key: `category:${c}`, kind: "category", value: c });
  if (f.q) chips.push({ key: "q", kind: "q", value: f.q });
  if (f.minBracket !== null || f.maxBracket !== null) {
    chips.push({ key: "value", kind: "value", min: f.minBracket, max: f.maxBracket });
  }
  if (f.condition) chips.push({ key: "condition", kind: "condition", value: f.condition });
  // A shop type already says "shops"; a separate "From shops" chip beside it
  // would be removable while the type chip still implied it.
  if (f.orgsOnly && f.businessCategories.length === 0) chips.push({ key: "shops", kind: "shops" });
  for (const b of f.businessCategories) chips.push({ key: `shopType:${b}`, kind: "shopType", value: b });
  if (f.perishable) chips.push({ key: "perishable", kind: "perishable" });
  return chips;
}

/** `f` with one chip's filter removed. */
export function withoutChip(f: HelperFilters, chip: HelperChip): HelperFilters {
  switch (chip.kind) {
    case "category":
      return { ...f, categories: f.categories.filter((c) => c !== chip.value) };
    case "q":
      return { ...f, q: null };
    case "value":
      return { ...f, minBracket: null, maxBracket: null };
    case "condition":
      return { ...f, condition: null };
    case "shops":
      return { ...f, orgsOnly: false, businessCategories: [] };
    case "shopType": {
      const businessCategories = f.businessCategories.filter((b) => b !== chip.value);
      // The last shop type going leaves "from shops" on, shown as its own chip.
      return { ...f, businessCategories };
    }
    case "perishable":
      return { ...f, perishable: null };
  }
}

/** The value chip's words: "Bracket 1 or lower", "Brackets 5 to 6", "Bracket 3 and up". */
export function valueChipLabel(min: Bracket | null, max: Bracket | null): string {
  if (min !== null && max !== null) {
    return min === max ? `Bracket ${min}` : `Brackets ${min} to ${max}`;
  }
  if (max !== null) return max === 1 ? "Bracket 1" : `Bracket ${max} or lower`;
  if (min !== null) return min === BRACKET_COUNT ? `Bracket ${min}` : `Bracket ${min} and up`;
  return "";
}
