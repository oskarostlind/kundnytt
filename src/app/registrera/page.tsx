import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import {
  AUTH_BUTTON,
  AuthCard,
  AuthError,
  AuthField,
  AuthFooterLink,
} from "@/components/AuthCard";
import { TEXT_LINK } from "@/components/ui";
import { SubmitButton } from "@/components/SubmitButton";
import { auth } from "@/lib/auth";
import { registerAction } from "@/lib/auth/actions";
import { describeAuthFailure, type AuthFailure } from "@/lib/auth/passwordAuth";
import { MIN_PASSWORD_LENGTH } from "@/lib/auth/password";
import { TRIAL_DAGAR } from "@/lib/billing/plans";

/**
 * Registrering med adress och lösenord.
 *
 * Kvittot säger samma sak oavsett om adressen var ny eller redan hade ett
 * konto — se `registerWithPassword` för varför. Vid framgång går resan vidare
 * till `/verifiera`, som visar vart koden mailades och tar emot den — se den
 * sidan för varför kvittot inte längre bor här.
 */

export const dynamic = "force-dynamic";

/**
 * Sidan är indexerbar — till skillnad från `/login`, som robots.txt blockerar.
 * Skillnaden är avsiktlig: inloggningen har inget att erbjuda den som kommer
 * från en sökning, medan registreringen är målet för varje annons och varje
 * delad länk. Den ska kunna vara landningssida.
 */
export const metadata: Metadata = {
  title: "Skapa konto",
  description: `Prova Kundnytt gratis i ${TRIAL_DAGAR} dagar. Inget kort behövs — lägg in dina kundbolag och få första morgonmejlet imorgon.`,
  alternates: { canonical: "/registrera" },
};

interface RegistreraPageProps {
  searchParams: Promise<{ fel?: string }>;
}

export default async function RegistreraPage({
  searchParams,
}: RegistreraPageProps) {
  const session = await auth();

  if (session?.user) {
    redirect("/dashboard");
  }

  const { fel } = await searchParams;

  return (
    <AuthCard
      rubrik="Skapa konto"
      ingress={`Lägg in bolagen du jobbar mot och få ett mejl varje morgon när något händer hos dem. Din gratis provperiod på ${TRIAL_DAGAR} dagar startar direkt — inget kort behövs.`}
    >
      {fel ? (
        <AuthError>{describeAuthFailure(fel as AuthFailure)}</AuthError>
      ) : null}

      <form action={registerAction} className="mt-6 space-y-4">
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
          autoComplete="new-password"
          hjalptext={`Minst ${MIN_PASSWORD_LENGTH} tecken. En lösenfras är både säkrare och lättare att minnas.`}
        />
        <AuthField
          namn="losenord2"
          etikett="Upprepa lösenordet"
          typ="password"
          autoComplete="new-password"
        />
        <SubmitButton pendingLabel="Skapar konto..." className={AUTH_BUTTON}>
          Skapa konto
        </SubmitButton>
      </form>

      <p className="mt-6 text-sm text-ink-mild">
        Har du redan ett konto?{" "}
        <AuthFooterLink href="/login">Logga in</AuthFooterLink>
      </p>

      <p className="mt-6 text-xs leading-relaxed text-ink-svag">
        Genom att skapa ett konto godkänner du våra{" "}
        <Link href="/villkor" className={TEXT_LINK}>
          allmänna villkor
        </Link>{" "}
        och att vi behandlar din mejladress och dina bevakningar enligt vår{" "}
        <Link href="/integritetspolicy" className={TEXT_LINK}>
          integritetspolicy
        </Link>
        .
      </p>
    </AuthCard>
  );
}
