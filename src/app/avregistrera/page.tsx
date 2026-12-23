import Link from "next/link";
import { AUTH_BUTTON, AuthCard } from "@/components/AuthCard";
import { BTN_PRIMARY, TEXT_LINK } from "@/components/ui";
import { SubmitButton } from "@/components/SubmitButton";
import { verifyUnsubscribeToken } from "@/lib/email/unsubscribeToken";
import { confirmUnsubscribeAction } from "./actions";

/**
 * Avregistrering från morgonmejlet, utan inloggning.
 *
 * **Varför sidan bekräftar i stället för att bara göra det:** mejlklienter och
 * företagsbrandväggar förhämtar länkar i mejl för att skanna dem. En GET som
 * avregistrerar direkt skulle därför stänga av mejlet för folk som aldrig
 * klickat, och de skulle upptäcka det först när morgonmejlet uteblev — alltså
 * precis det tysta fel tjänsten redan lider av. Knappen är en POST.
 *
 * Enklicksknappen i Gmail går en annan väg, `/api/avregistrera`. Den är också
 * en POST och förhämtas därför inte heller.
 */

export const dynamic = "force-dynamic";

interface AvregistreraPageProps {
  searchParams: Promise<{
    u?: string;
    t?: string;
    klart?: string;
    fel?: string;
  }>;
}

export default async function AvregistreraPage({
  searchParams,
}: AvregistreraPageProps) {
  const { u, t, klart, fel } = await searchParams;

  if (klart) {
    return (
      <AuthCard rubrik="Morgonmejlet är avslutat">
        <p className="mt-3 text-sm leading-relaxed text-ink-mild">
          Du får inga fler morgonmejl. Dina bolag ligger kvar och nyheterna
          samlas fortfarande — de syns i Kundnytt när du loggar in.
        </p>
        <p className="mt-6 text-sm leading-relaxed text-ink-mild">
          Ångrar du dig kan du slå på mejlet igen under{" "}
          <Link href="/dashboard/konto" className={TEXT_LINK}>
            Konto och data
          </Link>
          .
        </p>
      </AuthCard>
    );
  }

  if (fel || !u || !verifyUnsubscribeToken(u, t)) {
    return (
      <AuthCard rubrik="Länken fungerar inte">
        <p className="mt-3 text-sm leading-relaxed text-ink-mild">
          Den kan vara avkortad av mejlklienten, eller höra till ett konto som
          inte längre finns. Logga in och stäng av morgonmejlet under Konto och
          data i stället.
        </p>
        <Link href="/login" className={`mt-6 ${BTN_PRIMARY} px-6`}>
          Logga in
        </Link>
      </AuthCard>
    );
  }

  return (
    <AuthCard rubrik="Avsluta morgonmejlet?">
      <p className="mt-3 text-sm leading-relaxed text-ink-mild">
        Du slutar få det dagliga mejlet. Kontot och dina bolag rörs inte —
        nyheterna samlas som vanligt och syns i Kundnytt.
      </p>

      <form action={confirmUnsubscribeAction} className="mt-6">
        <input type="hidden" name="u" value={u} />
        <input type="hidden" name="t" value={t ?? ""} />
        <SubmitButton pendingLabel="Avslutar..." className={AUTH_BUTTON}>
          Ja, avsluta morgonmejlet
        </SubmitButton>
      </form>

      <p className="mt-4 text-center text-xs leading-relaxed text-ink-svag">
        Vill du radera hela kontot i stället gör du det under Konto och data.
      </p>
    </AuthCard>
  );
}
