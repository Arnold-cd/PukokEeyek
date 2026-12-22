import { useEffect, useMemo, useState } from "react";
import { KEY_TO_MAPPING, qwertyToPua } from "../lib/pukokSyllable";
import lexiconData from "../../../spec/pukok_lexicon.json";
import sentenceData from "../../../spec/pukok_sentences.json";

interface VocabRow {
  id: string;
  qwerty: string;
  phoneme: string;
  codepoints: string;
  pua: string;
}

type GuideBlock =
  | { type: "h1" | "h2" | "h3" | "p" | "li"; text: string }
  | { type: "table"; headers: string[]; rows: string[][] };

function isLikelyPukokQwerty(code: string): boolean {
  if (!code || code.length > 24 || code.includes(".otf")) return false;
  if (/^[0-9]+$/.test(code)) return false;
  return [...code].every((ch) => ch === " " || KEY_TO_MAPPING.has(ch));
}

function renderInlineMarkdown(text: string) {
  const clean = text.replace(/\\\|/g, "|");
  const parts = clean.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return parts.map((part, idx) => {
    if (part.startsWith("**") && part.endsWith("**")) {
      return (
        <strong key={idx} className="font-semibold text-[#0C2340] dark:text-slate-100">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("`") && part.endsWith("`")) {
      const val = part.slice(1, -1);
      const showGlyph = isLikelyPukokQwerty(val);
      return (
        <span key={idx} className="inline-flex items-center gap-1 align-baseline">
          <code className="rounded bg-sky-50 px-1.5 py-0.5 font-mono text-xs text-sky-900 dark:bg-slate-800 dark:text-sky-300">
            {val}
          </code>
          {showGlyph && (
            <span className="font-pukok-unicode text-lg leading-none text-[#0C2340] dark:text-slate-100">
              {qwertyToPua(val)}
            </span>
          )}
        </span>
      );
    }
    return <span key={idx}>{part}</span>;
  });
}

function parseMarkdown(md: string): GuideBlock[] {
  const lines = md.split(/\r?\n/);
  const blocks: GuideBlock[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (line.startsWith("# ")) {
      blocks.push({ type: "h1", text: line.slice(2).trim() });
    } else if (line.startsWith("## ")) {
      blocks.push({ type: "h2", text: line.slice(3).trim() });
    } else if (line.startsWith("### ")) {
      blocks.push({ type: "h3", text: line.slice(4).trim() });
    } else if (line.startsWith("|") && i + 1 < lines.length && lines[i + 1].startsWith("| ---")) {
      const rows: string[][] = [];
      while (i < lines.length && lines[i].startsWith("|")) {
        if (!lines[i].startsWith("| ---")) {
          const cells = lines[i]
            .replace(/^\|/, "")
            .replace(/\|$/, "")
            .split(/(?<!\\)\|/)
            .map((c) => c.trim());
          rows.push(cells);
        }
        i += 1;
      }
      if (rows.length > 0) {
        blocks.push({ type: "table", headers: rows[0], rows: rows.slice(1) });
      }
      continue;
    } else if (line.startsWith("- ") || line.startsWith("   - ") || /^\d+\.\s+/.test(line)) {
      blocks.push({ type: "li", text: line.replace(/^\s*(-\s+|\d+\.\s+)/, "").trim() });
    } else if (line.trim() && line.trim() !== "---") {
      blocks.push({ type: "p", text: line.trim() });
    }
    i += 1;
  }
  return blocks;
}

const PAGE_SIZE = 50;

export default function GuideAndVocab({
  onSelectForTranslate,
}: {
  onSelectForTranslate: (qwerty: string) => void;
}) {
  const [subTab, setSubTab] = useState<"guide" | "dictionary" | "sentences" | "vocab">("dictionary");
  const [guideMd, setGuideMd] = useState<string>("");
  const [vocabRows, setVocabRows] = useState<VocabRow[]>([]);
  const [query, setQuery] = useState("");
  const [dictQuery, setDictQuery] = useState("");
  const [page, setPage] = useState(0);

  useEffect(() => {
    const base = import.meta.env.BASE_URL;
    fetch(`${base}spec/PUKOK_USAGE_GUIDE.md`)
      .then((r) => r.text())
      .then(setGuideMd)
      .catch(() => setGuideMd("Could not load PUKOK_USAGE_GUIDE.md."));

    fetch(`${base}spec/pukok_vocab.txt`)
      .then((r) => r.text())
      .then((txt) => {
        const lines = txt.trim().split(/\r?\n/).slice(1); // skip header
        const parsed = lines.map((l) => {
          const [id = "", qwerty = "", phoneme = "", codepoints = "", pua = ""] = l.split("\t");
          return { id, qwerty, phoneme, codepoints, pua };
        });
        setVocabRows(parsed);
      })
      .catch(() => setVocabRows([]));
  }, []);

  const guideBlocks = useMemo(() => parseMarkdown(guideMd), [guideMd]);

  const filteredVocab = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return vocabRows;
    return vocabRows.filter(
      (r) =>
        r.qwerty.toLowerCase().includes(q) ||
        r.phoneme.toLowerCase().includes(q) ||
        r.codepoints.toLowerCase().includes(q),
    );
  }, [vocabRows, query]);

  const filteredDict = useMemo(() => {
    const q = dictQuery.trim().toLowerCase();
    if (!q) return lexiconData.entries;
    return lexiconData.entries.filter(
      (e) =>
        e.roman.toLowerCase().includes(q) ||
        e.qwerty.toLowerCase().includes(q) ||
        (e.meaning ?? "").toLowerCase().includes(q) ||
        (e.english ?? []).some((en) => en.toLowerCase().includes(q)),
    );
  }, [dictQuery]);

  const totalPages = Math.max(1, Math.ceil(filteredVocab.length / PAGE_SIZE));
  const safePage = Math.min(page, totalPages - 1);
  const pageRows = filteredVocab.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE);

  return (
    <div className="mx-auto max-w-4xl space-y-4">
      {/* Sub-tabs */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="grid w-full grid-cols-2 gap-1 rounded-2xl border border-sky-200/70 bg-[#EEF4F8] p-1 text-xs font-semibold text-slate-600 sm:inline-flex sm:w-auto sm:rounded-full dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
          <button
            type="button"
            onClick={() => setSubTab("dictionary")}
            className={`touch-manipulation rounded-full px-4 py-1.5 transition ${
              subTab === "dictionary"
                ? "bg-white text-sky-900 shadow-xs dark:bg-slate-800 dark:text-sky-300"
                : "hover:text-sky-900 dark:hover:text-slate-200"
            }`}
          >
            Dictionary ({lexiconData.entries.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab("sentences")}
            className={`touch-manipulation rounded-full px-4 py-1.5 transition ${
              subTab === "sentences"
                ? "bg-white text-sky-900 shadow-xs dark:bg-slate-800 dark:text-sky-300"
                : "hover:text-sky-900 dark:hover:text-slate-200"
            }`}
          >
            Sentences ({sentenceData.entries.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab("guide")}
            className={`touch-manipulation rounded-full px-4 py-1.5 transition ${
              subTab === "guide"
                ? "bg-white text-sky-900 shadow-xs dark:bg-slate-800 dark:text-sky-300"
                : "hover:text-sky-900 dark:hover:text-slate-200"
            }`}
          >
            Usage Guide
          </button>
          <button
            type="button"
            onClick={() => setSubTab("vocab")}
            className={`touch-manipulation rounded-full px-4 py-1.5 transition ${
              subTab === "vocab"
                ? "bg-white text-sky-900 shadow-xs dark:bg-slate-800 dark:text-sky-300"
                : "hover:text-sky-900 dark:hover:text-slate-200"
            }`}
          >
            Vocabulary ({vocabRows.length.toLocaleString()})
          </button>
        </div>
      </div>

      {/* DICTIONARY VIEW */}
      {subTab === "dictionary" && (
        <section className="rounded-2xl border border-sky-200/80 bg-white p-4 shadow-xs sm:p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <input
              type="search"
              value={dictQuery}
              onChange={(e) => setDictQuery(e.target.value)}
              placeholder="Search English, Roman, QWERTY, or meaning..."
              className="w-full rounded-xl border border-sky-200 bg-[#FAF8F2] px-3.5 py-2 text-base text-[#0C2340] placeholder:text-slate-400 focus:border-sky-500 focus:outline-none sm:max-w-sm sm:text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
            <span className="text-xs text-slate-500 dark:text-slate-400">
              {filteredDict.length} entries &middot; Click any row to translate
            </span>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead className="border-b border-sky-100 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                <tr>
                  <th className="py-2 pr-3">Pukok PUA</th>
                  <th className="py-2 pr-3">Roman</th>
                  <th className="py-2 pr-3">English</th>
                  <th className="py-2 pr-3">QWERTY</th>
                  <th className="py-2 pr-3">POS</th>
                  <th className="py-2">Meaning</th>
                </tr>
              </thead>
              <tbody>
                {filteredDict.map((e) => (
                  <tr
                    key={`${e.roman}-${e.qwerty}`}
                    onClick={() => onSelectForTranslate(e.qwerty)}
                    className="cursor-pointer border-b border-slate-100 transition hover:bg-sky-50/70 dark:border-slate-800/60 dark:hover:bg-slate-800/50"
                  >
                    <td className="font-pukok-unicode py-2 pr-3 text-2xl leading-none">
                      {e.pukok_pua}
                    </td>
                    <td className="py-2 pr-3 font-medium">{e.roman}</td>
                    <td className="py-2 pr-3 text-slate-600 dark:text-slate-300">
                      {(e.english ?? []).join(", ")}
                    </td>
                    <td className="py-2 pr-3 font-mono text-sky-900 dark:text-sky-300">
                      {e.qwerty}
                    </td>
                    <td className="py-2 pr-3 text-xs text-slate-400">{e.pos}</td>
                    <td className="py-2 text-slate-600 dark:text-slate-400">{e.meaning}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}

      {/* PARALLEL SENTENCES VIEW */}
      {subTab === "sentences" && (
        <section className="space-y-3 rounded-2xl border border-sky-200/80 bg-white p-4 shadow-xs sm:p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="text-xs text-slate-500 dark:text-slate-400">
            Parallel English &harr; Roman Manipuri &harr; Pukok PUA sentences (click any card to translate)
          </div>
          <div className="grid gap-3">
            {sentenceData.entries.map((s) => (
              <button
                key={s.english}
                type="button"
                onClick={() => onSelectForTranslate(s.qwerty)}
                className="rounded-xl border border-sky-100 bg-[#FAF8F2] p-3.5 text-left transition hover:border-sky-400 dark:border-slate-800 dark:bg-slate-950 dark:hover:border-sky-700"
              >
                <div className="font-pukok-unicode text-2xl leading-relaxed text-[#0C2340] dark:text-slate-100">
                  {s.pukok_pua}
                </div>
                <div className="mt-1.5 text-sm font-medium text-[#0C2340] dark:text-slate-200">
                  {s.english}
                </div>
                <div className="mt-0.5 text-xs text-slate-500 dark:text-slate-400">
                  Roman: {s.roman} &middot; QWERTY: <code className="text-sky-800 dark:text-sky-300">{s.qwerty}</code>
                </div>
              </button>
            ))}
          </div>
        </section>
      )}

      {/* USAGE GUIDE VIEW */}
      {subTab === "guide" && (
        <article className="space-y-4 rounded-2xl border border-sky-200/80 bg-white p-4 shadow-xs sm:p-6 dark:border-slate-800 dark:bg-slate-900">
          {guideBlocks.map((b, idx) => {
            if (b.type === "h1") {
              return (
                <h1 key={idx} className="text-xl font-bold text-[#0C2340] sm:text-2xl dark:text-slate-100">
                  {renderInlineMarkdown(b.text)}
                </h1>
              );
            }
            if (b.type === "h2") {
              return (
                <h2
                  key={idx}
                  className="border-b border-sky-100 pt-3 pb-1.5 text-base font-bold text-sky-900 sm:text-lg dark:border-slate-800 dark:text-sky-300"
                >
                  {renderInlineMarkdown(b.text)}
                </h2>
              );
            }
            if (b.type === "h3") {
              return (
                <h3 key={idx} className="pt-2 text-sm font-semibold text-[#0C2340] dark:text-slate-200">
                  {renderInlineMarkdown(b.text)}
                </h3>
              );
            }
            if (b.type === "li") {
              return (
                <div key={idx} className="flex gap-2 pl-2 text-sm text-slate-700 dark:text-slate-300">
                  <span className="text-sky-600">&bull;</span>
                  <div>{renderInlineMarkdown(b.text)}</div>
                </div>
              );
            }
            if (b.type === "table") {
              return (
                <div key={idx} className="overflow-x-auto rounded-xl border border-sky-100 dark:border-slate-800">
                  <table className="w-full text-left text-xs sm:text-sm">
                    <thead className="bg-[#EEF4F8] text-[#0C2340] dark:bg-slate-800 dark:text-slate-200">
                      <tr>
                        {b.headers.map((h, hIdx) => (
                          <th key={hIdx} className="px-3 py-2 font-semibold">
                            {h}
                          </th>
                        ))}
                      </tr>
                    </thead>
                    <tbody>
                      {b.rows.map((row, rIdx) => (
                        <tr
                          key={rIdx}
                          className="border-t border-sky-50 hover:bg-[#FAF8F2] dark:border-slate-800/80 dark:hover:bg-slate-950/60"
                        >
                          {row.map((cell, cIdx) => (
                            <td key={cIdx} className="px-3 py-2 text-slate-700 dark:text-slate-300">
                              {renderInlineMarkdown(cell)}
                            </td>
                          ))}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              );
            }
            return (
              <p key={idx} className="text-sm leading-relaxed text-slate-700 dark:text-slate-300">
                {renderInlineMarkdown(b.text)}
              </p>
            );
          })}
        </article>
      )}

      {/* VOCABULARY VIEW */}
      {subTab === "vocab" && (
        <section className="rounded-2xl border border-sky-200/80 bg-white p-4 shadow-xs sm:p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
            <input
              type="search"
              value={query}
              onChange={(e) => {
                setQuery(e.target.value);
                setPage(0);
              }}
              placeholder="Search QWERTY, phoneme, or U+E0xx..."
              className="w-full rounded-xl border border-sky-200 bg-[#FAF8F2] px-3.5 py-2 text-base text-[#0C2340] placeholder:text-slate-400 focus:border-sky-500 focus:outline-none sm:max-w-xs sm:text-sm dark:border-slate-700 dark:bg-slate-950 dark:text-slate-100"
            />
            <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
              <span>
                {filteredVocab.length.toLocaleString()} matches &middot; Page {safePage + 1}/{totalPages}
              </span>
              <button
                type="button"
                disabled={safePage === 0}
                onClick={() => setPage((p) => Math.max(0, p - 1))}
                className="rounded-lg border border-sky-200 px-2.5 py-1 font-medium text-sky-900 disabled:opacity-40 dark:border-slate-700 dark:text-sky-300"
              >
                Prev
              </button>
              <button
                type="button"
                disabled={safePage >= totalPages - 1}
                onClick={() => setPage((p) => Math.min(totalPages - 1, p + 1))}
                className="rounded-lg border border-sky-200 px-2.5 py-1 font-medium text-sky-900 disabled:opacity-40 dark:border-slate-700 dark:text-sky-300"
              >
                Next
              </button>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs sm:text-sm">
              <thead className="border-b border-sky-100 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                <tr>
                  <th className="py-2 pr-3">ID</th>
                  <th className="py-2 pr-3">Pukok PUA</th>
                  <th className="py-2 pr-3">QWERTY</th>
                  <th className="py-2 pr-3">Phoneme</th>
                  <th className="py-2">Codepoints</th>
                </tr>
              </thead>
              <tbody>
                {pageRows.map((r) => (
                  <tr
                    key={r.id}
                    onClick={() => {
                      if (r.codepoints !== "SPECIAL") {
                        onSelectForTranslate(r.qwerty.replace(/^▁/, ""));
                      }
                    }}
                    className="cursor-pointer border-b border-slate-100 transition hover:bg-sky-50/70 dark:border-slate-800/60 dark:hover:bg-slate-800/50"
                  >
                    <td className="py-2 pr-3 font-mono text-slate-400">{r.id}</td>
                    <td className="font-pukok-unicode py-2 pr-3 text-2xl leading-none">
                      {r.pua}
                    </td>
                    <td className="py-2 pr-3 font-mono text-sky-900 dark:text-sky-300">
                      {r.qwerty}
                    </td>
                    <td className="py-2 pr-3">{r.phoneme}</td>
                    <td className="py-2 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                      {r.codepoints}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
