"use client";

import Link from "next/link";
import {
  startTransition,
  useActionState,
  useMemo,
  useState,
  useTransition,
} from "react";
import {
  checkImportVolumes,
  commitImport,
  previewImport,
  type VolumeCheckResult,
} from "@/lib/import/actions";
import type { ImportRow, ImportRowStatus } from "@/lib/import/buildImportPreview";
import {
  EMPTY_COMMIT_STATE,
  EMPTY_PREVIEW_STATE,
} from "@/lib/import/importState";
import { formatOrgNumber, normalizeOrgNumber } from "@/lib/procurement/orgNumber";
import {
  ALERT_ERROR,
  ALERT_NOTICE,
  BTN_PRIMARY,
  BTN_QUIET,
  BTN_SECONDARY,
  BYLINE,
  CARD,
  KICKER,
  SELECT,
} from "@/components/ui";

/**
 * Ett formulär för filen och formvalen, ett för själva importen.
 *
 * Filen skickas med varje gång användaren ändrar blad, kolumn eller
 * rubrikinställning. Det ersätter en tidigare lösning där hela rutnätet skickades
 * fram och tillbaka som JSON i ett dolt fält — se `previewImport` för varför den
 * vägen gick sönder precis för de största filerna.
 *
 * **Varför filen också hålls i React-tillstånd.** React nollställer ett
 * okontrollerat formulär när dess åtgärd är klar. För ett textfält är det
 * hjälpsamt; för ett filfält betyder det att valet är borta efter första
 * granskningen, och nästa "Uppdatera" hade skickat en tom begäran och svarat
 * "Välj en fil att importera" på en fil användaren tydligt redan valt. Därför
 * fångas `File`-objektet vid valet och läggs tillbaka i formulärdatan innan
 * åtgärden anropas.
 *
 * Allt tjänsten gissat syns som ifyllda kontroller användaren kan ändra. En
 * gissning som inte går att se går inte att rätta, och det är hela skillnaden
 * mellan ett förslag och ett antagande.
 */

/** Statusfärger i tokenspråket: gran = kommer med, rost = behöver en blick,
    blek/svag = ignoreras. */
const STATUS_STYLES: Record<ImportRowStatus, string> = {
  ok: "text-gran",
  empty: "text-ink-blek",
  implausible: "text-rost",
  "duplicate-in-file": "text-ink-svag",
  "already-watched": "text-ink-svag",
};

const STATUS_LABELS: Record<ImportRowStatus, string> = {
  ok: "Importeras",
  empty: "Tom",
  implausible: "Ej bolagsnamn",
  "duplicate-in-file": "Dubblett i filen",
  "already-watched": "Bevakas redan",
};

/** Filväljaren i samma familj som INPUT — nedsänkt fält med inset-ring —
    men rymligare och med rounded-xl, eftersom den är stegets huvudyta. */
const FILE_FIELD =
  "w-full rounded-xl bg-falt px-4 py-3 text-sm text-ink shadow-[inset_0_0_0_1px_var(--linje-svag)] outline-none transition-shadow focus:shadow-[inset_0_0_0_1.5px_var(--hav)] file:mr-4 file:rounded-lg file:border-0 file:bg-ark file:px-3 file:py-1.5 file:text-sm file:font-medium file:text-ink";

/** Besked som varken är fel eller bekräftelse — lugnt, på fält-ytan. */
const NOTE_MUTED =
  "rounded-lg bg-falt px-4 py-3 text-sm text-ink-mild shadow-[inset_0_0_0_1px_var(--linje-svag)]";

/**
 * Rader som inte importeras visas först.
 *
 * En lista på 150 rader där de 145 lyckade ligger överst gör att de fem
 * problematiska aldrig blir lästa — och de fem är hela skälet till att
 * granskningen finns.
 */
/**
 * Inklistrad text blir en fil, och går sedan exakt samma väg som en uppladdad.
 *
 * Alternativet vore en andra serverfunktion med egen tolkning, egen
 * dubblettkontroll och eget tak — tre ställen till där importen kan börja bete
 * sig olika beroende på hur listan kom in. Här finns i stället en enda
 * granskning, och den vet inte om raderna kom från Excel eller ur en
 * urklippsbuffert.
 *
 * Varje rad citeras, så att ett bolagsnamn med kommatecken förblir ett namn
 * och inte blir två kolumner.
 */
function pastedNamesToFile(text: string): File | null {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.length > 0);

  if (lines.length === 0) {
    return null;
  }

  const csv = lines
    .map((line) => `"${line.replaceAll('"', '""')}"`)
    .join("\n");

  return new File([csv], "inklistrade-bolag.txt", { type: "text/plain" });
}

/**
 * Numret som det ska läsas, inte som det står i filen.
 *
 * Filen kan skriva `5560009994`, `556000-9994` eller `165560009994` — samma
 * nummer, tre skepnader. Granskningen visar den ena formen konsekvent, så att
 * en avvikande rad är en avvikande *uppgift* och inte bara ett annat format.
 */
function visaOrgNr(raw: string): string {
  const normalized = normalizeOrgNumber(raw);

  return normalized ? formatOrgNumber(normalized) : raw;
}

function sortForReview(rows: ImportRow[]): ImportRow[] {
  return [...rows].sort((a, b) => {
    const aOk = a.status === "ok" ? 1 : 0;
    const bOk = b.status === "ok" ? 1 : 0;

    return aOk !== bOk ? aOk - bOk : a.lineNumber - b.lineNumber;
  });
}

/**
 * Bara bedömningen "ser inte ut som ett bolagsnamn" går att köra över.
 *
 * De andra avslagen är inte bedömningar utan fakta: en tom cell har inget namn,
 * och en dubblett skulle ändå tas bort på servern. Att erbjuda en kryssruta som
 * inte gör något vore värre än att inte erbjuda någon.
 */
function isForcible(row: ImportRow): boolean {
  return row.status === "implausible" && row.name.length > 0;
}

export function ImportWizard() {
  const [preview, previewAction, previewPending] = useActionState(
    previewImport,
    EMPTY_PREVIEW_STATE,
  );
  const [commit, commitAction, commitPending] = useActionState(
    commitImport,
    EMPTY_COMMIT_STATE,
  );

  /** Rader användaren tagit med trots att de sorterats bort, per radnummer. */
  const [forced, setForced] = useState<ReadonlySet<number>>(new Set());
  /** Den valda filen, som överlever att formuläret nollställs. */
  const [file, setFile] = useState<File | null>(null);
  /** Fil eller inklistrad text. Två vägar in, en granskning. */
  const [mode, setMode] = useState<"file" | "paste">("file");
  const [pasted, setPasted] = useState("");

  /** Utfallet av "Kontrollera bolagsstorlek". Null = inte kört ännu. */
  const [volumeResult, setVolumeResult] = useState<VolumeCheckResult | null>(
    null,
  );
  const [volumePending, startVolumeCheck] = useTransition();
  /** Namn användaren satt Skärpt på, förhandsifyllt av volymkontrollen. */
  const [skarptNames, setSkarptNames] = useState<ReadonlySet<string>>(
    new Set(),
  );

  // Radnumren betyder något helt annat efter ett blad- eller kolumnbyte. Att
  // behålla kryssen då hade tagit med rader användaren aldrig tittat på.
  const shapeKey = `${preview.fileName}|${preview.sheetIndex}|${preview.columnIndex}|${preview.hasHeaderRow}`;

  // Nollställs under rendering i stället för i en effekt — det mönster React
  // själv rekommenderar för "återställ tillstånd när en nyckel ändras": ett
  // extra render-pass utan commit i stället för en cascading effekt.
  const [renderedShapeKey, setRenderedShapeKey] = useState(shapeKey);

  if (renderedShapeKey !== shapeKey) {
    setRenderedShapeKey(shapeKey);
    setForced(new Set());
    // Samma skäl som `forced` ovan: en ny lista rader gör en tidigare
    // volymkontroll missvisande — den svarade på en annan uppsättning namn.
    setVolumeResult(null);
    setSkarptNames(new Set());
  }

  const pastedLineCount = useMemo(
    () => pasted.split(/\r?\n/).filter((line) => line.trim().length > 0).length,
    [pasted],
  );

  const rows = useMemo(() => preview.preview?.rows ?? [], [preview.preview]);
  const counts = preview.preview?.counts;
  const importable = useMemo(
    () => preview.preview?.importable ?? [],
    [preview.preview],
  );
  /** Rader som bara bidrar med ett org.nr till en bevakning som redan finns. */
  const backfillRows = useMemo(
    () => preview.preview?.backfill ?? [],
    [preview.preview],
  );
  const orgNumberCount = preview.preview?.orgNumberCount ?? 0;

  /** De rader som blir nya bevakningar: godkända plus de användaren tvingat in. */
  const newRows = useMemo(
    () => [
      ...importable,
      ...rows.filter((row) => isForcible(row) && forced.has(row.lineNumber)),
    ],
    [rows, importable, forced],
  );

  const namesToImport = useMemo(() => newRows.map((row) => row.name), [newRows]);

  /** Radnumren som bidrar med ett nummer utan att skapa något nytt. */
  const backfillLines = useMemo(
    () => new Set(backfillRows.map((row) => row.lineNumber)),
    [backfillRows],
  );

  /**
   * Vad som faktiskt postas: namn *och* nummer, för både nya bevakningar och
   * påfyllnaderna. Servern räknar om allt — det här är ett förslag, inte ett
   * beslut.
   */
  const entriesToImport = useMemo(
    () =>
      [...newRows, ...backfillRows].map((row) => ({
        name: row.name,
        orgNumber: row.orgNumber,
      })),
    [newRows, backfillRows],
  );

  function submitPreview(event: React.FormEvent<HTMLFormElement>): void {
    event.preventDefault();

    const data = new FormData(event.currentTarget);

    if (mode === "paste") {
      const built = pastedNamesToFile(pasted);

      if (!built) {
        return;
      }

      setFile(built);
      data.set("file", built);
      // Rubrikraden gissas som för en fil, och kan rättas med kryssrutan.
      // Att tvinga "ingen rubrik" vore fel lika ofta som rätt: den som
      // kopierar en kolumn ur Excel får med rubriken på köpet.
    } else {
      const chosen = data.get("file");

      if (chosen instanceof File && chosen.size > 0) {
        setFile(chosen);
      } else if (file) {
        data.set("file", file);
      }
    }

    startTransition(() => previewAction(data));
  }

  function toggleForced(lineNumber: number): void {
    setForced((current) => {
      const next = new Set(current);

      if (!next.delete(lineNumber)) {
        next.add(lineNumber);
      }

      return next;
    });
  }

  function toggleSkarpt(name: string): void {
    setSkarptNames((current) => {
      const next = new Set(current);

      if (!next.delete(name)) {
        next.add(name);
      }

      return next;
    });
  }

  function checkVolumes(): void {
    startVolumeCheck(async () => {
      const result = await checkImportVolumes(namesToImport);

      setVolumeResult(result);
      setSkarptNames(new Set(result.highVolumeNames));
    });
  }

  if (commit.status === "done") {
    return (
      <section className={`${CARD} p-6`}>
        <p className={BYLINE}>Steg 3 av 3</p>
        <h2 className="mt-1 mb-3 text-lg font-semibold tracking-tight text-ink">
          Importen är klar
        </h2>
        <p role="status" className={`mb-4 ${ALERT_NOTICE}`}>
          {commit.created} bolag lades till
          {/* Påfyllnaden räknas för sig. Noll skapade och hundrafemtio ifyllda
              är en lyckad körning — och den vanligaste när samma fil laddas
              upp en andra gång för att komplettera med organisationsnummer. */}
          {commit.backfilled > 0
            ? `, ${commit.backfilled} befintliga fick sitt organisationsnummer`
            : ""}
          {commit.skipped > 0 ? `, ${commit.skipped} hoppades över` : ""}.
        </p>

        {/* Säger när första mejlet kommer. Utan raden är nästa upplevelse en
            tom inkorg, och en tom inkorg direkt efter en import läses som att
            importen misslyckades. */}
        <p className="mb-4 text-sm leading-relaxed text-ink-mild">
          Vi letar igenom listan i natt — första mejlet kommer i morgon bitti.
          Vill du se direkt: Mina bolag → Avancerat → Leta nyheter för alla.
        </p>

        {/* Importen lyckades, men något föll bort. Ett besked som inte är ett
            felmeddelande, eftersom inget gick fel. */}
        {commit.error ? (
          <p className={`mb-4 ${NOTE_MUTED}`}>{commit.error}</p>
        ) : null}
        <Link href="/dashboard/companies" className={BTN_PRIMARY}>
          Till Mina bolag
        </Link>
      </section>
    );
  }

  const ready = preview.status === "ready" && preview.preview !== null;
  /** Nummerkolumnen visas bara när det finns en — annars är den tom pynt. */
  const visarOrgNr = preview.orgNumberColumnIndex !== null;

  return (
    <div className="flex flex-col gap-6">
      <section className={`${CARD} p-6`}>
        <p className={BYLINE}>Steg 1 av 3</p>
        <h2 className="mt-1 mb-1 text-lg font-semibold tracking-tight text-ink">
          Hämta listan
        </h2>
        <p className="mb-4 text-sm text-ink-mild">
          Ladda upp en fil, eller klistra in namnen direkt. Inget sparas förrän
          du bekräftat listan.
        </p>

        {/* Två knappar och inte en rullgardin: valet har två alternativ och
            båda ska synas utan ett klick. */}
        <div className="mb-4 inline-flex rounded-lg bg-falt p-1 shadow-[inset_0_0_0_1px_var(--linje-svag)]">
          {(
            [
              ["file", "Från fil"],
              ["paste", "Klistra in namn"],
            ] as const
          ).map(([value, label]) => (
            <button
              key={value}
              type="button"
              onClick={() => setMode(value)}
              aria-pressed={mode === value}
              className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
                mode === value
                  ? "bg-ark text-ink shadow-kort"
                  : "text-ink-mild hover:text-ink"
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        {preview.status === "error" && preview.error ? (
          <p role="alert" className={`mb-4 ${ALERT_ERROR}`}>
            {preview.error}
          </p>
        ) : null}

        {/* Ett enda formulär för filen och formvalen, så att varje ändring
            nedan kan läsa om filen utan att användaren väljer den på nytt. */}
        <form onSubmit={submitPreview} className="flex flex-col gap-4">
          {mode === "file" ? (
            <label className="flex flex-col gap-1.5">
              <span className="text-sm font-medium text-ink">Fil</span>
              <input
                type="file"
                name="file"
                accept=".xlsx,.csv,.tsv,.txt"
                onChange={(event) => setFile(event.target.files?.[0] ?? null)}
                className={FILE_FIELD}
              />
              {/* Filfältet kan se tomt ut efter en nollställning trots att
                  filen finns kvar. Namnet under är beviset på att den gör det. */}
              {file ? (
                <span className={BYLINE}>Vald fil: {file.name}</span>
              ) : null}
            </label>
          ) : (
            <label className="flex flex-col gap-1.5">
              <span className="text-sm font-medium text-ink">
                Ett bolagsnamn per rad
              </span>
              <textarea
                value={pasted}
                onChange={(event) => setPasted(event.target.value)}
                rows={8}
                spellCheck={false}
                placeholder={"Nordfjord Mekaniska AB\nExempelby Svets & Smide\nExempelbolaget AB"}
                className="w-full rounded-xl bg-falt px-4 py-3 font-mono text-sm leading-relaxed text-ink shadow-[inset_0_0_0_1px_var(--linje-svag)] outline-none transition-shadow placeholder:text-ink-blek focus:shadow-[inset_0_0_0_1.5px_var(--hav)]"
              />
              <span className={BYLINE}>
                {pastedLineCount === 0
                  ? "Kopiera gärna kolumnen rakt ur Excel — en rad per bolag."
                  : `${pastedLineCount} ${pastedLineCount === 1 ? "rad" : "rader"} inklistrade.`}
              </span>
            </label>
          )}

          {ready ? (
            <>
              {/* Talar om att kryssrutan nedan finns, så att servern kan skilja
                  "urkryssad" från "fältet skickades inte". */}
              <input type="hidden" name="hasHeaderRowPresent" value="1" />
              {/* Samma markör för nummerkolumnen: "Ingen" är ett val, och ett
                  val ska inte gissas bort vid nästa omritning. */}
              <input type="hidden" name="orgNumberColumnPresent" value="1" />
              {/* Vilket blad valen nedan gjordes för. Skiljer det sig från det
                  valda bladet gissar servern om i stället för att tillämpa ett
                  kolumnval som betydde något annat. */}
              <input
                type="hidden"
                name="renderedSheetIndex"
                value={preview.sheetIndex}
              />

              <div className="flex flex-col gap-4 sm:flex-row sm:flex-wrap sm:items-end">
                {preview.sheets.length > 1 ? (
                  <label className="flex flex-col gap-1.5 sm:w-56">
                    <span className="text-sm font-medium text-ink">Blad</span>
                    <select
                      name="sheetIndex"
                      defaultValue={preview.sheetIndex}
                      key={`sheet-${preview.sheetIndex}`}
                      className={SELECT}
                    >
                      {preview.sheets.map((sheet) => (
                        <option key={sheet.index} value={sheet.index}>
                          {sheet.name} ({sheet.rowCount} rader)
                        </option>
                      ))}
                    </select>
                  </label>
                ) : null}

                <label className="flex flex-1 flex-col gap-1.5 sm:min-w-52">
                  <span className="text-sm font-medium text-ink">
                    Kolumn med bolagsnamn
                  </span>
                  <select
                    name="columnIndex"
                    defaultValue={preview.columnIndex}
                    key={`column-${preview.sheetIndex}-${preview.columnIndex}`}
                    className={SELECT}
                  >
                    {preview.columns.map((column) => (
                      <option key={column.index} value={column.index}>
                        {column.label}
                        {column.sample ? ` — t.ex. ${column.sample}` : ""}
                      </option>
                    ))}
                  </select>
                </label>

                {/* Frivillig, och därför med "Ingen" överst. Ett fel
                    organisationsnummer skrivs in i profilen och styr sedan
                    varje registerhämtning — hellre inget nummer än fel. */}
                <label className="flex flex-1 flex-col gap-1.5 sm:min-w-52">
                  <span className="text-sm font-medium text-ink">
                    Organisationsnummer{" "}
                    <span className="font-normal text-ink-svag">(valfritt)</span>
                  </span>
                  <select
                    name="orgNumberColumnIndex"
                    defaultValue={preview.orgNumberColumnIndex ?? ""}
                    key={`orgcol-${preview.sheetIndex}-${preview.orgNumberColumnIndex ?? "ingen"}`}
                    className={SELECT}
                  >
                    <option value="">Ingen</option>
                    {preview.columns
                      .filter((column) => column.index !== preview.columnIndex)
                      .map((column) => (
                        <option key={column.index} value={column.index}>
                          {column.label}
                          {column.sample ? ` — t.ex. ${column.sample}` : ""}
                        </option>
                      ))}
                  </select>
                </label>

                <label className="flex items-center gap-2 pb-2.5 text-sm text-ink-mild">
                  <input
                    type="checkbox"
                    name="hasHeaderRow"
                    value="true"
                    defaultChecked={preview.hasHeaderRow}
                    key={`header-${preview.sheetIndex}-${String(preview.hasHeaderRow)}`}
                    className="size-4 accent-hav"
                  />
                  Första raden är rubriker
                </label>
              </div>
            </>
          ) : null}

          <div>
            {/* Primär tills granskningen finns; därefter tar Importera-knappen
                i nästa steg över som vyns enda accent. */}
            <button
              type="submit"
              disabled={
                previewPending ||
                (mode === "file" ? file === null : pastedLineCount === 0)
              }
              className={`${ready ? BTN_SECONDARY : BTN_PRIMARY} disabled:cursor-not-allowed disabled:opacity-50`}
            >
              {previewPending ? "Läser…" : ready ? "Uppdatera" : "Granska"}
            </button>
          </div>
        </form>
      </section>

      {ready ? (
        <section className={`${CARD} p-6`}>
          <p className={BYLINE}>Steg 2 av 3</p>
          <h2 className="mt-1 mb-1 text-lg font-semibold tracking-tight text-ink">
            Granska
          </h2>
          <p className="mb-2 text-sm text-ink-mild">
            {counts?.ok ?? 0} nya bolag av {rows.length} rader.
            {counts && counts["already-watched"] > 0
              ? ` ${counts["already-watched"]} finns redan bland dina bolag.`
              : ""}
            {counts && counts["duplicate-in-file"] > 0
              ? ` ${counts["duplicate-in-file"]} är dubbletter i filen.`
              : ""}
            {counts && counts.implausible > 0
              ? ` ${counts.implausible} ser inte ut som bolagsnamn.`
              : ""}
          </p>

          {/* Numren räknas för sig. Den som ser "0 av 150" vet direkt att
              nummerkolumnen är fel vald — och den som ser "142 av 150" vet att
              åtta rader behöver en blick, utan att leta efter dem. */}
          {visarOrgNr ? (
            <p className="mb-2 text-sm text-ink-mild">
              <span className="tabular-nums">{orgNumberCount}</span> av{" "}
              <span className="tabular-nums">{rows.length}</span> rader har ett
              giltigt organisationsnummer.
              {backfillRows.length > 0
                ? ` ${backfillRows.length} bolag som redan finns får sitt nummer ifyllt.`
                : ""}
            </p>
          ) : null}

          {/* Gissningarna sägs rakt ut. Den som ser "Kolumn 1" och 120 avslag
              ska förstå att det är kolumnvalet som är fel, inte filen. */}
          {preview.autoDetected ? (
            <p className="mb-2 text-sm text-ink-svag">
              Vi läser{" "}
              <span className="font-medium text-ink">
                {preview.columns.find(
                  (column) => column.index === preview.columnIndex,
                )?.label ?? `kolumn ${preview.columnIndex + 1}`}
              </span>
              {preview.sheets.length > 1
                ? ` i bladet ${
                    preview.sheets.find(
                      (sheet) => sheet.index === preview.sheetIndex,
                    )?.name ?? ""
                  }`
                : ""}
              {preview.hasHeaderRow
                ? " och hoppar över första raden som rubrik."
                : " och tolkar första raden som ett bolag."}{" "}
              Stämmer det inte, ändra ovan.
            </p>
          ) : null}

          {preview.droppedRows > 0 ? (
            <p className={`mb-2 ${NOTE_MUTED}`}>
              Filen har fler rader än granskningen visar. De {preview.droppedRows}{" "}
              sista raderna kommer inte med — dela upp filen om du behöver dem.
            </p>
          ) : null}

          {/* Volymkontrollen: ett eget nätverksanrop per bolag, så den körs
              bara när användaren uttryckligen ber om det — inte vid varje
              omritning av granskningen. */}
          {namesToImport.length > 0 ? (
            <div className="mb-4">
              {!volumeResult ? (
                <button
                  type="button"
                  onClick={checkVolumes}
                  disabled={volumePending}
                  className={`${BTN_SECONDARY} disabled:cursor-not-allowed disabled:opacity-50`}
                >
                  {volumePending
                    ? "Kontrollerar…"
                    : "Kontrollera bolagsstorlek"}
                </button>
              ) : volumeResult.highVolumeNames.length > 0 ? (
                <div
                  role="status"
                  className="rounded-lg bg-rost-hinna px-4 py-3 text-sm text-ink shadow-[inset_0_0_0_1px_var(--rost-hinna)]"
                >
                  <p>
                    <span className="font-medium tabular-nums">
                      {volumeResult.highVolumeNames.length}
                    </span>{" "}
                    av dina{" "}
                    <span className="tabular-nums">
                      {volumeResult.checkedCount}
                    </span>{" "}
                    kontrollerade bolag är stora — mycket av det blir brus.
                    Sätt Skärpt på dem i listan nedan, eller för alla på en
                    gång.
                    {volumeResult.skippedCount > 0
                      ? ` (${volumeResult.skippedCount} bolag i listan kontrollerades inte — sätt Skärpt på dem för hand vid behov.)`
                      : ""}
                  </p>
                  <div className="mt-2 flex flex-wrap gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        setSkarptNames(new Set(volumeResult.highVolumeNames))
                      }
                      className={BTN_QUIET}
                    >
                      Sätt Skärpt på alla stora
                    </button>
                    <button
                      type="button"
                      onClick={() => setSkarptNames(new Set())}
                      className={BTN_QUIET}
                    >
                      Rensa Skärpt-val
                    </button>
                  </div>
                </div>
              ) : (
                <p className={NOTE_MUTED}>
                  Inga stora bolag hittades bland{" "}
                  {volumeResult.checkedCount} kontrollerade.
                </p>
              )}
            </div>
          ) : null}

          {/* Under sm: staplade kort — fyra tabellkolumner på en telefonskärm
              klipper bolagsnamnen mitt itu. Från sm: den vanliga tabellen.
              Bortsorterade rader behåller läsbar text (ink-mild); det är
              statuskolumnen som bär skillnaden, inte en urblekt rad. */}
          <ul className="mb-6 mt-4 max-h-96 divide-y divide-linje-svag overflow-y-auto rounded-lg border border-linje-svag sm:hidden">
            {sortForReview(rows).map((row) => {
              const isForced = forced.has(row.lineNumber);
              const tasMed = row.status === "ok" || isForced;
              const fyllerNummer = backfillLines.has(row.lineNumber);

              return (
                <li
                  key={row.lineNumber}
                  className={`px-4 py-3 ${tasMed || fyllerNummer ? "bg-hav-hinna" : ""}`}
                >
                  <p
                    className={`text-sm font-medium ${
                      tasMed || fyllerNummer ? "text-ink" : "text-ink-mild"
                    }`}
                  >
                    <span className="mr-2 font-mono text-xs tabular-nums text-ink-mild">
                      {row.lineNumber}
                    </span>
                    {row.name || "—"}
                  </p>
                  {visarOrgNr ? (
                    <p className="mt-0.5 font-mono text-xs tabular-nums text-ink-svag">
                      {row.orgNumber ? visaOrgNr(row.orgNumber) : "—"}
                      {row.orgNumberNote ? (
                        <span className="block font-sans text-xs text-ink-svag">
                          {row.orgNumberNote}
                        </span>
                      ) : null}
                    </p>
                  ) : null}
                  <div className="mt-1 flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
                    <span className="text-sm">
                      <span
                        className={
                          isForced ? "text-gran" : STATUS_STYLES[row.status]
                        }
                      >
                        {isForced ? "Importeras" : STATUS_LABELS[row.status]}
                      </span>
                      {row.status !== "ok" ? (
                        <span className="block text-xs text-ink-svag">
                          {row.reason}
                        </span>
                      ) : null}
                    </span>
                    {isForcible(row) ? (
                      <label className="flex items-center gap-2 text-xs text-ink-mild">
                        Ta med ändå
                        <input
                          type="checkbox"
                          checked={isForced}
                          onChange={() => toggleForced(row.lineNumber)}
                          className="size-4 accent-hav"
                        />
                      </label>
                    ) : null}
                    {tasMed ? (
                      <label className="flex items-center gap-2 text-xs text-ink-mild">
                        Skärpt
                        <input
                          type="checkbox"
                          checked={skarptNames.has(row.name)}
                          onChange={() => toggleSkarpt(row.name)}
                          className="size-4 accent-hav"
                        />
                      </label>
                    ) : null}
                  </div>
                </li>
              );
            })}
          </ul>

          <div className="mb-6 mt-4 hidden max-h-96 overflow-y-auto rounded-lg border border-linje-svag sm:block">
            <table className="w-full text-left text-sm">
              <thead className={`sticky top-0 bg-ark ${KICKER}`}>
                <tr>
                  <th className="px-4 py-2 font-medium">Rad</th>
                  <th className="px-4 py-2 font-medium">Namn</th>
                  {visarOrgNr ? (
                    <th className="px-4 py-2 font-medium">Org.nr</th>
                  ) : null}
                  <th className="px-4 py-2 font-medium">Status</th>
                  <th className="px-4 py-2 font-medium">Ta med ändå</th>
                  <th className="px-4 py-2 font-medium">Skärpt</th>
                </tr>
              </thead>
              <tbody>
                {sortForReview(rows).map((row) => {
                  const isForced = forced.has(row.lineNumber);
                  // Rader som följer med importen får havets hinna. Resten
                  // behåller läsbar text (ink-mild, inte blek — blek klarar
                  // inte kontrastkraven) och pekas ut av statuskolumnen.
                  const tasMed = row.status === "ok" || isForced;
                  // En rad som bara fyller i ett nummer skapar inget nytt, men
                  // den *gör* något — och en rad som gör något ska inte se
                  // bortsorterad ut.
                  const fyllerNummer = backfillLines.has(row.lineNumber);

                  return (
                    <tr
                      key={row.lineNumber}
                      className={`border-t border-linje-svag ${
                        tasMed || fyllerNummer ? "bg-hav-hinna" : ""
                      }`}
                    >
                      <td className="px-4 py-2 align-top tabular-nums text-ink-mild">
                        {row.lineNumber}
                      </td>
                      <td
                        className={`px-4 py-2 align-top ${
                          tasMed || fyllerNummer ? "text-ink" : "text-ink-mild"
                        }`}
                      >
                        {row.name || "—"}
                      </td>
                      {visarOrgNr ? (
                        <td className="px-4 py-2 align-top">
                          <span className="font-mono text-xs tabular-nums text-ink-mild">
                            {row.orgNumber ? visaOrgNr(row.orgNumber) : "—"}
                          </span>
                          {row.orgNumberNote ? (
                            <span className="mt-0.5 block text-xs text-ink-svag">
                              {row.orgNumberNote}
                            </span>
                          ) : null}
                        </td>
                      ) : null}
                      <td className="px-4 py-2 align-top">
                        <span
                          className={
                            isForced ? "text-gran" : STATUS_STYLES[row.status]
                          }
                        >
                          {isForced ? "Importeras" : STATUS_LABELS[row.status]}
                        </span>
                        {row.status !== "ok" ? (
                          <span className="block text-xs text-ink-svag">
                            {row.reason}
                          </span>
                        ) : null}
                      </td>
                      <td className="px-4 py-2 align-top">
                        {isForcible(row) ? (
                          <input
                            type="checkbox"
                            checked={isForced}
                            onChange={() => toggleForced(row.lineNumber)}
                            aria-label={`Importera ${row.name} ändå`}
                            className="size-4 accent-hav"
                          />
                        ) : null}
                      </td>
                      <td className="px-4 py-2 align-top">
                        {tasMed ? (
                          <input
                            type="checkbox"
                            checked={skarptNames.has(row.name)}
                            onChange={() => toggleSkarpt(row.name)}
                            aria-label={`Sätt Skärpt för ${row.name}`}
                            className="size-4 accent-hav"
                          />
                        ) : null}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {commit.status === "error" && commit.error ? (
            <p role="alert" className={`mb-4 ${ALERT_ERROR}`}>
              {commit.error}
            </p>
          ) : null}

          <form action={commitAction}>
            <input
              type="hidden"
              name="rader"
              value={JSON.stringify(entriesToImport)}
            />
            <input
              type="hidden"
              name="skarptNames"
              value={JSON.stringify(Array.from(skarptNames))}
            />
            <button
              type="submit"
              disabled={commitPending || entriesToImport.length === 0}
              className={`${BTN_PRIMARY} disabled:cursor-not-allowed disabled:opacity-50`}
            >
              {commitPending
                ? "Importerar…"
                : namesToImport.length === 0 && backfillRows.length > 0
                  ? `Fyll i ${backfillRows.length} organisationsnummer`
                  : `Importera ${namesToImport.length} bolag`}
            </button>
            {/* Knappen säger vad den gör med de nya bolagen. Att den dessutom
                fyller i nummer på befintliga är inte självklart, och en import
                som tyst rör bolag användaren inte trodde ingick är precis vad
                granskningssteget finns för att förhindra. */}
            {namesToImport.length > 0 && backfillRows.length > 0 ? (
              <p className="mt-2 text-sm text-ink-mild">
                Dessutom fylls organisationsnumret i på {backfillRows.length}{" "}
                bolag som
                redan finns.
              </p>
            ) : null}
          </form>
        </section>
      ) : null}
    </div>
  );
}
