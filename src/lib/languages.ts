export const DEFAULT_TRANSLATE_LANG = "en";

export interface TranslateLanguageOption {
  code: string;
  short: string;
  label: string;
}

export const TRANSLATE_LANGUAGES: readonly TranslateLanguageOption[] = [
  { code: "en", short: "EN", label: "English" },
  { code: "id", short: "ID", label: "Indonesian" },
  { code: "ms", short: "MS", label: "Malay" },
  { code: "ja", short: "JA", label: "Japanese" },
  { code: "ko", short: "KO", label: "Korean" },
  { code: "zh-CN", short: "ZH", label: "Chinese" },
  { code: "es", short: "ES", label: "Spanish" },
  { code: "fr", short: "FR", label: "French" },
  { code: "de", short: "DE", label: "German" },
  { code: "pt", short: "PT", label: "Portuguese" },
  { code: "ar", short: "AR", label: "Arabic" },
  { code: "ru", short: "RU", label: "Russian" },
] as const;

export function getLanguageOption(code: string): TranslateLanguageOption {
  const normalized = code.trim().toLowerCase();
  return (
    TRANSLATE_LANGUAGES.find((item) => item.code.toLowerCase() === normalized) ?? {
      code: DEFAULT_TRANSLATE_LANG,
      short: "EN",
      label: "English",
    }
  );
}

export function isSameLanguage(detected: string | null | undefined, target: string): boolean {
  if (!detected) return false;
  const d = detected.trim().toLowerCase();
  const t = target.trim().toLowerCase();
  if (!d || !t) return false;
  if (d === t) return true;
  return d.split("-")[0] === t.split("-")[0];
}
