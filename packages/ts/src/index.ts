export interface PukokGlyphMapping {
  ascii_code: number;
  key: string;
  glyph_id: number;
  advance_width: number;
  pua_codepoint: string;
  is_combining_mark: boolean;
}

export interface PukokSpec {
  sfnt_version: string;
  num_glyphs: number;
  mappings: PukokGlyphMapping[];
}

export function buildLookup(spec: PukokSpec): {
  toPukok: (input: string) => string;
  toQwerty: (input: string) => string;
} {
  const keyToPua = new Map<string, string>();
  const puaToKey = new Map<string, string>();

  for (const m of spec.mappings) {
    const ch = String.fromCodePoint(parseInt(m.pua_codepoint.replace("U+", ""), 16));
    keyToPua.set(m.key, ch);
    puaToKey.set(ch, m.key);
  }

  return {
    toPukok: (input: string) => [...input].map((c) => keyToPua.get(c) ?? c).join(""),
    toQwerty: (input: string) => [...input].map((c) => puaToKey.get(c) ?? c).join(""),
  };
}
