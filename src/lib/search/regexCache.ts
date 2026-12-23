/**
 * Delade, förkompilerade regexar för relevans- och ämnesreglerna.
 *
 * Säkert även för g-flaggade mönster: `lastIndex` nollställs vid varje uttag,
 * och `matchAll`/`replace` arbetar på egna kopior eller börjar om från noll.
 * Cachen töms när den växer sig stor, så att en lång process med många bolag
 * inte läcker minne.
 */
const MAX_ENTRIES = 5000;

const cache = new Map<string, RegExp>();

export function cachedRegExp(source: string, flags = ""): RegExp {
  const key = `${flags}/${source}`;
  let pattern = cache.get(key);

  if (pattern === undefined) {
    if (cache.size >= MAX_ENTRIES) {
      cache.clear();
    }

    pattern = new RegExp(source, flags);
    cache.set(key, pattern);
  }

  pattern.lastIndex = 0;

  return pattern;
}

/**
 * Billig förhandskoll före en dyr regel: kan `literal` alls stå i `text`?
 *
 * Mönster med `\p{L}`-klasser och u/i-flaggor kostar runt en millisekund att
 * kompilera, och varumärkesreglerna nedan bygger ett per bolag. De flesta
 * rubriker nämner inte varumärket (eller inte bolagsformen) alls, och då ska
 * inget dyrt mönster byggas. Den här kollen är en bokstavlig regex med
 * `iu` — samma skiftlägesvikning som reglerna själva använder, så den säger
 * aldrig nej där den dyra regeln hade sagt ja — och den är billig att
 * kompilera eftersom den saknar teckenklasser.
 */
export function mayContain(text: string, literal: string): boolean {
  return cachedRegExp(
    literal.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"),
    "iu",
  ).test(text);
}

const LETTER_OR_DIGIT = /^[\p{L}\p{N}]$/u;

function isLetterOrDigitBefore(text: string, end: number): boolean {
  if (end <= 0) {
    return false;
  }

  const low = text.charCodeAt(end - 1);
  const start =
    low >= 0xdc00 && low <= 0xdfff && end >= 2 ? end - 2 : end - 1;

  return LETTER_OR_DIGIT.test(String.fromCodePoint(text.codePointAt(start)!));
}

function isLetterOrDigitAt(text: string, at: number): boolean {
  if (at >= text.length) {
    return false;
  }

  return LETTER_OR_DIGIT.test(String.fromCodePoint(text.codePointAt(at)!));
}

export function containsWholeWord(haystack: string, word: string): boolean {
  if (word.length === 0) {
    return cachedRegExp("(^|[^\\p{L}\\p{N}])([^\\p{L}\\p{N}]|$)", "u").test(
      haystack,
    );
  }

  for (
    let at = haystack.indexOf(word);
    at !== -1;
    at = haystack.indexOf(word, at + 1)
  ) {
    if (
      !isLetterOrDigitBefore(haystack, at) &&
      !isLetterOrDigitAt(haystack, at + word.length)
    ) {
      return true;
    }
  }

  return false;
}

/**
 * Bokstav eller siffra så som `[\p{L}\p{N}]` tolkas under `iu`-flaggorna —
 * byggs en gång så att ordgränskollerna nedan räknar exakt som de mönster de
 * ersätter.
 */
const LETTER_OR_DIGIT_IU = /^[\p{L}\p{N}]$/iu;

function codePointAt(text: string, at: number): string {
  return String.fromCodePoint(text.codePointAt(at)!);
}

function codePointBefore(text: string, end: number): string {
  const low = text.charCodeAt(end - 1);
  const start =
    low >= 0xdc00 && low <= 0xdfff && end >= 2 ? end - 2 : end - 1;

  return codePointAt(text, start);
}

/**
 * Skiljeteckenföljden mellan leden är entydig — den slutar vid första bokstav
 * eller siffra, och nästa led måste börja just där — så ingen backning behövs.
 */
export function containsBoundedPhrase(
  text: string,
  tokens: readonly string[],
): boolean {
  if (tokens.length === 0 || tokens.some((token) => token.length === 0)) {
    throw new Error("containsBoundedPhrase kräver icke-tomma led");
  }

  const escape = (token: string) =>
    token.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const first = cachedRegExp(escape(tokens[0]), "giu");
  const rest = tokens.slice(1).map((token) => cachedRegExp(escape(token), "iuy"));

  for (let match = first.exec(text); match !== null; match = first.exec(text)) {
    const start = match.index;
    // Överlappande förekomster ska också prövas, precis som regexmotorn gör.
    first.lastIndex = start + 1;

    if (start > 0 && LETTER_OR_DIGIT_IU.test(codePointBefore(text, start))) {
      continue;
    }

    let at = start + match[0].length;
    let ok = true;

    for (const next of rest) {
      const separatorStart = at;

      while (at < text.length && !LETTER_OR_DIGIT_IU.test(codePointAt(text, at))) {
        at += codePointAt(text, at).length;
      }

      next.lastIndex = at;
      const part = at > separatorStart ? next.exec(text) : null;

      if (part === null) {
        ok = false;
        break;
      }

      at += part[0].length;
    }

    if (ok && (at >= text.length || !LETTER_OR_DIGIT_IU.test(codePointAt(text, at)))) {
      first.lastIndex = 0;
      return true;
    }
  }

  return false;
}

/**
 * Textens ord: de sammanhängande följderna av bokstäver och siffror (så som
 * `[\p{L}\p{N}]` tolkas under `iu`), med startposition. Allt mellan dem är
 * skiljetecken och blanksteg.
 */
export function wordRuns(text: string): { word: string; start: number }[] {
  const runs: { word: string; start: number }[] = [];
  let at = 0;
  let runStart = -1;

  while (at < text.length) {
    const ch = codePointAt(text, at);

    if (LETTER_OR_DIGIT_IU.test(ch)) {
      if (runStart === -1) {
        runStart = at;
      }
    } else if (runStart !== -1) {
      runs.push({ word: text.slice(runStart, at), start: runStart });
      runStart = -1;
    }

    at += ch.length;
  }

  if (runStart !== -1) {
    runs.push({ word: text.slice(runStart), start: runStart });
  }

  return runs;
}

/** `word` är, skiftlägesokänsligt som under `iu`, exakt `literal`. */
export function equalsIgnoringCase(word: string, literal: string): boolean {
  return cachedRegExp(
    `^${literal.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`,
    "iu",
  ).test(word);
}

/** `word` slutar, skiftlägesokänsligt som under `iu`, på `literal`. */
export function endsWithIgnoringCase(word: string, literal: string): boolean {
  return cachedRegExp(
    `${literal.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}$`,
    "iu",
  ).test(word);
}
