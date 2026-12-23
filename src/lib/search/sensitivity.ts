/**
 * Filternivån, som resten av sökkoden ser den.
 *
 * Egen typ och inte Prisma-enumen rakt av. Modulen får medvetet **inte**
 * importera något ur `src/generated/prisma`: den katalogen är ignorerad i git
 * och finns bara efter `prisma generate`, medan enhetstesterna körs med
 * `node --test` utan byggsteg. Ett sådant importled hade gjort hela
 * relevanssviten oköbar på en ren utcheckning.
 *
 * Värdena är avsiktligt identiska med enumens, så gränssnittet mot databasen
 * är en identitet och inte en översättningstabell som kan glida isär.
 */
export type SensitivityLevel = "STRICT" | "BALANCED" | "OPEN";

export const DEFAULT_SENSITIVITY: SensitivityLevel = "BALANCED";

export const SENSITIVITY_LEVELS: readonly SensitivityLevel[] = [
  "STRICT",
  "BALANCED",
  "OPEN",
];

/**
 * Formulärvärdet som betyder "följ kontots förval".
 *
 * En `<select>` kan inte skicka null, och en tom sträng är svår att skilja
 * från ett fält som aldrig fylldes i. Ett uttalat värde gör avsikten läsbar
 * både i markupen och i en nätverksloggning.
 */
export const INHERIT_VALUE = "INHERIT";

export interface SensitivityCopy {
  label: string;
  description: string;
}

/**
 * Texterna i gränssnittet. Ligger här och inte i komponenten, eftersom samma
 * beskrivning ska stå på kontosidan och vid varje bolag — och två kopior av
 * en förklaring är två chanser att beskriva olika beteenden.
 */
export const SENSITIVITY_COPY: Record<SensitivityLevel, SensitivityCopy> = {
  STRICT: {
    label: "Strikt",
    description:
      "Bara affärshändelser: ägarbyte, order, konkurs, varsel, expansion, rekrytering. Sport och börskrönikor slängs.",
  },
  BALANCED: {
    label: "Balanserad",
    description:
      "Förvalet. Sport och börskrönikor slängs inte — de hamnar bland de osäkra träffarna i stället för bland de säkra.",
  },
  OPEN: {
    label: "Allt om bolaget",
    description:
      "Allt där bolaget är subjekt, inklusive sport. Rätt nivå för en idrottsförening, där matchen är nyheten.",
  },
};

export function isSensitivityLevel(value: unknown): value is SensitivityLevel {
  return (
    typeof value === "string" &&
    (SENSITIVITY_LEVELS as readonly string[]).includes(value)
  );
}

/**
 * Tolkar ett värde från ett formulär. Okända värden faller tillbaka på
 * förvalet i stället för att kasta: en trasig POST ska inte kunna slå ut
 * inställningssidan, och förvalet är alltid ett försvarbart utfall.
 */
export function parseSensitivityLevel(value: unknown): SensitivityLevel {
  return isSensitivityLevel(value) ? value : DEFAULT_SENSITIVITY;
}

/**
 * Vilken nivå som faktiskt gäller för en bevakning.
 *
 * Bolagets egen nivå vinner, annars kontots förval. Att bolagsnivån är
 * nullbar är hela poängen: ett bolag som aldrig ställts in ska följa med när
 * förvalet ändras.
 */
export function resolveSensitivity(
  companyLevel: string | null | undefined,
  accountDefault: string | null | undefined,
): SensitivityLevel {
  if (isSensitivityLevel(companyLevel)) {
    return companyLevel;
  }

  if (isSensitivityLevel(accountDefault)) {
    return accountDefault;
  }

  return DEFAULT_SENSITIVITY;
}
