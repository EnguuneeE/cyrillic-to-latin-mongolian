import {
  MONGOLIAN_DICTIONARY,
  CHAT_SHORTHAND,
  FRONT_VOWEL_STEMS,
} from "./dictionary.js";

const FRONT_CYRILLIC_VOWELS = /[эөүеЭӨҮЕ]/;
const BACK_CYRILLIC_VOWELS = /[аоуяёАОУЯЁ]/;
const NEUTRAL_ONLY_CYRILLIC = /[ийИЙ]/;

/**
 * Normalize common Latin typing variants to canonical lookup form.
 * e.g. kh -> h, x -> h, w -> v, zh -> j, standalone c (not ch) -> ts
 */
function normalizeLookupKey(word) {
  return word
    .toLowerCase()
    .replace(/kh/g, "h")
    .replace(/x/g, "h")
    .replace(/w/g, "v")
    .replace(/zh/g, "j")
    .replace(/c(?!h)/g, "ts");
}

/**
 * Apply the original Latin word's casing pattern to a Cyrillic candidate.
 */
function applyCasing(source, target) {
  const lettersOnly = source.replace(/[^a-zA-ZöüÖÜ]/g, "");
  if (!lettersOnly) return target;

  if (lettersOnly.length > 1 && lettersOnly === lettersOnly.toUpperCase()) {
    return target.toUpperCase();
  }

  const firstChar = lettersOnly[0];
  if (firstChar === firstChar.toUpperCase() && firstChar !== firstChar.toLowerCase()) {
    return target.charAt(0).toUpperCase() + target.slice(1);
  }

  return target;
}

/**
 * Check if a Latin word explicitly specifies front/back vowel harmony.
 * Returns "front" | "back" | "ambiguous".
 */
function detectVowelHarmony(stem) {
  const lower = stem.toLowerCase();

  // Explicit front-vowel markers
  if (/[öü]|o'|u'/.test(lower)) return "front";

  // Presence of 'e' (excluding standalone 'ye' followed by back vowel) signals front vowel
  const withoutYe = lower.replace(/ye/g, "");
  if (withoutYe.includes("e")) return "front";

  // Known front-vowel Mongolian stems
  const normalized = normalizeLookupKey(lower);
  for (const frontStem of FRONT_VOWEL_STEMS) {
    if (normalized.startsWith(frontStem) && normalized.length >= frontStem.length) {
      return "front";
    }
  }

  // Presence of back vowels 'a', 'ya', 'yo'
  if (lower.includes("a") || lower.includes("yo")) return "back";

  // Only contains o/u/i -> ambiguous if o or u is present
  if (/[ou]/.test(lower)) return "ambiguous";

  return "back";
}

/**
 * Rule-based transliteration of a single lowercase Latin segment into Cyrillic
 * given a vowel harmony mode ("back" or "front").
 */
function transliterateSegment(lower, harmony) {
  const oChar = harmony === "front" ? "ө" : "о";
  const uChar = harmony === "front" ? "ү" : "у";

  let result = "";
  let i = 0;

  while (i < lower.length) {
    const rest = lower.slice(i);

    // 4-char sequences
    if (rest.startsWith("shch")) {
      result += "щ";
      i += 4;
      continue;
    }

    // 2-char explicit vowel modifiers
    if (rest.startsWith("o'")) {
      result += "ө";
      i += 2;
      continue;
    }
    if (rest.startsWith("u'")) {
      result += "ү";
      i += 2;
      continue;
    }
    if (rest.startsWith("i'")) {
      result += "ь";
      i += 2;
      continue;
    }

    // 2-char consonant digraphs
    if (rest.startsWith("sh")) {
      result += "ш";
      i += 2;
      continue;
    }
    if (rest.startsWith("ch")) {
      result += "ч";
      i += 2;
      continue;
    }
    if (rest.startsWith("ts")) {
      result += "ц";
      i += 2;
      continue;
    }
    if (rest.startsWith("kh")) {
      result += "х";
      i += 2;
      continue;
    }
    if (rest.startsWith("zh")) {
      result += "ж";
      i += 2;
      continue;
    }

    // Yotated vowels
    if (rest.startsWith("ya")) {
      result += "я";
      i += 2;
      continue;
    }
    if (rest.startsWith("yo")) {
      result += "ё";
      i += 2;
      continue;
    }
    if (rest.startsWith("yu")) {
      result += "ю";
      i += 2;
      continue;
    }
    if (rest.startsWith("ye")) {
      result += "е";
      i += 2;
      continue;
    }

    // Diphthongs
    if (rest.startsWith("ai")) {
      result += "ай";
      i += 2;
      continue;
    }
    if (rest.startsWith("oi")) {
      result += oChar + "й";
      i += 2;
      continue;
    }
    if (rest.startsWith("ui")) {
      result += uChar + "й";
      i += 2;
      continue;
    }
    if (rest.startsWith("ei")) {
      result += "эй";
      i += 2;
      continue;
    }
    if (rest.startsWith("ii")) {
      result += "ий";
      i += 2;
      continue;
    }

    // Single characters
    const ch = lower[i];
    switch (ch) {
      case "a":
        result += "а";
        break;
      case "b":
        result += "б";
        break;
      case "c":
        result += "ц";
        break;
      case "d":
        result += "д";
        break;
      case "e":
        result += "э";
        break;
      case "f":
        result += "ф";
        break;
      case "g":
        result += "г";
        break;
      case "h":
      case "x":
        result += "х";
        break;
      case "i":
        result += "и";
        break;
      case "j":
        result += "ж";
        break;
      case "k":
        result += "к";
        break;
      case "l":
        result += "л";
        break;
      case "m":
        result += "м";
        break;
      case "n":
        result += "н";
        break;
      case "o":
        result += oChar;
        break;
      case "ö":
      case "q":
        result += "ө";
        break;
      case "p":
        result += "п";
        break;
      case "r":
        result += "р";
        break;
      case "s":
        result += "с";
        break;
      case "t":
        result += "т";
        break;
      case "u":
        result += uChar;
        break;
      case "ü":
        result += "ү";
        break;
      case "v":
      case "w":
        result += "в";
        break;
      case "y": {
        const prev = i > 0 ? lower[i - 1] : "";
        if (/[aeiouöü]/.test(prev)) {
          result += "й";
        } else if (i === 0) {
          result += "и";
        } else {
          result += "ы";
        }
        break;
      }
      case "z":
        result += "з";
        break;
      case "'":
        result += "ь";
        break;
      case '"':
        result += "ъ";
        break;
      default:
        result += ch;
    }
    i += 1;
  }

  return result;
}

/**
 * Convert a single Latin word to Cyrillic, returning an array of unique candidates
 * (primary choice first).
 */
function convertLatinWord(word, options = {}) {
  const { shorthand = true } = options;
  const lower = word.toLowerCase();
  const normalized = normalizeLookupKey(lower);

  // 1. Check explicit diacritics/apostrophe overrides: if user typed o', u', ö, ü,
  // skip plain dictionary overrides so their explicit choice is honored.
  const hasExplicitModifier = /[öü'"]/.test(lower);

  if (!hasExplicitModifier) {
    // Shorthand lookup
    if (shorthand && CHAT_SHORTHAND[lower]) {
      return CHAT_SHORTHAND[lower].map((cand) => applyCasing(word, cand));
    }

    // Exact dictionary lookup
    if (MONGOLIAN_DICTIONARY[lower]) {
      return MONGOLIAN_DICTIONARY[lower].map((cand) => applyCasing(word, cand));
    }

    // Normalized dictionary lookup (kh/x -> h, w -> v, c -> ts)
    if (MONGOLIAN_DICTIONARY[normalized]) {
      return MONGOLIAN_DICTIONARY[normalized].map((cand) => applyCasing(word, cand));
    }
  }

  // 2. Handle invariant suffixes like -gui (always -гүй) without polluting stem harmony
  if (lower.length > 4 && lower.endsWith("gui")) {
    const stem = lower.slice(0, -3);
    const stemCandidates = convertStem(stem);
    const results = stemCandidates.map((s) => applyCasing(word, s + "гүй"));
    return dedupe(results);
  }

  // 3. Rule-based stem conversion with vowel harmony
  const candidates = convertStem(lower);
  return dedupe(candidates.map((cand) => applyCasing(word, cand)));
}

function convertStem(lower) {
  // Check if stem itself is in dictionary (helps for compound words with -gui, etc.)
  const normalized = normalizeLookupKey(lower);
  if (!/[öü'"]/.test(lower)) {
    if (MONGOLIAN_DICTIONARY[lower]) return [...MONGOLIAN_DICTIONARY[lower]];
    if (MONGOLIAN_DICTIONARY[normalized]) return [...MONGOLIAN_DICTIONARY[normalized]];
  }

  const harmony = detectVowelHarmony(lower);

  if (harmony === "front") {
    const primary = transliterateSegment(lower, "front");
    return [primary];
  }

  if (harmony === "back") {
    const primary = transliterateSegment(lower, "back");
    return [primary];
  }

  // Ambiguous (only o/u/i): offer both back and front harmony variants
  const backVariant = transliterateSegment(lower, "back");
  const frontVariant = transliterateSegment(lower, "front");
  return dedupe([backVariant, frontVariant]);
}

function dedupe(arr) {
  return [...new Set(arr)];
}

/**
 * Determine whether a Cyrillic word expects front-vowel particles (үү, рүү, лүү).
 */
function expectsFrontParticle(cyrillicWord) {
  if (!cyrillicWord) return false;
  if (FRONT_CYRILLIC_VOWELS.test(cyrillicWord)) return true;
  if (BACK_CYRILLIC_VOWELS.test(cyrillicWord)) return false;
  // Neutral-only vowel words (like тийм, би, чи) take front particles in Mongolian
  if (NEUTRAL_ONLY_CYRILLIC.test(cyrillicWord)) return true;
  return false;
}

/**
 * Tokenize input preserving URLs, emails, numbers, punctuation, and whitespace.
 */
const TOKEN_REGEX =
  /(https?:\/\/[^\s]+|www\.[^\s]+|[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}|[a-zA-ZöüÖÜ]+(?:['"][a-zA-ZöüÖÜ']*)*)/g;

/**
 * Transliterate Latin Mongolian text into rich token array.
 */
export function latinToCyrillicTokens(text, options = {}) {
  if (!text) return [];

  const tokens = [];
  let lastIndex = 0;

  for (const match of text.matchAll(TOKEN_REGEX)) {
    const index = match.index;
    const raw = match[0];

    if (index > lastIndex) {
      tokens.push({
        type: "other",
        source: text.slice(lastIndex, index),
        text: text.slice(lastIndex, index),
        alternatives: [],
      });
    }

    // Skip URLs and emails untouched
    const isUrlOrEmail =
      /^https?:\/\//i.test(raw) || /^www\./i.test(raw) || raw.includes("@");

    if (isUrlOrEmail) {
      tokens.push({
        type: "other",
        source: raw,
        text: raw,
        alternatives: [],
      });
    } else {
      // If a trailing quote looks like a closing quote rather than soft-sign, keep it if unmatched
      const lowerRaw = raw.toLowerCase();
      let wordPart = raw;
      let trailingQuote = "";

      if (
        (raw.endsWith("'") || raw.endsWith('"')) &&
        !lowerRaw.endsWith("o'") &&
        !lowerRaw.endsWith("u'") &&
        !lowerRaw.endsWith("i'")
      ) {
        const prevToken = tokens[tokens.length - 1];
        if (prevToken && prevToken.source.endsWith(raw.slice(-1))) {
          wordPart = raw.slice(0, -1);
          trailingQuote = raw.slice(-1);
        }
      }

      const alternatives = convertLatinWord(wordPart, options);
      tokens.push({
        type: "word",
        source: wordPart,
        text: alternatives[0],
        alternatives,
      });

      if (trailingQuote) {
        tokens.push({
          type: "other",
          source: trailingQuote,
          text: trailingQuote,
          alternatives: [],
        });
      }
    }

    lastIndex = index + raw.length;
  }

  if (lastIndex < text.length) {
    tokens.push({
      type: "other",
      source: text.slice(lastIndex),
      text: text.slice(lastIndex),
      alternatives: [],
    });
  }

  // Context-aware harmony pass for particles: uu, ruu, luu, yu
  let lastCyrillicWord = "";
  for (const token of tokens) {
    if (token.type !== "word") {
      if (/[.!?\n]/.test(token.source)) {
        lastCyrillicWord = "";
      }
      continue;
    }

    const lower = token.source.toLowerCase();
    const isFrontContext = expectsFrontParticle(lastCyrillicWord);

    if (lower === "uu" || lower === "u") {
      const primary = isFrontContext ? "үү" : "уу";
      const alt = isFrontContext ? "уу" : "үү";
      token.alternatives = [
        applyCasing(token.source, primary),
        applyCasing(token.source, alt),
      ];
      token.text = token.alternatives[0];
    } else if (lower === "ruu" || lower === "ru") {
      const primary = isFrontContext ? "рүү" : "руу";
      const alt = isFrontContext ? "руу" : "рүү";
      token.alternatives = [
        applyCasing(token.source, primary),
        applyCasing(token.source, alt),
      ];
      token.text = token.alternatives[0];
    } else if (lower === "luu" || lower === "lu") {
      const primary = isFrontContext ? "лүү" : "луу";
      const alt = isFrontContext ? "луу" : "лүү";
      token.alternatives = [
        applyCasing(token.source, primary),
        applyCasing(token.source, alt),
      ];
      token.text = token.alternatives[0];
    }

    lastCyrillicWord = token.text;
  }

  return tokens;
}

/**
 * Transliterate Latin Mongolian text directly to a Cyrillic string.
 */
export function latinToCyrillic(text, options = {}) {
  return latinToCyrillicTokens(text, options)
    .map((t) => t.text)
    .join("");
}

/**
 * Reverse transliteration: Mongolian Cyrillic -> Latin (MNS 5217 / readable).
 */
const CYRILLIC_TO_LATIN_MAP = {
  а: "a",
  б: "b",
  в: "v",
  г: "g",
  д: "d",
  е: "ye",
  ё: "yo",
  ж: "j",
  з: "z",
  и: "i",
  й: "i",
  к: "k",
  л: "l",
  м: "m",
  н: "n",
  о: "o",
  ө: "ö",
  п: "p",
  р: "r",
  с: "s",
  т: "t",
  у: "u",
  ү: "ü",
  ф: "f",
  х: "kh",
  ц: "ts",
  ч: "ch",
  ш: "sh",
  щ: "shch",
  ъ: '"',
  ы: "y",
  ь: "'",
  э: "e",
  ю: "yu",
  я: "ya",
};

const CYRILLIC_PLAIN_MAP = {
  ...CYRILLIC_TO_LATIN_MAP,
  ө: "o",
  ү: "u",
  х: "h",
};

export function cyrillicToLatin(text, options = {}) {
  if (!text) return "";
  const { plainAscii = false } = options;
  const map = plainAscii ? CYRILLIC_PLAIN_MAP : CYRILLIC_TO_LATIN_MAP;

  return text.replace(/[а-яёөүА-ЯЁӨҮ]/g, (char, offset, fullStr) => {
    const lower = char.toLowerCase();
    const mapped = map[lower];
    if (!mapped) return char;

    if (char === lower) return mapped;

    // Check if the surrounding word is ALL CAPS
    const nextChar = fullStr[offset + 1] || "";
    const prevChar = fullStr[offset - 1] || "";
    const isAllCapsContext =
      (/[А-ЯЁӨҮ]/.test(nextChar) && nextChar === nextChar.toUpperCase()) ||
      (/[А-ЯЁӨҮ]/.test(prevChar) && prevChar === prevChar.toUpperCase());

    if (isAllCapsContext) {
      return mapped.toUpperCase();
    }

    return mapped.charAt(0).toUpperCase() + mapped.slice(1);
  });
}

export function cyrillicToLatinTokens(text, options = {}) {
  if (!text) return [];
  return [
    {
      type: "other",
      source: text,
      text: cyrillicToLatin(text, options),
      alternatives: [],
    },
  ];
}
