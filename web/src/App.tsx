import { useEffect, useMemo, useState } from "react";
import GuideAndVocab from "./components/GuideAndVocab";
import {
  KEY_TO_MAPPING,
  KEY_TO_TOKEN_ID,
  PUKOK_MAPPINGS,
  keyToPuaChar,
  qwertyToPua,
  romanToPukokQwerty,
  toUtf8Hex,
} from "./lib/pukokSyllable";
import lexiconData from "../../spec/pukok_lexicon.json";
import sentenceData from "../../spec/pukok_sentences.json";

type TabMode = "chat" | "translate" | "voice" | "ocr" | "guide";
type SourceLang = "english" | "roman";
type ThemeMode = "light" | "dark" | "system";

// Separate English and Roman lookup maps
const ENG_SENTENCE_MAP = new Map<string, { qwerty: string; roman: string }>();
const ROMAN_SENTENCE_MAP = new Map<string, { qwerty: string; english: string }>();
for (const s of sentenceData.entries) {
  ENG_SENTENCE_MAP.set(s.english.trim().toLowerCase(), { qwerty: s.qwerty, roman: s.roman });
  if (s.roman) {
    ROMAN_SENTENCE_MAP.set(s.roman.trim().toLowerCase(), { qwerty: s.qwerty, english: s.english });
  }
}

const ENG_WORD_MAP = new Map<string, { qwerty: string; roman: string }>();
const ROMAN_WORD_MAP = new Map<string, { qwerty: string; english: string[] }>();
for (const e of lexiconData.entries) {
  ROMAN_WORD_MAP.set(e.roman.toLowerCase(), { qwerty: e.qwerty, english: e.english ?? [] });
  for (const eng of e.english ?? []) {
    if (!ENG_WORD_MAP.has(eng.toLowerCase())) {
      ENG_WORD_MAP.set(eng.toLowerCase(), { qwerty: e.qwerty, roman: e.roman });
    }
  }
}

function translateEnglish(input: string): { qwerty: string; pua: string; romanHint: string } {
  const whole = ENG_SENTENCE_MAP.get(input.trim().toLowerCase());
  if (whole) {
    return { qwerty: whole.qwerty, pua: qwertyToPua(whole.qwerty), romanHint: whole.roman };
  }

  const romanParts: string[] = [];
  const qwerty = input
    .split(/(\n+|(?<=[.!?])\s+)/)
    .map((segment) => {
      const segHit = ENG_SENTENCE_MAP.get(segment.trim().toLowerCase());
      if (segHit) {
        romanParts.push(segHit.roman);
        return segHit.qwerty;
      }
      return segment
        .split(/(\s+)/)
        .map((tok) => {
          if (!tok || /^\s+$/.test(tok)) {
            romanParts.push(tok);
            return tok;
          }
          const clean = tok.toLowerCase().replace(/[.,!?]+$/, "");
          const punct = tok.slice(clean.length);
          const hit = ENG_WORD_MAP.get(clean);
          if (hit) {
            romanParts.push(hit.roman + punct);
            return hit.qwerty + punct;
          }
          // Leave unknown English words untouched (don't mangle as Manipuri syllables)
          romanParts.push(tok);
          return tok;
        })
        .join("");
    })
    .join("");

  return { qwerty, pua: qwertyToPua(qwerty), romanHint: romanParts.join("") };
}

function translateRoman(input: string): { qwerty: string; pua: string; englishHint: string } {
  const whole = ROMAN_SENTENCE_MAP.get(input.trim().toLowerCase());
  if (whole) {
    return { qwerty: whole.qwerty, pua: qwertyToPua(whole.qwerty), englishHint: whole.english };
  }

  const qwerty = input
    .split(/(\n+|(?<=[.!?])\s+)/)
    .map((segment) => {
      const segHit = ROMAN_SENTENCE_MAP.get(segment.trim().toLowerCase());
      if (segHit) return segHit.qwerty;
      return segment
        .split(/(\s+)/)
        .map((tok) => {
          if (!tok || /^\s+$/.test(tok)) return tok;
          const hit = ROMAN_WORD_MAP.get(tok.toLowerCase());
          return hit ? hit.qwerty : romanToPukokQwerty(tok);
        })
        .join("");
    })
    .join("");

  return { qwerty, pua: qwertyToPua(qwerty), englishHint: "" };
}

const TRANSLATE_SAMPLES = [
  { label: "Kangleipak is our motherland", lang: "english" as const, reverse: false },
  { label: "wakoklon thilel salai", lang: "roman" as const, reverse: false },
  { label: "epI eyYK lJEyYK 18", lang: "roman" as const, reverse: true },
];

function UpcomingNotice({
  title,
  subtitle,
  badge = "Upcoming",
}: {
  title: string;
  subtitle: string;
  badge?: string;
}) {
  return (
    <div className="mx-auto max-w-xl rounded-3xl border border-sky-200/80 bg-white/95 p-8 text-center shadow-xs dark:border-sky-900/60 dark:bg-slate-900/90">
      <div className="mx-auto mb-4 flex h-14 w-14 items-center justify-center rounded-full bg-sky-100 text-sky-700 dark:bg-sky-950 dark:text-sky-300">
        <span className="font-pukok-unicode text-2xl">{keyToPuaChar("p")}</span>
      </div>
      <span className="inline-block rounded-full bg-sky-100 px-3 py-1 text-xs font-semibold text-sky-800 dark:bg-sky-950 dark:text-sky-300">
        {badge}
      </span>
      <h2 className="mt-4 text-2xl font-bold tracking-tight text-[#0C2340] dark:text-slate-100">
        {title}
      </h2>
      <p className="mt-2 text-sm text-slate-600 dark:text-slate-400">{subtitle}</p>
      <div className="mt-6 rounded-2xl border border-[#EAE5D9] bg-[#FAF8F2] p-4 text-xs text-slate-600 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-400">
        Use the <strong className="text-sky-800 dark:text-sky-300">Translate</strong> tab today for
        live English &amp; Roman &harr; Pukok PUA Unicode (
        <code className="text-sky-700 dark:text-sky-400">U+E000–U+E050</code>) conversion.
      </div>
    </div>
  );
}

export default function App() {
  const [tab, setTab] = useState<TabMode>("translate");
  const [showKeyboard, setShowKeyboard] = useState(false);
  const [showInspector, setShowInspector] = useState(false);
  const [theme, setTheme] = useState<ThemeMode>(() => {
    const saved = localStorage.getItem("pukok-theme");
    return saved === "light" || saved === "dark" || saved === "system" ? saved : "system";
  });

  useEffect(() => {
    localStorage.setItem("pukok-theme", theme);
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const apply = () => {
      const isDark = theme === "dark" || (theme === "system" && mq.matches);
      document.documentElement.classList.toggle("dark", isDark);
    };
    apply();
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, [theme]);

  // Translate state (default empty)
  const [sourceLang, setSourceLang] = useState<SourceLang>("roman");
  const [isReverse, setIsReverse] = useState(false);
  const [sourceText, setSourceText] = useState("");
  const [copied, setCopied] = useState(false);

  const translated = useMemo(() => {
    if (!sourceText.trim()) return { qwerty: "", pua: "", textOut: "", hint: "" };

    if (!isReverse) {
      if (sourceLang === "english") {
        const res = translateEnglish(sourceText);
        return { qwerty: res.qwerty, pua: res.pua, textOut: res.pua, hint: res.romanHint };
      }
      const res = translateRoman(sourceText);
      return { qwerty: res.qwerty, pua: res.pua, textOut: res.pua, hint: res.englishHint };
    }

    // Reverse: Pukok Eeyek (PUA or QWERTY) -> English or Roman
    const puaToKey = new Map(PUKOK_MAPPINGS.map((m) => [keyToPuaChar(m.key), m.key]));
    const qwerty = [...sourceText].map((ch) => puaToKey.get(ch) ?? ch).join("");
    const sentHit = sentenceData.entries.find((s) => s.qwerty === qwerty.trim());
    if (sentHit) {
      return {
        qwerty,
        pua: qwertyToPua(qwerty),
        textOut: sourceLang === "english" ? sentHit.english : sentHit.roman,
        hint: sourceLang === "english" ? sentHit.roman : sentHit.english,
      };
    }

    const out = qwerty
      .split(/(\s+)/)
      .map((w) => {
        const hit = lexiconData.entries.find((e) => e.qwerty === w);
        if (!hit) return w;
        return sourceLang === "english" ? (hit.english?.[0] ?? hit.roman) : hit.roman;
      })
      .join("");
    return { qwerty, pua: qwertyToPua(qwerty), textOut: out, hint: "" };
  }, [sourceText, sourceLang, isReverse]);

  const tokenIds = useMemo(() => {
    const target = translated.qwerty;
    if (!target) return [];
    return [1, ...[...target].map((ch) => KEY_TO_TOKEN_ID.get(ch) ?? (ch === " " ? 4 : 3)), 2];
  }, [translated.qwerty]);

  const handleCopy = async (val: string) => {
    if (!val) return;
    await navigator.clipboard.writeText(val);
    setCopied(true);
    setTimeout(() => setCopied(false), 1400);
  };

  const langSelector = (
    <div className="inline-flex rounded-full border border-sky-200/80 bg-[#EEF4F8] p-0.5 text-xs font-semibold text-slate-600 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400">
      <button
        type="button"
        onClick={() => setSourceLang("english")}
        className={`touch-manipulation rounded-full px-3 py-1 transition ${
          sourceLang === "english"
            ? "bg-white text-sky-900 shadow-xs dark:bg-slate-800 dark:text-sky-300"
            : "hover:text-sky-900 dark:hover:text-slate-200"
        }`}
      >
        English
      </button>
      <button
        type="button"
        onClick={() => setSourceLang("roman")}
        className={`touch-manipulation rounded-full px-3 py-1 transition ${
          sourceLang === "roman"
            ? "bg-white text-sky-900 shadow-xs dark:bg-slate-800 dark:text-sky-300"
            : "hover:text-sky-900 dark:hover:text-slate-200"
        }`}
      >
        Roman
      </button>
    </div>
  );

  return (
    <div className="min-h-screen bg-[#FAF8F2] text-[#0C2340] transition-colors dark:bg-[#0B1324] dark:text-slate-100">
      {/* Top Bar */}
      <header className="mx-auto flex max-w-5xl flex-wrap items-center justify-between gap-2.5 px-4 pt-4 pb-2 sm:px-6 sm:pt-5">
        <div className="flex items-center gap-2">
          <span className="font-pukok-unicode flex h-8 w-8 items-center justify-center rounded-full bg-sky-600 text-lg text-white shadow-xs">
            {keyToPuaChar("p")}
          </span>
          <span className="text-sm font-semibold tracking-tight">PukokEeyek</span>
        </div>

        <nav
          aria-label="Workspace modes"
          className="order-last grid w-full grid-cols-4 rounded-full border border-sky-200/70 bg-[#EEF4F8] p-1 text-xs font-medium text-slate-600 sm:order-none sm:inline-flex sm:w-auto sm:text-sm dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400"
        >
          {(["chat", "translate", "voice", "ocr"] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              className={`touch-manipulation rounded-full px-2 py-1.5 text-center capitalize transition sm:px-4 ${
                tab === t
                  ? "bg-white text-sky-900 shadow-xs dark:bg-slate-800 dark:text-sky-300"
                  : "hover:text-sky-900 dark:hover:text-slate-200"
              }`}
            >
              {t === "ocr" ? "OCR" : t}
            </button>
          ))}
        </nav>

        <div className="flex items-center gap-1 sm:gap-2">
          {/* Mobile: compact 1-button theme cycle; Desktop (sm+): 3-way pill */}
          <button
            type="button"
            title={`Theme: ${theme} (tap to switch)`}
            aria-label={`Theme: ${theme}`}
            onClick={() =>
              setTheme((t) => (t === "light" ? "dark" : t === "dark" ? "system" : "light"))
            }
            className="flex h-9 w-9 touch-manipulation items-center justify-center rounded-full border border-sky-200/70 bg-[#EEF4F8] text-slate-600 transition hover:text-sky-900 sm:hidden dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300"
          >
            {theme === "light" ? (
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="12" cy="12" r="4" />
                <path d="M12 2v2m0 16v2M4.93 4.93l1.41 1.41m11.32 11.32 1.41 1.41M2 12h2m16 0h2M4.93 19.07l1.41-1.41m11.32-11.32 1.41-1.41" />
              </svg>
            ) : theme === "dark" ? (
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z" />
              </svg>
            ) : (
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <rect x="2" y="3" width="20" height="14" rx="2" />
                <path d="M8 21h8m-4-4v4" />
              </svg>
            )}
          </button>

          <div
            role="group"
            aria-label="Theme mode"
            className="hidden rounded-full border border-sky-200/70 bg-[#EEF4F8] p-0.5 text-xs font-medium text-slate-600 sm:inline-flex dark:border-slate-800 dark:bg-slate-900 dark:text-slate-400"
          >
            {(["light", "dark", "system"] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setTheme(m)}
                className={`touch-manipulation rounded-full px-2.5 py-1 capitalize transition ${
                  theme === m
                    ? "bg-white text-sky-900 shadow-xs dark:bg-slate-800 dark:text-sky-300"
                    : "hover:text-sky-900 dark:hover:text-slate-200"
                }`}
              >
                {m}
              </button>
            ))}
          </div>

          <button
            type="button"
            title="Dictionary, Sentences, Usage Guide & Vocabulary"
            onClick={() => setTab((t) => (t === "guide" ? "translate" : "guide"))}
            className={`touch-manipulation rounded-full p-2 transition ${
              tab === "guide"
                ? "bg-sky-700 text-white"
                : "text-slate-500 hover:bg-sky-100/70 hover:text-sky-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
            }`}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
              <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20" />
            </svg>
          </button>
          <button
            type="button"
            title="Clear"
            onClick={() => setSourceText("")}
            className="touch-manipulation rounded-full p-2 text-slate-500 transition hover:bg-sky-100/70 hover:text-sky-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
              <path d="M12 20h9" />
              <path d="M16.5 3.5a2.1 2.1 0 0 1 3 3L7 19l-4 1 1-4Z" />
            </svg>
          </button>
          <button
            type="button"
            title="Unicode & Token Inspector"
            onClick={() => setShowInspector((s) => !s)}
            className={`touch-manipulation rounded-full p-2 transition ${
              showInspector
                ? "bg-sky-700 text-white"
                : "text-slate-500 hover:bg-sky-100/70 hover:text-sky-900 dark:text-slate-400 dark:hover:bg-slate-800 dark:hover:text-slate-100"
            }`}
          >
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8">
              <circle cx="12" cy="12" r="3" />
              <path d="M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 1 1-2.83 2.83l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 1 1-4 0v-.09a1.65 1.65 0 0 0-1-1.51 1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 1 1 0-4h.09a1.65 1.65 0 0 0 1.51-1 1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33h.09a1.65 1.65 0 0 0 1-1.51V3a2 2 0 1 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82v.09a1.65 1.65 0 0 0 1.51 1H21a2 2 0 1 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z" />
            </svg>
          </button>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-4 py-5 sm:px-6 sm:py-10">
        {tab === "chat" && (
          <UpcomingNotice
            title="Pukok Eeyek Chat"
            subtitle="On-device Pukok language assistant is currently under development."
          />
        )}

        {tab === "voice" && (
          <UpcomingNotice
            title="Pukok Eeyek Voice"
            subtitle="Speech-to-Pukok (80-mel CTC ASR + Pukok vocabulary) is upcoming."
          />
        )}

        {tab === "ocr" && (
          <UpcomingNotice
            title="Pukok Eeyek OCR"
            subtitle="Interactive canvas & document OCR using PukokEeyek.otf is under maintenance while model calibration is finalized."
            badge="Under Maintenance"
          />
        )}

        {tab === "guide" && (
          <GuideAndVocab
            onSelectForTranslate={(qwerty) => {
              setIsReverse(true);
              setSourceLang("roman");
              setSourceText(qwertyToPua(qwerty));
              setTab("translate");
            }}
          />
        )}

        {/* TRANSLATE TAB */}
        {tab === "translate" && (
          <div className="mx-auto max-w-4xl">
            <div className="mb-4 flex flex-wrap items-center justify-center gap-3 text-sm font-semibold">
              {!isReverse ? langSelector : <span>Pukok Eeyek</span>}
              <button
                type="button"
                title="Swap languages"
                onClick={() => {
                  setIsReverse((r) => !r);
                  setSourceText("");
                }}
                className="touch-manipulation rounded-full p-1.5 text-sky-700 transition hover:bg-sky-100 dark:text-sky-400 dark:hover:bg-slate-800"
              >
                &#8646;
              </button>
              {!isReverse ? <span>Pukok Eeyek</span> : langSelector}
            </div>

            <div className="grid gap-3 sm:gap-4 md:grid-cols-2">
              <div className="flex min-h-40 flex-col justify-between rounded-2xl border border-sky-200/80 bg-white p-3.5 shadow-xs sm:min-h-56 sm:p-4 dark:border-slate-800 dark:bg-slate-900">
                <textarea
                  rows={4}
                  value={sourceText}
                  onChange={(e) => setSourceText(e.target.value)}
                  placeholder={
                    isReverse
                      ? "Enter Pukok Eeyek text"
                      : sourceLang === "english"
                        ? "Enter English word or sentence"
                        : "Enter Roman Manipuri (e.g. kangleipak)"
                  }
                  spellCheck={false}
                  className={`w-full resize-none bg-transparent text-base text-[#0C2340] placeholder:text-slate-400 focus:outline-none sm:text-lg dark:text-slate-100 dark:placeholder:text-slate-500 ${
                    isReverse ? "font-pukok-unicode text-2xl" : ""
                  }`}
                />
                <div className="mt-3 flex items-center justify-between">
                  <button
                    type="button"
                    title="Open 81-Glyph Pukok Keyboard"
                    onClick={() => setShowKeyboard((k) => !k)}
                    className="flex h-10 w-10 touch-manipulation items-center justify-center rounded-full border border-sky-200 bg-sky-50 text-sky-800 hover:bg-sky-100 sm:h-8 sm:w-8 dark:border-slate-700 dark:bg-slate-800 dark:text-sky-300 dark:hover:bg-slate-700"
                  >
                    <span className="font-pukok-unicode text-base">{keyToPuaChar("k")}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setSourceText((s) => s)}
                    className="touch-manipulation rounded-full bg-sky-700 px-5 py-2 text-xs font-semibold text-white transition hover:bg-sky-800 dark:bg-sky-600 dark:hover:bg-sky-500"
                  >
                    Translate
                  </button>
                </div>
              </div>

              <div className="flex min-h-40 flex-col justify-between rounded-2xl border border-[#E6E0D2] bg-[#F2EFE6] p-3.5 sm:min-h-56 sm:p-4 dark:border-slate-800 dark:bg-slate-900/60">
                {sourceText.trim() ? (
                  <div>
                    <div
                      className={
                        !isReverse
                          ? "font-pukok-unicode text-3xl leading-relaxed break-words"
                          : "text-lg"
                      }
                    >
                      {translated.textOut}
                    </div>
                    {!isReverse && (
                      <div className="mt-3 space-y-0.5 text-xs text-slate-500 dark:text-slate-400">
                        {translated.hint && (
                          <div>
                            Roman: <span className="text-slate-700 dark:text-slate-300">{translated.hint}</span>
                          </div>
                        )}
                        <div>
                          QWERTY: <code className="text-sky-800 dark:text-sky-300">{translated.qwerty}</code>
                        </div>
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="text-lg text-slate-400 dark:text-slate-500">Translation</div>
                )}

                <div className="mt-3 flex items-center justify-end">
                  <button
                    type="button"
                    title="Copy translation"
                    onClick={() => handleCopy(translated.textOut)}
                    className="rounded-lg px-2.5 py-1 text-xs font-medium text-sky-800 hover:bg-sky-100/70 dark:text-sky-300 dark:hover:bg-slate-800"
                  >
                    {copied ? "Copied" : "Copy"}
                  </button>
                </div>
              </div>
            </div>

            <div className="mt-4 grid gap-3 sm:grid-cols-3">
              {TRANSLATE_SAMPLES.map((item) => (
                <button
                  key={item.label}
                  type="button"
                  onClick={() => {
                    setSourceLang(item.lang);
                    setIsReverse(item.reverse);
                    setSourceText(item.reverse ? qwertyToPua(item.label) : item.label);
                  }}
                  className="rounded-2xl border border-sky-200/70 bg-white px-4 py-3 text-left transition hover:border-sky-400 dark:border-slate-800 dark:bg-slate-900 dark:hover:border-sky-700"
                >
                  <div
                    className={`truncate text-sm ${
                      item.reverse ? "font-pukok-unicode text-lg" : ""
                    }`}
                  >
                    {item.reverse ? qwertyToPua(item.label) : item.label}
                  </div>
                  <div className="mt-1 text-xs text-slate-400 dark:text-slate-500">
                    {item.reverse
                      ? `Pukok Eeyek \u2192 ${item.lang === "english" ? "English" : "Roman"}`
                      : `${item.lang === "english" ? "English" : "Roman"} \u2192 Pukok Eeyek`}
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Optional 81-Glyph Keyboard Drawer */}
        {showKeyboard && tab === "translate" && (
          <section className="mx-auto mt-6 max-w-4xl rounded-2xl border border-sky-200 bg-white p-4 shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <div className="mb-3 flex items-center justify-between">
              <span className="text-xs font-semibold text-sky-900 dark:text-sky-300">
                81 Authentic Pukok Glyphs (Click to insert)
              </span>
              <button
                type="button"
                onClick={() => setShowKeyboard(false)}
                className="text-xs text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                Close
              </button>
            </div>
            <div className="grid grid-cols-6 gap-1.5 sm:grid-cols-9">
              {PUKOK_MAPPINGS.map((m) => (
                <button
                  key={m.pua_codepoint}
                  type="button"
                  onClick={() => setSourceText((prev) => prev + m.key)}
                  className="flex min-h-12 touch-manipulation flex-col items-center justify-center rounded-xl border border-sky-100 bg-[#FAF8F2] py-2 transition hover:border-sky-400 active:scale-95 dark:border-slate-800 dark:bg-slate-950 dark:hover:border-sky-600"
                >
                  <span className="font-pukok-unicode text-2xl">{keyToPuaChar(m.key)}</span>
                  <span className="text-[11px] font-medium text-slate-600 dark:text-slate-400">
                    {m.key}
                  </span>
                </button>
              ))}
            </div>
          </section>
        )}

        {/* Optional Developer Unicode & NLP Token Inspector */}
        {showInspector && (
          <section className="mx-auto mt-6 max-w-4xl rounded-2xl border border-sky-200 bg-white p-5 shadow-xs dark:border-slate-800 dark:bg-slate-900">
            <h3 className="text-sm font-semibold">Developer Unicode &amp; NLP Token Inspector</h3>
            <div className="mt-3 grid gap-3 md:grid-cols-2">
              <div className="rounded-xl bg-[#FAF8F2] p-3 text-xs dark:bg-slate-950">
                <div className="mb-1 font-semibold text-slate-500 dark:text-slate-400">
                  NLP Token IDs
                </div>
                <code className="break-all text-sky-900 dark:text-sky-300">
                  {tokenIds.length ? `[${tokenIds.join(", ")}]` : "—"}
                </code>
              </div>
              <div className="rounded-xl bg-[#FAF8F2] p-3 text-xs dark:bg-slate-950">
                <div className="mb-1 font-semibold text-slate-500 dark:text-slate-400">
                  PUA Codepoints &amp; UTF-8
                </div>
                <code className="break-all text-sky-900 dark:text-sky-300">
                  {translated.pua
                    ? [...translated.pua]
                        .map(
                          (c) =>
                            `U+${(c.codePointAt(0) ?? 0).toString(16).toUpperCase()} (${toUtf8Hex(c)})`,
                        )
                        .join(" · ")
                    : "—"}
                </code>
              </div>
            </div>
            {translated.qwerty && (
              <div className="mt-3 overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead>
                    <tr className="border-b border-sky-100 text-slate-500 dark:border-slate-800 dark:text-slate-400">
                      <th className="py-1.5 pr-3">Glyph</th>
                      <th className="py-1.5 pr-3">Key</th>
                      <th className="py-1.5 pr-3">PUA</th>
                      <th className="py-1.5 pr-3">Token ID</th>
                      <th className="py-1.5">Width</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[...translated.qwerty].map((ch, idx) => {
                      const m = KEY_TO_MAPPING.get(ch);
                      return (
                        <tr key={`${ch}-${idx}`} className="border-b border-slate-100 dark:border-slate-800/60">
                          <td className="font-pukok-unicode py-1 pr-3 text-xl">
                            {keyToPuaChar(ch)}
                          </td>
                          <td className="py-1 pr-3 font-mono">{ch}</td>
                          <td className="py-1 pr-3 font-mono text-sky-800 dark:text-sky-300">
                            {m?.pua_codepoint ?? "—"}
                          </td>
                          <td className="py-1 pr-3 font-mono">
                            {KEY_TO_TOKEN_ID.get(ch) ?? (ch === " " ? 4 : 3)}
                          </td>
                          <td className="py-1 font-mono">{m?.advance_width ?? "—"}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </section>
        )}
      </main>
    </div>
  );
}
