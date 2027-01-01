import { graphemeLength, isNoSpaceScript } from "./text-metrics";

const FUNCTION_WORDS = new Set(
  (
    "a i in on to of at by the and or is an with her his my our its for " +
    // Indonesian (keep emotional pronouns like aku/kamu/dia/kita/kami out so they retain full rhythmic weight)
    "yang di dan ke dari ini itu nya ku mu tak tidak bukan dengan untuk pada akan sudah telah " +
    "adalah ada juga bisa saat seperti karena agar atau tapi tetapi kalau jika dalam atas bawah antara oleh sebagai " +
    // Spanish / Portuguese / Italian
    "el la los las un una de del en y o que por para con sin es son mi tu su me te se lo le da do no na em é são il gli che è sono " +
    // French
    "les des du et ou qui à dans par avec sans est sont mon ma mes ton ta tes je nous vous ils elles " +
    // German / Dutch
    "der die das den dem ein eine und oder aber auf von mit ohne ist sind ich du er sie wir het aan van zijn"
  ).split(" "),
);

const PRONOUNCE_FINAL_E_CUES = new Set(
  (
    "aku kamu dia kita kami yang di dan ke dari ini itu tak tidak bukan dengan untuk pada akan sudah bisa saat karena tapi dalam cinta hati rindu malam senja " +
    "el la los las que por para con sin pero como cuando donde noche vida amor corazón che il gli per sono sempre amore cuore notte não você com " +
    "wa ga ni wo de kara made kedo kimi boku watashi kokoro kaze yume sora dake"
  ).split(" "),
);

const HAN_KANA_HANGUL_RE = /[\u3040-\u30ff\u3400-\u4dbf\u4e00-\u9fff\uac00-\ud7af]/g;
const THAI_KHMER_RE = /[\u0e00-\u0e7f\u1780-\u17ff]/g;
const ABJAD_RE = /[\u0590-\u05ff\u0600-\u06ff\u0750-\u077f\u08a0-\u08ff]/g;

const wordSegmenter =
  typeof Intl !== "undefined" && "Segmenter" in Intl
    ? new Intl.Segmenter(undefined, { granularity: "word" })
    : null;

export function tokenizeLyricLine(text: string): string[] {
  const trimmed = text.trim();
  if (!trimmed) return [];
  if (!isNoSpaceScript(trimmed) || !wordSegmenter) {
    return trimmed.split(/\s+/).filter(Boolean);
  }
  const tokens: string[] = [];
  for (const seg of wordSegmenter.segment(trimmed)) {
    const piece = seg.segment.trim();
    if (!piece) continue;
    if (seg.isWordLike || tokens.length === 0) {
      tokens.push(piece);
    } else {
      const lastIdx = tokens.length - 1;
      const prev = tokens[lastIdx];
      if (prev !== undefined) {
        tokens[lastIdx] = `${prev}${piece}`;
      }
    }
  }
  return tokens;
}

export function linePronouncesFinalE(lineText: string): boolean {
  const tokens = lineText.toLowerCase().match(/\p{L}+/gu);
  if (!tokens) return false;
  let hits = 0;
  for (const tok of tokens) {
    if (PRONOUNCE_FINAL_E_CUES.has(tok)) {
      hits += 1;
      if (hits >= 1) return true;
    }
  }
  return false;
}

export function estimateSyllables(word: string, pronounceFinalE = false): number {
  const clean = word.replace(/[^\p{L}\p{N}]/gu, "");
  if (!clean) return 0.7;

  const cjk = clean.match(HAN_KANA_HANGUL_RE);
  if (cjk && cjk.length > 0) {
    // One Han/Hangul character is roughly one syllable; small kana attach to
    // the preceding mora instead of adding another beat.
    const mora = graphemeLength(clean.replace(/[ゃゅょっャュョッ]/g, ""));
    return Math.max(1, mora);
  }

  const thai = clean.match(THAI_KHMER_RE);
  if (thai && thai.length > 0) {
    return Math.max(1, graphemeLength(clean));
  }

  const abjad = clean.match(ABJAD_RE);
  if (abjad && abjad.length > 0) {
    // Unvocalized Arabic/Hebrew: counting letters overstates syllables.
    return Math.max(1, graphemeLength(clean) * 0.55);
  }

  const lower = clean.toLowerCase();
  const vowels = lower.match(/[aeiouyà-öø-ÿ]+/g) ?? [];
  let count = Math.max(1, vowels.length);
  // Count true vowel hiatus (e.g. Indonesian/Romance "dia", "bahagia", "siapa", "suara")
  // while avoiding English digraphs ("people", "heart", "near", "year", "-tion", "qu-").
  if (!/(?:ti|si|ci)on$/.test(lower)) {
    const noQu = lower.replace(/qu(?=[aeiou])/g, "q");
    const hiatusRe = pronounceFinalE
      ? /(?:ia|io|iu|ua|uo|eo|ea)/g
      : /(?:ia|io|iu|ua|uo|(?<!p)eo|ea$)/g;
    const hiatus = noQu.match(hiatusRe);
    if (hiatus) count += hiatus.length;
  }
  // Apply English silent-e rule unless the line is Indonesian/Romance/Romaji,
  // or the word ends in syllabic -le (little/people) or unambiguous non-English endings.
  const syllabicLe = /[^aeiouy]le$/.test(lower);
  const unambiguousNonEnglishE =
    /(?:che|ghe|tte|ppe|zze)$/.test(lower) ||
    (count >= 3 && /(?:ore|are|ire|ere|ale|ole|ene|ine)$/.test(lower));
  const likelyEnglishSilentE =
    !pronounceFinalE && lower.endsWith("e") && count > 1 && !syllabicLe && !unambiguousNonEnglishE;
  if (likelyEnglishSilentE) {
    count -= 1;
  }
  if (FUNCTION_WORDS.has(lower)) {
    return Math.max(0.48, count * 0.58);
  }
  return count;
}

export function punctuationPause(word: string): number {
  if (/[.!?。！？]$/.test(word)) return 0.55;
  if (/[,;:、，]$/.test(word)) return 0.3;
  return 0;
}
