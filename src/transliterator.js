import {
  MONGOLIAN_DICTIONARY,
  CHAT_SHORTHAND,
  TYPO_CORRECTIONS,
  FRONT_VOWEL_STEMS,
} from "./dictionary.js";

const FRONT_CYRILLIC_VOWELS = /[эөүеЭӨҮЕ]/;
const BACK_CYRILLIC_VOWELS = /[аоуяёАОУЯЁ]/;
const NEUTRAL_ONLY_CYRILLIC = /[ийИЙ]/;

// Precomputed list of dictionary entries eligible for safe fuzzy typo matching (length >= 5)
const FUZZY_DICTIONARY_ENTRIES = Object.entries(MONGOLIAN_DICTIONARY).filter(
  ([key]) => key.length >= 5
);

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
 * Collapse 3+ consecutive identical letters (e.g. "bayarlalaaaa" -> "bayarlalaa",
 * "sainnnn" -> "sainn" / "sain") to recover from stretched chat spellings.
 */
function collapseStretchedLetters(word) {
  return word.replace(/(.)\1{2,}/g, "$1$1");
}

/**
 * Detect common Mongolian chat habit of typing 'v' in place of Cyrillic 'ү'
 * (e.g. hvvhed, medehgvi, shvv, hvn, vneheer, zvgeer) without breaking real 'в' words.
 */
function normalizeChatVAsU(lower) {
  let out = lower;
  // Double vv is never Cyrillic 'вв' in Mongolian -> always 'үү'
  out = out.replace(/vv/g, "u'u'");
  // Word-ending -gvi -> -гүй
  out = out.replace(/gvi$/g, "gu'i");
  // Leading v followed by a consonant -> ү (e.g. vnen, vzeh, vgui)
  out = out.replace(/^v(?=[bcdfghjklmnpqrstvwxz])/g, "u'");
  // 'v' strictly between two consonants -> ү (e.g. hvn, bvh, zvrh, shvleg)
  out = out.replace(
    /([bcdfghjklmnpqrstwxz])v([bcdfghjklmnpqrstwxz])/g,
    "$1u'$2"
  );
  return out;
}

/**
 * Optimal String Alignment / Damerau-Levenshtein distance <= 1 check.
 * Returns { matched: boolean, kind: "transpose" | "insert" | "delete" | "replace" | null }
 */
function checkEditDistanceOne(a, b) {
  const lenA = a.length;
  const lenB = b.length;
  if (Math.abs(lenA - lenB) > 1) return null;
  if (a === b) return null;

  // Same length: check single substitution OR single adjacent transposition
  if (lenA === lenB) {
    let diffIndex = -1;
    for (let i = 0; i < lenA; i++) {
      if (a[i] !== b[i]) {
        diffIndex = i;
        break;
      }
    }
    if (diffIndex === -1) return null;

    // Check adjacent transposition (e.g. monglo <-> mongol, amjlit <-> amjilt)
    if (
      diffIndex + 1 < lenA &&
      a[diffIndex] === b[diffIndex + 1] &&
      a[diffIndex + 1] === b[diffIndex] &&
      a.slice(diffIndex + 2) === b.slice(diffIndex + 2)
    ) {
      return "transpose";
    }

    // Check single substitution
    if (a.slice(diffIndex + 1) === b.slice(diffIndex + 1)) {
      return "replace";
    }

    return null;
  }

  // Length differs by 1: check single insertion or deletion
  const shorter = lenA < lenB ? a : b;
  const longer = lenA < lenB ? b : a;
  let i = 0;
  let j = 0;
  let skipped = false;

  while (i < shorter.length && j < longer.length) {
    if (shorter[i] === longer[j]) {
      i++;
      j++;
    } else if (!skipped) {
      skipped = true;
      j++;
    } else {
      return null;
    }
  }

  return lenA < lenB ? "delete" : "insert";
}

/**
 * Safely find a high-confidence fuzzy dictionary match (1 edit away).
 * Requires matching first character and guards against false positives on short words.
 */
function findFuzzyDictionaryMatch(normalizedWord) {
  if (normalizedWord.length < 5) return null;

  let bestMatch = null;
  let bestPriority = Infinity;

  for (const [dictKey, candidates] of FUZZY_DICTIONARY_ENTRIES) {
    // Keep same initial letter to prevent wildly unrelated corrections
    if (dictKey[0] !== normalizedWord[0]) continue;
    if (Math.abs(dictKey.length - normalizedWord.length) > 1) continue;

    const kind = checkEditDistanceOne(normalizedWord, dictKey);
    if (!kind) continue;

    // Require length >= 6 for substitutions (safer against real words differing by 1 vowel/consonant)
    if (kind === "replace" && normalizedWord.length < 6) continue;

    // Prefer transpositions & missing/extra letters over substitutions
    const priority =
      kind === "transpose" ? 1 : kind === "delete" || kind === "insert" ? 2 : 3;

    if (priority < bestPriority) {
      bestPriority = priority;
      bestMatch = candidates;
      if (priority === 1) break;
    }
  }

  return bestMatch;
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
  if (
    firstChar === firstChar.toUpperCase() &&
    firstChar !== firstChar.toLowerCase()
  ) {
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

  // Presence of 'e' (excluding standalone 'ye') signals front vowel
  const withoutYe = lower.replace(/ye/g, "");
  if (withoutYe.includes("e")) return "front";

  // Known front-vowel Mongolian stems
  const normalized = normalizeLookupKey(lower);
  for (const frontStem of FRONT_VOWEL_STEMS) {
    if (
      normalized.startsWith(frontStem) &&
      normalized.length >= frontStem.length
    ) {
      return "front";
    }
  }

  // Presence of back vowels 'a', 'yo'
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

    if (rest.startsWith("shch")) {
      result += "щ";
      i += 4;
      continue;
    }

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

function convertStem(lower) {
  const normalized = normalizeLookupKey(lower);
  if (!/[öü'"]/.test(lower)) {
    if (MONGOLIAN_DICTIONARY[lower]) return [...MONGOLIAN_DICTIONARY[lower]];
    if (MONGOLIAN_DICTIONARY[normalized])
      return [...MONGOLIAN_DICTIONARY[normalized]];
  }

  const harmony = detectVowelHarmony(lower);

  if (harmony === "front") {
    return [transliterateSegment(lower, "front")];
  }

  if (harmony === "back") {
    return [transliterateSegment(lower, "back")];
  }

  const backVariant = transliterateSegment(lower, "back");
  const frontVariant = transliterateSegment(lower, "front");
  return dedupe([backVariant, frontVariant]);
}

function dedupe(arr) {
  return [...new Set(arr)];
}

/**
 * Convert a single Latin word to Cyrillic.
 * Returns { alternatives: string[], autoFixed: boolean }.
 */
function convertLatinWord(word, options = {}) {
  const { shorthand = true, fixTypos = true } = options;
  const lower = word.toLowerCase();
  const normalized = normalizeLookupKey(lower);
  const hasExplicitModifier = /[öü'"]/.test(lower);

  if (!hasExplicitModifier) {
    // 1. Exact shorthand lookup
    if (shorthand && CHAT_SHORTHAND[lower]) {
      return {
        alternatives: CHAT_SHORTHAND[lower].map((c) => applyCasing(word, c)),
        autoFixed: false,
      };
    }

    // 2. Exact & normalized dictionary lookup
    if (MONGOLIAN_DICTIONARY[lower]) {
      return {
        alternatives: MONGOLIAN_DICTIONARY[lower].map((c) =>
          applyCasing(word, c)
        ),
        autoFixed: false,
      };
    }

    if (MONGOLIAN_DICTIONARY[normalized]) {
      return {
        alternatives: MONGOLIAN_DICTIONARY[normalized].map((c) =>
          applyCasing(word, c)
        ),
        autoFixed: false,
      };
    }

    // 3. Typo fixing layer (curated typos, stretched letters, fuzzy edit-distance=1)
    if (fixTypos) {
      const literalFallback = convertStem(lower).map((c) =>
        applyCasing(word, c)
      );

      // 3a. Curated typo table (e.g. bayarlaa -> баярлалаа, medku -> мэдэхгүй)
      const directTypo =
        TYPO_CORRECTIONS[lower] || TYPO_CORRECTIONS[normalized];
      if (directTypo) {
        const fixed = directTypo.map((c) => applyCasing(word, c));
        return {
          alternatives: dedupe([...fixed, ...literalFallback]),
          autoFixed: true,
        };
      }

      // 3b. Stretched repeated letters (e.g. bayarlalaaaa -> баярлалаа, saihannn -> сайхан)
      const collapsed = collapseStretchedLetters(normalized);
      const collapsedSingle = normalized.replace(/(.)\1+/g, "$1");
      const stretchedMatch =
        MONGOLIAN_DICTIONARY[collapsed] ||
        TYPO_CORRECTIONS[collapsed] ||
        (collapsed !== normalized && MONGOLIAN_DICTIONARY[collapsedSingle]);
      if (stretchedMatch) {
        const fixed = stretchedMatch.map((c) => applyCasing(word, c));
        return {
          alternatives: dedupe([...fixed, ...literalFallback]),
          autoFixed: true,
        };
      }

      // 3c. Safe fuzzy match (1 edit away: transpositions, missing/extra letter)
      const fuzzyMatch = findFuzzyDictionaryMatch(normalized);
      if (fuzzyMatch) {
        const fixed = fuzzyMatch.map((c) => applyCasing(word, c));
        return {
          alternatives: dedupe([...fixed, ...literalFallback]),
          autoFixed: true,
        };
      }
    }
  }

  // 4. Handle chat 'v' used for 'ү' (e.g. medehgvi, shvleg, hvvhed) when fixTypos is on
  const effectiveLower =
    fixTypos && !hasExplicitModifier ? normalizeChatVAsU(lower) : lower;

  // 5. Invariant suffix -gui / -gu'i (always -гүй) without polluting back-vowel stem
  if (
    effectiveLower.length > 4 &&
    (effectiveLower.endsWith("gui") || effectiveLower.endsWith("gu'i"))
  ) {
    const suffixLen = effectiveLower.endsWith("gu'i") ? 4 : 3;
    const stem = effectiveLower.slice(0, -suffixLen);
    const stemCandidates = convertStem(stem);
    const results = stemCandidates.map((s) => applyCasing(word, s + "гүй"));
    return {
      alternatives: dedupe(results),
      autoFixed: effectiveLower !== lower,
    };
  }

  // 6. Rule-based stem conversion with vowel harmony
  const candidates = convertStem(effectiveLower);
  return {
    alternatives: dedupe(candidates.map((cand) => applyCasing(word, cand))),
    autoFixed: effectiveLower !== lower,
  };
}

/**
 * Determine whether a Cyrillic word expects front-vowel particles (үү, рүү, лүү).
 */
function expectsFrontParticle(cyrillicWord) {
  if (!cyrillicWord) return false;
  if (FRONT_CYRILLIC_VOWELS.test(cyrillicWord)) return true;
  if (BACK_CYRILLIC_VOWELS.test(cyrillicWord)) return false;
  if (NEUTRAL_ONLY_CYRILLIC.test(cyrillicWord)) return true;
  return false;
}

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
        autoFixed: false,
      });
    }

    const isUrlOrEmail =
      /^https?:\/\//i.test(raw) || /^www\./i.test(raw) || raw.includes("@");

    if (isUrlOrEmail) {
      tokens.push({
        type: "other",
        source: raw,
        text: raw,
        alternatives: [],
        autoFixed: false,
      });
    } else {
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

      const { alternatives, autoFixed } = convertLatinWord(wordPart, options);
      tokens.push({
        type: "word",
        source: wordPart,
        text: alternatives[0],
        alternatives,
        autoFixed,
      });

      if (trailingQuote) {
        tokens.push({
          type: "other",
          source: trailingQuote,
          text: trailingQuote,
          alternatives: [],
          autoFixed: false,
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
      autoFixed: false,
    });
  }

  // Context-aware harmony pass for particles: uu, ruu, luu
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
      autoFixed: false,
    },
  ];
}
