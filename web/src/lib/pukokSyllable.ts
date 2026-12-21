import rawSpec from "../data/pukok_mapping.json";

export interface PukokGlyphMapping {
  ascii_code: number;
  key: string;
  glyph_id: number;
  advance_width: number;
  pua_codepoint: string;
  is_combining_mark: boolean;
}

export const PUKOK_MAPPINGS: PukokGlyphMapping[] = rawSpec.mappings;

export const KEY_TO_MAPPING = new Map<string, PukokGlyphMapping>(
  PUKOK_MAPPINGS.map((m) => [m.key, m]),
);

export const KEY_TO_TOKEN_ID = new Map<string, number>(
  PUKOK_MAPPINGS.map((m, idx) => [m.key, 5 + idx]),
);

export function keyToPuaChar(key: string): string {
  const m = KEY_TO_MAPPING.get(key);
  if (!m) return key;
  return String.fromCodePoint(parseInt(m.pua_codepoint.slice(2), 16));
}

export function qwertyToPua(qwerty: string): string {
  return [...qwerty].map(keyToPuaChar).join("");
}

export function toUtf8Hex(str: string): string {
  const bytes = new TextEncoder().encode(str);
  return [...bytes].map((b) => b.toString(16).toUpperCase().padStart(2, "0")).join(" ");
}

const ONSETS: Array<[string, string]> = [
  ["kh", "x"],
  ["ng", "q"],
  ["th", "z"],
  ["ph", "f"],
  ["ch", "c"],
  ["jh", "S"],
  ["gh", "G"],
  ["dh", "D"],
  ["bh", "v"],
  ["sh", "s"],
  ["wh", "w"],
  ["k", "k"],
  ["s", "s"],
  ["l", "l"],
  ["m", "m"],
  ["p", "p"],
  ["n", "n"],
  ["c", "c"],
  ["t", "t"],
  ["q", "k"],
  ["w", "w"],
  ["v", "w"],
  ["y", "y"],
  ["h", "h"],
  ["f", "f"],
  ["g", "g"],
  ["r", "r"],
  ["b", "b"],
  ["j", "j"],
  ["z", "j"],
  ["d", "d"],
];

const INITIAL_VOWELS: Array<[string, string]> = [
  ["yat", "aY"],
  ["yet", "aY"],
  ["ye", "aY"],
  ["aa", "aJ"],
  ["ee", "e"],
  ["ii", "e"],
  ["oo", "u"],
  ["ei", "aC"],
  ["ou", "aO"],
  ["au", "aO"],
  ["ai", "ae"],
  ["oi", "aoe"],
  ["ui", "ue"],
  ["a", "a"],
  ["e", "e"],
  ["i", "e"],
  ["u", "u"],
  ["o", "ao"],
];

const MEDIAL_VOWELS: Array<[string, string, boolean]> = [
  // [roman, cheitapKey, preposeBeforeConsonant]
  ["aa", "J", false],
  ["ee", "I", false],
  ["ii", "I", false],
  ["oo", "F", false],
  ["uu", "F", false],
  ["ai", "JE", false],
  ["oi", "oE", false],
  ["ui", "FE", false],
  ["ei", "C", false],
  ["ou", "O", false],
  ["au", "O", false],
  ["ye", "Y", false],
  ["a", "J", false],
  ["e", "Y", false],
  ["i", "i", true],
  ["o", "o", false],
  ["u", "F", false],
];

const CODAS: Array<[string, string]> = [
  ["ng", "Q"],
  ["ck", "K"],
  ["k", "K"],
  ["l", "L"],
  ["m", "M"],
  ["p", "P"],
  ["n", "N"],
  ["t", "T"],
  ["u", "U"],
  ["i", "E"],
];

function matchPrefix(str: string, pos: number, table: Array<[string, string]>): [string, string] | null {
  for (const [pat, key] of table) {
    if (str.startsWith(pat, pos)) return [pat, key];
  }
  return null;
}

/**
 * Convert Romanized Meetei/Pukok words into Pukok QWERTY keys
 * following the 4 core rules in PUKOK_USAGE_GUIDE.md.
 */
export function romanToPukokQwerty(input: string): string {
  return input
    .split(/(\s+)/)
    .map((token) => {
      if (!token || /^\s+$/.test(token)) return token;
      if (!/^[a-zA-Z]+$/.test(token)) return token;
      const lower = token.toLowerCase();
      let i = 0;
      let out = "";

      while (i < lower.length) {
        // Word-start independent vowel
        if (i === 0) {
          const iv = matchPrefix(lower, i, INITIAL_VOWELS);
          if (iv) {
            out += iv[1];
            i += iv[0].length;
            // Optional coda after initial vowel if followed by consonant+consonant or end
            const coda = matchPrefix(lower, i, CODAS);
            if (coda) {
              const afterCoda = i + coda[0].length;
              const isFinalOrCluster =
                afterCoda === lower.length ||
                (!matchPrefix(lower, afterCoda, INITIAL_VOWELS) && !/[aeiou]/.test(lower[afterCoda]));
              if (isFinalOrCluster) {
                out += coda[1];
                i = afterCoda;
              }
            }
            continue;
          }
        }

        const onset = matchPrefix(lower, i, ONSETS);
        if (!onset) {
          out += lower[i];
          i += 1;
          continue;
        }
        const onsetKey = onset[1];
        i += onset[0].length;

        // Vowel after onset
        let vowelKey = "";
        let prepose = false;
        for (const [vPat, vKey, isPre] of MEDIAL_VOWELS) {
          if (lower.startsWith(vPat, i)) {
            vowelKey = vKey;
            prepose = isPre;
            i += vPat.length;
            break;
          }
        }

        // Check Lolsum coda if at word end or followed by another consonant (not vowel)
        let codaKey = "";
        const coda = matchPrefix(lower, i, CODAS);
        if (coda) {
          const afterCoda = i + coda[0].length;
          const nextIsVowel = afterCoda < lower.length && /[aeiou]/.test(lower[afterCoda]);
          if (!nextIsVowel) {
            codaKey = coda[1];
            i = afterCoda;
          }
        }

        // Inherent short 'a' when followed by a coda or end of word with vowelKey === 'J'
        if (vowelKey === "J" && (codaKey !== "" || i < lower.length)) {
          // Keep 'J' for open syllables like wa-kok (wJkoK) or sa-lai (sJlJE),
          // drop inherent 'a' before a closing coda when short (e.g. kok -> koK, lom -> loM, ama -> am)
        }
        if (vowelKey === "J" && codaKey !== "" && lower.slice(i - coda![0].length - 1, i - coda![0].length) === "a") {
          // Only drop inherent 'a' before coda if not 'aa'
          vowelKey = "";
        }

        out += prepose ? `${vowelKey}${onsetKey}${codaKey}` : `${onsetKey}${vowelKey}${codaKey}`;
      }

      return out;
    })
    .join("");
}
