"use server";

import { redirect } from "next/navigation";
import { destroyUserSession } from "@/lib/auth/session";
import {
  completeEmailVerification,
  completePasswordReset,
  loginWithPassword,
  registerWithPassword,
  requestPasswordReset,
  resendVerification,
  verifyEmailVerificationCode,
  type AuthFailure,
} from "@/lib/auth/passwordAuth";

export async function signOutAction(): Promise<void> {
  await destroyUserSession();
  redirect("/");
}

/**
 * Utfallet läggs i URL:en och inte i ett tillstånd. Sidorna är serverrenderade
 * och en omdirigering gör att en omladdning inte skickar om formuläret —
 * särskilt viktigt här, där ett omskickat formulär betyder ett extra mejl.
 */
function failure(path: string, reason: AuthFailure): never {
  redirect(`${path}?fel=${reason}`);
}

/** Adressen med i frågesträngen så koden hamnar rätt vid nästa steg. */
function withAdress(base: string, rawEmail: FormDataEntryValue | null): string {
  const adress = typeof rawEmail === "string" ? rawEmail.trim() : "";

  return adress ? `${base}&adress=${encodeURIComponent(adress)}` : base;
}

export async function registerAction(formData: FormData): Promise<void> {
  const rawEmail = formData.get("email");
  const result = await registerWithPassword(
    rawEmail,
    formData.get("losenord"),
    formData.get("losenord2"),
  );

  if (!result.ok) {
    failure("/registrera", result.reason);
  }

  // Kvittot säger inte om adressen var ny eller redan fanns — se
  // `registerWithPassword` för varför. Adressen skickas däremot med, så att
  // kodsidan kan visa VART mejlet gick: en felskriven adress upptäcks då på
  // en gång i stället för efter tio minuters väntan på ett mejl som aldrig
  // kommer.
  redirect(withAdress("/verifiera?skickat=1", rawEmail));
}

export async function loginWithPasswordAction(
  formData: FormData,
): Promise<void> {
  const result = await loginWithPassword(
    formData.get("email"),
    formData.get("losenord"),
  );

  if (!result.ok) {
    failure("/login", result.reason);
  }

  redirect("/dashboard");
}

export async function completeEmailVerificationAction(
  formData: FormData,
): Promise<void> {
  const result = await completeEmailVerification(formData.get("t"));

  if (!result.ok) {
    failure("/verifiera", result.reason);
  }

  // Inloggad direkt — den som nått länken har bevisat kontroll över adressen.
  redirect("/dashboard?valkommen=1");
}

/**
 * "Skicka igen". Delas av `/verifiera` och inloggningssidans "overifierad"-
 * gren — båda ska landa på kodsidan efteråt, så koden går att skriva in.
 */
export async function resendVerificationCodeAction(
  formData: FormData,
): Promise<void> {
  const rawEmail = formData.get("email");
  const result = await resendVerification(rawEmail);

  if (!result.ok) {
    redirect(withAdress(`/verifiera?kodfel=${result.reason}`, rawEmail));
  }

  redirect(withAdress("/verifiera?skickat=1", rawEmail));
}

export async function verifyEmailVerificationCodeAction(
  formData: FormData,
): Promise<void> {
  const rawEmail = formData.get("email");
  const result = await verifyEmailVerificationCode(
    rawEmail,
    formData.get("kod"),
  );

  if (!result.ok) {
    redirect(withAdress(`/verifiera?kodfel=${result.reason}`, rawEmail));
  }

  // Inloggad direkt — samma resonemang som länkflödet: rätt kod bevisar
  // kontroll över adressen, precis vad inloggning ska visa.
  redirect("/dashboard?valkommen=1");
}

export async function requestPasswordResetAction(
  formData: FormData,
): Promise<void> {
  const result = await requestPasswordReset(formData.get("email"));

  if (!result.ok) {
    failure("/glomt-losenord", result.reason);
  }

  redirect("/glomt-losenord?skickat=1");
}

export async function completePasswordResetAction(
  formData: FormData,
): Promise<void> {
  const secret = formData.get("t");
  const result = await completePasswordReset(
    secret,
    formData.get("losenord"),
    formData.get("losenord2"),
  );

  if (!result.ok) {
    // Hemligheten följer med tillbaka så att ett felstavat lösenord inte
    // tvingar fram ett nytt mejl. Den är förbrukad först när den lösts in.
    const suffix =
      typeof secret === "string" && result.reason !== "forbrukad"
        ? `&t=${encodeURIComponent(secret)}`
        : "";
    redirect(`/nytt-losenord?fel=${result.reason}${suffix}`);
  }

  redirect("/dashboard?losenord=bytt");
}
