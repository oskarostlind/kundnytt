"use client";

import { useState } from "react";
import { SubmitButton } from "@/components/SubmitButton";
import { reportNewsItem } from "@/lib/news/reportActions";
import {
  NOTE_MAX_LENGTH,
  REPORT_REASONS,
  REPORT_REASON_COPY,
  offersMute,
  sourceDomainOf,
  type ReportReasonValue,
} from "@/lib/news/reportPolicy";
import { BTN_QUIET, BTN_SECONDARY, INPUT } from "@/components/ui";

interface ReportButtonProps {
  newsItemId: string;
  url: string;
  label?: string;
}

/**
 * "Rapportera" — den tredje knappen på ett nyhetskort.
 *
 * **Varför den inte bara är ett formulär.** Anledningen är hela poängen med
 * funktionen, eftersom den avgör vilken filterregel rapporten kan bli, och ett
 * val mellan sex alternativ kräver en yta. Men ytan får inte finnas förrän
 * någon bett om den: inkorgen har ett kort per artikel och 121 artiklar är inte
 * ovanligt, så en utfälld panel per kort hade gjort sidan oläslig. Panelen är
 * därför stängd tills knappen trycks, och stänger sig själv igen när rapporten
 * skickats.
 *
 * **Varför kryssrutan för källan sitter här och inte i inställningarna.**
 * Ögonblicket då någon just konstaterat att Norran ger dem fel bolag är det
 * enda ögonblick då "dölj allt från norran.se" är ett begripligt erbjudande.
 * En lista i inställningarna, tom och utan sammanhang, hade aldrig använts —
 * och en automatisk tystning hade fått nyheter att sluta komma utan att någon
 * kunde säga varför.
 */
export function ReportButton({
  newsItemId,
  url,
  label = "Rapportera",
}: ReportButtonProps) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<ReportReasonValue>("WRONG_COMPANY");
  const [skickat, setSkickat] = useState(false);

  const domain = sourceDomainOf(url);
  const kanTysta = offersMute(reason, domain);

  if (skickat) {
    // Kvittot ersätter knappen. På bolagssidan ligger kortet kvar efter
    // rapporten, och utan besked ser en skickad rapport ut som ingenting.
    return (
      <span role="status" className="text-sm font-medium text-gran">
        Tack — rapporterad
      </span>
    );
  }

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={`${BTN_QUIET} text-ink-svag`}
      >
        {label}
      </button>
    );
  }

  return (
    <form
      action={async (formData) => {
        await reportNewsItem(newsItemId, formData);
        setOpen(false);
        setSkickat(true);
      }}
      // Panelen tar hela kortets bredd när den är öppen; annars trängs de sex
      // alternativen ihop bredvid Godkänn på en telefon.
      className="w-full rounded-lg bg-falt p-4 shadow-[inset_0_0_0_1px_var(--linje-svag)]"
    >
      <fieldset>
        <legend className="text-sm font-semibold text-ink">
          Vad är fel med den här träffen?
        </legend>

        <div className="mt-3 flex flex-col gap-2">
          {REPORT_REASONS.map((option) => (
            <label
              key={option}
              className="flex cursor-pointer items-start gap-2.5 text-sm"
            >
              <input
                type="radio"
                name="anledning"
                value={option}
                checked={reason === option}
                onChange={() => setReason(option)}
                className="mt-1 accent-hav"
              />
              <span>
                <span className="font-medium text-ink">
                  {REPORT_REASON_COPY[option].label}
                </span>{" "}
                <span className="text-ink-mild">
                  {REPORT_REASON_COPY[option].hint}
                </span>
              </span>
            </label>
          ))}
        </div>
      </fieldset>

      <label className="mt-4 block">
        <span className="text-sm text-ink-mild">
          Vill du beskriva? (frivilligt)
        </span>
        <textarea
          name="kommentar"
          rows={2}
          maxLength={NOTE_MAX_LENGTH}
          placeholder="T.ex. handlar om Nordfjord i Skåne, inte vårt Nordfjord."
          className={`${INPUT} mt-1.5 h-auto resize-y py-2.5`}
        />
      </label>

      {/* Erbjudandet finns bara när det går att uppfylla. Samma villkor
          kontrolleras om på servern: en POST kan bära vilka fält som helst,
          och en tystning användaren aldrig erbjöds kan hen inte ha menat. */}
      {kanTysta ? (
        <label className="mt-3 flex cursor-pointer items-start gap-2.5 text-sm">
          <input
            type="checkbox"
            name="tystaKallan"
            value="ja"
            className="mt-0.5 accent-hav"
          />
          <span className="text-ink">
            Dölj allt från <span className="font-medium">{domain}</span> för mig
            <span className="mt-0.5 block text-xs text-ink-svag">
              Gäller bara ditt konto. Du kan ångra det på kontosidan.
            </span>
          </span>
        </label>
      ) : null}

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <SubmitButton className={BTN_SECONDARY} pendingLabel="Skickar…">
          Skicka rapport
        </SubmitButton>
        <button
          type="button"
          onClick={() => setOpen(false)}
          className={BTN_QUIET}
        >
          Avbryt
        </button>
      </div>

      <p className="mt-3 text-xs text-ink-svag">
        Rapporten döljer artikeln för dig och hjälper oss rätta filtret. Inget
        skickas till kunden.
      </p>
    </form>
  );
}
