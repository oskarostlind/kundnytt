/**
 * Hur en upphandling skrivs i morgonmejlet — en mening, med bolaget först.
 *
 * "deltog" och inte "har lagt anbud på" eller "har gått in i": TED
 * publicerar anbudsgivarna först i tilldelningsnotisen, alltså efter
 * beslutet. Vi vet aldrig om ett anbud medan upphandlingen pågår, och en
 * formulering som antyder det vore osann.
 */
export type ProcurementMailOutcome = "WON" | "LOST" | "UNKNOWN";

export function procurementMailVerb(
  outcome: ProcurementMailOutcome,
  buyerName: string | null | undefined,
): string {
  const buyer = buyerName?.trim();

  switch (outcome) {
    case "WON":
      return buyer ? `vann hos ${buyer}` : "vann en upphandling";
    case "LOST":
      return buyer ? `förlorade hos ${buyer}` : "förlorade en upphandling";
    default:
      return buyer
        ? `deltog i en upphandling hos ${buyer}`
        : "deltog i en upphandling";
  }
}

export function procurementMailSentence(item: {
  companyName: string;
  outcome: ProcurementMailOutcome;
  buyerName: string | null;
  title: string;
}): string {
  return `${item.companyName} ${procurementMailVerb(item.outcome, item.buyerName)}: ${item.title}`;
}

export function buildProcurementCountLabel(count: number): string {
  return count === 1 ? "1 upphandling" : `${count} upphandlingar`;
}
