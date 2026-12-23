import Link from "next/link";
import { redirect } from "next/navigation";
import {
  AUTH_BUTTON,
  AuthCard,
  AuthError,
  AuthField,
  AuthFooterLink,
} from "@/components/AuthCard";
import { BTN_SECONDARY, TEXT_LINK } from "@/components/ui";
import { SubmitButton } from "@/components/SubmitButton";
import { auth } from "@/lib/auth";
import {
  loginWithPasswordAction,
  resendVerificationCodeAction,
} from "@/lib/auth/actions";
import { describeAuthFailure, type AuthFailure } from "@/lib/auth/passwordAuth";

/**
 * Inloggning med adress och lösenord.
 *
 * Med lösenord skickas inget mejl alls vid inloggning. Kvar är verifiering vid
 * registrering och återställning, som båda är sällsynta och bär en länk utan
 * vare sig adress eller vidarepekare.
 */

export const dynamic = "force-dynamic";

interface LoginPageProps {
  searchParams: Promise<{
    fel?: string;
    nekad?: string;
  }>;
}

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const session = await auth();

  if (session?.user) {
    redirect("/dashboard");
  }

  const { fel, nekad } = await searchParams;

  return (
    <AuthCard rubrik="Logga in">
      {/* Registreringsspärren nekade en ny användare. Texten säger med flit
          inte vilket läge som gäller — det är driftinformation, inte något
          besökaren kan agera på. Hav-hinna: informativt, varken fel (rost)
          eller bekräftelse (gran). */}
      {nekad ? (
        <p className="mt-6 rounded-lg bg-hav-hinna px-4 py-3 text-sm text-hav shadow-[inset_0_0_0_1px_var(--hav-hinna)]">
          Tjänsten tar just nu inte emot nya konton. Har du redan ett konto
          fungerar inloggningen som vanligt.
        </p>
      ) : null}

      {fel ? <AuthError>{describeAuthFailure(fel as AuthFailure)}</AuthError> : null}

      <form action={loginWithPasswordAction} className="mt-6 space-y-4">
        <AuthField
          namn="email"
          etikett="E-postadress"
          typ="email"
          autoComplete="email"
          placeholder="namn@foretag.se"
        />
        <AuthField
          namn="losenord"
          etikett="Lösenord"
          typ="password"
          autoComplete="current-password"
        />
        <SubmitButton pendingLabel="Loggar in..." className={AUTH_BUTTON}>
          Logga in
        </SubmitButton>
      </form>

      <div className="mt-4 flex flex-wrap justify-between gap-x-4 gap-y-2 text-sm">
        <AuthFooterLink href="/glomt-losenord">Glömt lösenordet?</AuthFooterLink>
        <AuthFooterLink href="/registrera">Skapa konto</AuthFooterLink>
      </div>

      {/* Visas bara när felet var just "inte bekräftad" — en knapp som alltid
          står framme inbjuder till att mejla adresser som inte bett om något. */}
      {fel === "overifierad" ? (
        <form
          action={resendVerificationCodeAction}
          className="mt-6 border-t border-linje-svag pt-6"
        >
          <p className="text-sm text-ink-mild">
            Skicka en ny verifieringskod:
          </p>
          {/* Eget id: inloggningsformuläret ovanför har redan id "email",
              och två fält med samma id gör etiketterna opålitliga. Målet är
              `/verifiera`, som tar emot koden — se `resendVerificationCodeAction`. */}
          <div className="mt-3">
            <AuthField
              namn="email"
              id="resend-email"
              etikett="E-postadress"
              typ="email"
              autoComplete="email"
              placeholder="namn@foretag.se"
            />
          </div>
          <SubmitButton
            pendingLabel="Skickar..."
            className={`mt-3 ${BTN_SECONDARY} w-full`}
          >
            Skicka ny kod
          </SubmitButton>
        </form>
      ) : null}

      <p className="mt-8 text-xs leading-relaxed text-ink-svag">
        Genom att logga in godtar du att vi behandlar din mejladress och dina
        bevakningar enligt vår{" "}
        <Link href="/integritetspolicy" className={TEXT_LINK}>
          integritetspolicy
        </Link>
        .
      </p>
    </AuthCard>
  );
}
