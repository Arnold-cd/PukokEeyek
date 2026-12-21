import { readFileSync } from "node:fs";

export function loadPukokMapping(specPath) {
  const spec = JSON.parse(readFileSync(specPath, "utf8"));
  const keyToPua = new Map();
  for (const m of spec.mappings) {
    keyToPua.set(m.key, String.fromCodePoint(parseInt(m.pua_codepoint.slice(2), 16)));
  }
  return (text) => [...text].map((ch) => keyToPua.get(ch) ?? ch).join("");
}
