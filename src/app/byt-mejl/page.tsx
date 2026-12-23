import Link from "next/link";
import { AUTH_BUTTON, AuthCard } from "@/components/AuthCard";
import { TEXT_LINK } from "@/components/ui";
import { SubmitButton } from "@/components/SubmitButton";
import { confirmEmailChangeAction } from "@/lib/account/actions";

/**
 * Bekräftelsesidan för byte av mejladress.
 *
 * **Varför sidan bekräftar i stället för att bara göra det:** mejlklienter och
 * företagsbrandväggar förhämtar länkar för att skanna dem. En GET som bytte
 * adress direkt skulle därför flytta konton för folk som aldrig klickat — och
 * eftersom adressen är inloggningsuppgiften vore det att låsa ute dem. Knappen
 * är en POST, precis som på `/avregistrera` och av samma skäl.
 *
 * Sidan ligger **utanför** `/dashboard` med flit. Den layouten omdirigerar
 * utloggade till inloggningen, och bekräftelsen måste gå att slutföra i
 * telefonens mejlprogram utan att först begära en magisk länk. Behörigheten är
 * signaturen i länken — se `changeEmail.ts` för varför det räcker.
 */

export const dynamic = "force-dynamic";

interface BytMejlPageProps {
  searchParams: Promise<{
    u?: string;
    e?: string;
    x?: string;
    t?: string;
    klart?: string;
    fel?: string;
  }>;
}

const FELTEXTER: Record<string, string> = {
  lank:
    "Länken gäller inte. Antingen har den redan använts, eller så har adressen hunnit ändras sedan mejlet skickades.",
  utgangen:
    "Länken har gått ut. Den är giltig i en timme — begär ett nytt byte från kontosidan.",
  tagen: "Adressen används redan av ett annat konto.",
  fel: "Något gick fel. Försök igen från kontosidan.",
};

function TillKontot({ text = "Till kontosidan" }: { text?: string }) {
  return (
    <p className="mt-6 text-sm">
      <Link href="/dashboard/konto" className={TEXT_LINK}>
        {text}
      </Link>
    </p>
  );
}

export default async function BytMejlPage({ searchParams }: BytMejlPageProps) {
  const { u, e, x, t, klart, fel } = await searchParams;

  if (klart) {
    return (
      <AuthCard rubrik="Adressen är bytt">
        <p className="mt-3 text-sm leading-relaxed text-ink-mild">
          Kontot ligger nu på {e ?? "den nya adressen"}. Nästa gång du loggar in
          är det dit inloggningslänken går — den gamla adressen fungerar inte
          längre.
        </p>
        <p className="mt-3 text-sm leading-relaxed text-ink-mild">
          Dina bevakningar, nyheter och inställningar är oförändrade.
        </p>
        <TillKontot />
      </AuthCard>
    );
  }

  if (fel) {
    return (
      <AuthCard rubrik="Bytet gick inte igenom">
        <p className="mt-3 text-sm leading-relaxed text-ink-mild">
          {FELTEXTER[fel] ?? FELTEXTER.fel}
        </p>
        <p className="mt-3 text-sm leading-relaxed text-ink-mild">
          Kontot ligger kvar på din nuvarande adress. Ingenting har ändrats.
        </p>
        <TillKontot text="Försök igen från kontosidan" />
      </AuthCard>
    );
  }

  // Ofullständig länk hanteras som ett ogiltigt försök och inte som ett
  // tekniskt fel: den vanligaste orsaken är en URL som radbrutits i en
  // mejlklient, och då är rådet detsamma som vid en trasig signatur.
  if (!u || !e || !x || !t) {
    return (
      <AuthCard rubrik="Länken är ofullständig">
        <p className="mt-3 text-sm leading-relaxed text-ink-mild">
          Adressen saknar delar av länken. Det brukar bero på att den brutits i
          mejlprogrammet — prova att kopiera hela länken till adressfältet.
        </p>
        <TillKontot text="Försök igen från kontosidan" />
      </AuthCard>
    );
  }

  return (
    <AuthCard rubrik="Bekräfta din nya adress">
      <p className="mt-3 text-sm leading-relaxed text-ink-mild">
        Kontot flyttas till{" "}
        <span className="font-medium text-ink">{e}</span>. Efter det går
        inloggningslänken hit, och den gamla adressen fungerar inte längre.
      </p>

      <form action={confirmEmailChangeAction} className="mt-6">
        <input type="hidden" name="u" value={u} />
        <input type="hidden" name="e" value={e} />
        <input type="hidden" name="x" value={x} />
        <input type="hidden" name="t" value={t} />
        <SubmitButton pendingLabel="Byter..." className={AUTH_BUTTON}>
          Byt till den här adressen
        </SubmitButton>
      </form>

      <p className="mt-4 text-xs leading-relaxed text-ink-svag">
        Har du inte begärt bytet behöver du inte göra något. Stäng bara sidan —
        ingenting ändras förrän du klickar.
      </p>
    </AuthCard>
  );
}
