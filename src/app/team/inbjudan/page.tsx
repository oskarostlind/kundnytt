import Link from "next/link";
import { AuthCard, AuthError, AuthNotice } from "@/components/AuthCard";
import { SubmitButton } from "@/components/SubmitButton";
import { AUTH_BUTTON, AuthFooterLink } from "@/components/AuthCard";
import { auth } from "@/lib/auth";
import { acceptInviteFormAction } from "@/lib/team/actions";
import { lookupInvite } from "@/lib/team/queries";

export const dynamic = "force-dynamic";

/**
 * Utloggad besökare uppmanas logga in och öppna länken igen: login-flödet
 * har ingen retur-parameter, och att bygga en för det här vore att öppna en
 * omdirigeringsyta för en sida som besöks en gång per anställning.
 */

interface InvitePageProps {
  searchParams: Promise<{ t?: string; fel?: string }>;
}

const FELMEDDELANDEN: Record<string, string> = {
  ogiltig: "Länken stämmer inte. Be om en ny inbjudan.",
  utgangen: "Inbjudan har gått ut. Be teamets ägare skicka en ny.",
  "fel-adress":
    "Inbjudan gäller en annan mejladress än den du är inloggad med. Logga in med adressen som bjöds in.",
  "redan-i-team":
    "Du tillhör redan ett team. Lämna det först — på kontosidan — om du vill byta.",
};

export default async function InvitePage({ searchParams }: InvitePageProps) {
  const { t, fel } = await searchParams;
  const session = await auth();

  const invite = t ? await lookupInvite(t) : null;

  if (!t || !invite) {
    return (
      <AuthCard
        rubrik="Inbjudan hittades inte"
        ingress="Länken stämmer inte, eller så har inbjudan redan använts."
      >
        <p className="mt-4 text-sm leading-relaxed text-ink-mild">
          Be teamets ägare skicka en ny inbjudan. Har du redan gått med hittar
          du teamet på din teamsida.
        </p>
        <p className="mt-8 text-sm">
          <AuthFooterLink href="/login">Till inloggningen</AuthFooterLink>
        </p>
      </AuthCard>
    );
  }

  if (invite.expired) {
    return (
      <AuthCard
        rubrik="Inbjudan har gått ut"
        ingress={`Inbjudan till ${invite.teamName} gällde i sju dagar.`}
      >
        <p className="mt-4 text-sm leading-relaxed text-ink-mild">
          Be teamets ägare skicka en ny — det tar en halv minut.
        </p>
      </AuthCard>
    );
  }

  if (!session?.user) {
    return (
      <AuthCard
        rubrik={`Inbjudan till ${invite.teamName}`}
        ingress={`Inbjudan gäller ${invite.email}. Logga in — eller skapa ett konto med den adressen — och öppna länken i mejlet igen.`}
      >
        <AuthNotice>
          Länken fortsätter gälla tills den använts eller gått ut, så det är
          bara att komma tillbaka hit.
        </AuthNotice>
        <div className="mt-6 flex flex-col gap-3">
          <Link href="/login" className={AUTH_BUTTON}>
            Logga in
          </Link>
          <p className="text-sm text-ink-mild">
            Inget konto?{" "}
            <AuthFooterLink href="/registrera">Skapa ett</AuthFooterLink> med
            adressen {invite.email}.
          </p>
        </div>
      </AuthCard>
    );
  }

  return (
    <AuthCard
      rubrik={`Inbjudan till ${invite.teamName}`}
      ingress="Som medlem bevakar du dina kundbolag med teamets gemensamma prenumeration — din egen bolagslista, teamets betalning."
    >
      {fel ? (
        <AuthError>{FELMEDDELANDEN[fel] ?? "Något gick fel."}</AuthError>
      ) : null}

      <form action={acceptInviteFormAction} className="mt-6">
        <input type="hidden" name="t" value={t} />
        <SubmitButton pendingLabel="Går med..." className={AUTH_BUTTON}>
          Gå med i {invite.teamName}
        </SubmitButton>
      </form>

      <p className="mt-6 text-xs leading-relaxed text-ink-svag">
        Inbjudan gäller {invite.email}. Vill du inte gå med behöver du inte
        göra något — inbjudan går ut av sig själv.
      </p>
    </AuthCard>
  );
}
