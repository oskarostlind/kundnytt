/**
 * Kundnytts delade klassordförråd.
 *
 * Samma knapp ska se likadan ut i inkorgen, portföljen och kontovyn — och när
 * den ändras ska den ändras på ett ställe. Konstanter i stället för en
 * komponent per variant: de flesta anropsställen är serverkomponenter med
 * olika element (<button>, <Link>, <a>), och en klassträng lägger sig ovanpå
 * alla tre utan att tvinga fram wrappers.
 *
 * Tokens (papper/ark/falt, ink-skalan, hav/gran/rost) definieras i
 * globals.css. Hierarkiregeln: hav är enda accenten och betyder "primär
 * handling eller länk", gran betyder "godkänn", rost betyder "ta bort".
 */

/** Primär handling — en per vy. */
export const BTN_PRIMARY =
  "inline-flex h-11 items-center justify-center gap-2 rounded-lg bg-hav px-5 text-sm font-medium text-white transition-[background-color,transform] duration-150 hover:bg-hav-djup active:scale-[0.98] dark:text-[#131211]";

/** Sekundär handling — tyst, på ark med hårlinje. */
export const BTN_SECONDARY =
  "inline-flex h-11 items-center justify-center gap-2 rounded-lg border border-linje bg-ark px-5 text-sm font-medium text-ink transition-[background-color,transform] duration-150 hover:bg-falt active:scale-[0.98]";

/** Godkänn — gran, samma tyngd som primären men grön semantik. */
export const BTN_APPROVE =
  "inline-flex h-10 items-center justify-center gap-2 rounded-lg bg-gran px-4 text-sm font-medium text-white transition-[background-color,transform] duration-150 hover:bg-gran-djup active:scale-[0.98] dark:text-[#131211]";

/** Destruktiv handling — rost, tyst tills man hovrar. */
export const BTN_DANGER =
  "inline-flex h-10 items-center justify-center gap-2 rounded-lg border border-rost/30 px-4 text-sm font-medium text-rost transition-[background-color,transform] duration-150 hover:bg-rost-hinna active:scale-[0.98]";

/** Liten tyst knapp — verktygsrader, avbryt. */
export const BTN_QUIET =
  "inline-flex h-9 items-center justify-center gap-2 rounded-lg px-3 text-sm font-medium text-ink-mild transition-colors duration-150 hover:bg-falt hover:text-ink";

/** Kort: ark med skiktad skugga (ring i mörkt läge), utan kantlinje. */
export const CARD = "rounded-xl bg-ark shadow-kort";

/** Nedsänkt inmatningsfält — mörkare än omgivningen, inte ljusare. */
export const INPUT =
  "block h-11 w-full rounded-lg bg-falt px-3.5 text-sm text-ink placeholder:text-ink-blek shadow-[inset_0_0_0_1px_var(--linje-svag)] outline-none transition-shadow focus:shadow-[inset_0_0_0_1.5px_var(--hav)]";

/** Select i samma familj som INPUT. */
export const SELECT =
  "rounded-lg bg-falt px-3 py-2 text-sm text-ink shadow-[inset_0_0_0_1px_var(--linje-svag)] outline-none transition-shadow focus:shadow-[inset_0_0_0_1.5px_var(--hav)] disabled:opacity-60";

/** Kicker — tidningens vinjett: liten, spärrad, mono. ink-mild och inte
    ink-svag: vinjetten bär ofta bolagsnamnet och måste klara kontrastkraven
    även i 11px. */
export const KICKER =
  "font-mono text-[11px] font-medium uppercase tracking-[0.14em] text-ink-mild";

/** Källrad — datum och källa i mono, som ett pressklipps notisrad. */
export const BYLINE = "font-mono text-xs tabular-nums text-ink-svag";

/** Textlänk i brödtext. */
export const TEXT_LINK =
  "font-medium text-hav underline decoration-hav/30 underline-offset-4 transition-colors hover:decoration-hav";

/** Felmeddelande i formulär. */
export const ALERT_ERROR =
  "rounded-lg bg-rost-hinna px-4 py-3 text-sm text-rost shadow-[inset_0_0_0_1px_var(--rost-hinna)]";

/** Bekräftelse/notis i formulär. */
export const ALERT_NOTICE =
  "rounded-lg bg-gran-hinna px-4 py-3 text-sm text-gran shadow-[inset_0_0_0_1px_var(--gran-hinna)]";
