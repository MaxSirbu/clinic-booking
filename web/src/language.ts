import { useSyncExternalStore } from "react";
import type { Language } from "../../server/src/schemas.ts";
import { en, type Texts } from "./texts/en.ts";
import { ro } from "./texts/ro.ts";

const TEXTS: Record<Language, Texts> = { en, ro };
const KEY = "language";
const listeners = new Set<() => void>();

/** What the visitor chose with the button, on an earlier visit too. */
function readChoice(): Language | null {
  const saved = localStorage.getItem(KEY);
  return saved === "en" || saved === "ro" ? saved : null;
}

// Until the clinic's own language arrives, the browser's is the best guess.
let current: Language = readChoice() ?? (navigator.language.startsWith("ro") ? "ro" : "en");
document.documentElement.lang = current;

function show(language: Language) {
  current = language;
  document.documentElement.lang = language;
  for (const listener of listeners) listener();
}

/** The clinic's language counts only for visitors who did not choose one. */
export const showByDefault = (language: Language) => show(readChoice() ?? language);

export function chooseLanguage(language: Language) {
  localStorage.setItem(KEY, language);
  show(language);
}

/** For code outside the components. Inside them, useLanguage also follows the changes. */
export const currentLanguage = () => current;
export const currentTexts = () => TEXTS[current];

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

export function useLanguage() {
  const language = useSyncExternalStore(subscribe, currentLanguage);
  return {
    language,
    t: TEXTS[language],
    /** Picks between a text of the clinic and its English version, which can be missing. */
    pick: (text: string, english: string) => (language === "en" && english ? english : text),
  };
}
