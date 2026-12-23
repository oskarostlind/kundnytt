import {
  AUTH_BUTTON,
  AuthCard,
  AuthError,
  AuthFooterLink,
  AuthField,
  AuthNotice,
} from "@/components/AuthCard";
import { SubmitButton } from "@/components/SubmitButton";
import { ResendCooldownButton } from "@/components/ResendCooldownButton";
import {
  completeEmailVerificationAction,
  resendVerificationCodeAction,
  verifyEmailVerificationCodeAction,
} from "@/lib/auth/actions";
import {
  describeAuthFailure,
  describeVerificationCodeFailure,
  type AuthFailure,
} from "@/lib/auth/passwordAuth";

/**
 * Bekräftelsesidan.
 *
 * **Länkgrenens knapp är fortfarande en POST**, av samma skäl som förut:
 * mejlklienter och säkerhetsskannrar förhämtar länkar, och en GET som löste
 * in token direkt hade förbrukat den innan användaren hunnit klicka.
 */

export const dynamic = "force-dynamic";

interface VerifieraPageProps {
  searchParams: Promise<{
    t?: string;
    fel?: string;
    kodfel?: string;
    adress?: string;
    skickat?: string;
  }>;
}

export default async function VerifieraPage({
  searchParams,
}: VerifieraPageProps) {
  const { t, fel, kodfel, adress, skickat } = await searchParams;

  // Länkgrenen: komplement, inte förvalet. Se modulkommentaren.
  if (t || fel) {
    if (fel) {
      return (
        <AuthCard rubrik="Länken fungerade inte">
          <AuthError>{describeAuthFailure(fel as AuthFailure)}</AuthError>
          <p className="mt-6 text-sm leading-relaxed text-ink-mild">
            Du kan bekräfta med koden vi mailade i stället.
          </p>
          <p className="mt-6 text-sm">
            <AuthFooterLink href="/verifiera">
              Till kodinmatningen
            </AuthFooterLink>
          </p>
        </AuthCard>
      );
    }

    return (
      <AuthCard
        rubrik="Bekräfta din adress"
        ingress="Ett klick till, så är kontot aktivt och du är inloggad."
      >
        <form action={completeEmailVerificationAction} className="mt-6">
          <input type="hidden" name="t" value={t} />
          <SubmitButton pendingLabel="Bekräftar..." className={AUTH_BUTTON}>
            Bekräfta och logga in
          </SubmitButton>
        </form>
        <p className="mt-4 text-xs leading-relaxed text-ink-svag">
          Har du inte skapat något konto behöver du inte göra något. Stäng
          bara sidan — ingenting aktiveras förrän du klickar.
        </p>
      </AuthCard>
    );
  }

  const adressVarde = adress?.trim() ?? "";

  return (
    <AuthCard
      rubrik="Bekräfta din adress"
      ingress={
        adressVarde ? (
          <>
            Vi har mailat en kod till{" "}
            <strong className="font-semibold text-ink">{adressVarde}</strong>.
          </>
        ) : (
          "Fyll i koden vi mailade dig för att bekräfta adressen."
        )
      }
    >
      {skickat ? (
        <AuthNotice>
          En kod är på väg. Den gäller i 15 minuter och kan bara användas en
          gång.
        </AuthNotice>
      ) : null}

      {kodfel ? (
        <AuthError>
          {describeVerificationCodeFailure(kodfel as AuthFailure)}
        </AuthError>
      ) : null}

      <form action={verifyEmailVerificationCodeAction} className="mt-6 space-y-4">
        <AuthField
          namn="email"
          etikett="E-postadress"
          typ="email"
          autoComplete="email"
          placeholder="namn@foretag.se"
          defaultValue={adressVarde}
        />
        <AuthField
          namn="kod"
          etikett="Verifieringskod"
          typ="text"
          autoComplete="one-time-code"
          inputMode="numeric"
          pattern="[0-9]*"
          maxLength={6}
          placeholder="123456"
          hjalptext="De sex siffrorna från mejlet."
        />
        <SubmitButton pendingLabel="Bekräftar..." className={AUTH_BUTTON}>
          Bekräfta
        </SubmitButton>
      </form>

      <form
        action={resendVerificationCodeAction}
        className="mt-4 border-t border-linje-svag pt-4"
      >
        <input type="hidden" name="email" value={adressVarde} />
        <ResendCooldownButton justSent={Boolean(skickat)} />
      </form>

      <p className="mt-6 text-sm">
        <AuthFooterLink href="/login">Till inloggningen</AuthFooterLink>
      </p>

      <p className="mt-4 text-xs leading-relaxed text-ink-svag">
        Har du inte skapat något konto behöver du inte göra något. Ingenting
        aktiveras förrän du bekräftar med rätt kod.
      </p>
    </AuthCard>
  );
}
