/**
 * Hur brett en bevakning matchar, som resten av sökkoden ser det.
 *
 * Egen typ och inte Prisma-enumen rakt av — av samma skäl som
 * `SensitivityLevel`: den här modulen får inte importera något ur
 * `src/generated/prisma`, som är ogit-spårad och saknas tills `prisma
 * generate` körts, medan enhetstesterna körs med `node --test` utan byggsteg.
 *
 * Till skillnad från `NewsSensitivity` finns inget kontoförval att ärva.
 * `NewsSensitivity` avgör hur hårt filtret sållar bland träffar som redan
 * handlar om bolaget; `MatchMode` avgör en annan fråga — räcker det att
 * bolaget nämns, eller krävs en affärshändelse? De två är oberoende och kan
 * kombineras fritt.
 */
export type MatchMode = "BRED" | "SKARPT";

export const DEFAULT_MATCH_MODE: MatchMode = "BRED";

export const MATCH_MODES: readonly MatchMode[] = ["BRED", "SKARPT"];

export interface MatchModeCopy {
  label: string;
  description: string;
}

/**
 * Texterna i gränssnittet. Samma resonemang som `SENSITIVITY_COPY`: en
 * beskrivning på ett ställe, återanvänd vid tillägget och i portföljen.
 */
export const MATCH_MODE_COPY: Record<MatchMode, MatchModeCopy> = {
  BRED: {
    label: "Bred",
    description: "Förvalet. Allt som passerar relevansfiltret mejlas.",
  },
  SKARPT: {
    label: "Skärpt",
    description:
      "Bara materiella bolagshändelser: förvärv, konkurs, varsel, ledningsbyte, större avtal, kapitalanskaffning, expansion. Produkt- och kampanjnyheter filtreras bort.",
  },
};

export function isMatchMode(value: unknown): value is MatchMode {
  return typeof value === "string" && (MATCH_MODES as readonly string[]).includes(value);
}

/**
 * Tolkar ett värde från ett formulär. Okända värden faller tillbaka på
 * förvalet i stället för att kasta — en trasig POST ska inte kunna slå ut
 * sidan, och `BRED` är alltid ett försvarbart utfall.
 */
export function parseMatchMode(value: unknown): MatchMode {
  return isMatchMode(value) ? value : DEFAULT_MATCH_MODE;
}
