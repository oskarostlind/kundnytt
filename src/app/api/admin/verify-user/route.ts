import { NextResponse } from "next/server";
import { verifyCronSecret } from "@/lib/auth/verifyCronSecret";
import { createAuthToken, EMAIL_VERIFICATION_TTL_MS } from "@/lib/auth/authTokens";
import { sendVerificationEmail } from "@/lib/auth/authEmails";
import { prisma } from "@/lib/prisma";

/**
 * Finns därför att första verkliga kunderna sitter bakom företagsfilter
 * (greylisting, karantän) som håller kvar mejl från nya domäner i minuter
 * eller för alltid. Kunden har gjort allt rätt och står utanför dörren —
 * det här är dörrvaktens huvudnyckel, skyddad av samma CRON_SECRET som
 * övriga admin-rutter.
 *
 *   GET /api/admin/verify-user?secret=…&email=kund@foretag.se               → status
 *   GET /api/admin/verify-user?secret=…&email=kund@foretag.se&verify=1      → verifiera
 *   GET /api/admin/verify-user?secret=…&email=kund@foretag.se&resendCode=1  → skicka ny kod
 *
 * Verifieringen sätter bara `emailVerified` — kunden loggar sedan in med
 * lösenordet den själv valde. Ingen session skapas här, så verktyget kan inte
 * användas för att ta över ett konto: utan lösenordet är ett verifierat konto
 * fortfarande stängt.
 *
 * **`resendCode` returnerar aldrig koden själv** — bara att den skickades.
 * Skälet är samma som gör `/api/debug/verification-code` avstängd i
 * produktion: den routen finns för att läsa koden i klartext under test, och
 * ska aldrig gå att nå skarpt. Den här gör motsatsen med flit — den kan bara
 * *utlösa* ett utskick, aldrig avslöja innehållet — och kan därför vara
 * påslagen i produktion utan att öppna samma hål.
 */
export async function GET(request: Request): Promise<NextResponse> {
  const unauthorized = verifyCronSecret(request);

  if (unauthorized) {
    return unauthorized;
  }

  const url = new URL(request.url);
  const email = url.searchParams.get("email")?.trim().toLowerCase();

  if (!email) {
    return NextResponse.json({ error: "email saknas" }, { status: 400 });
  }

  const user = await prisma.user.findUnique({
    where: { email },
    select: {
      id: true,
      email: true,
      emailVerified: true,
      trialEndsAt: true,
      plan: true,
      subscriptionStatus: true,
      teamId: true,
      _count: { select: { companies: true, sessions: true } },
    },
  });

  if (!user) {
    return NextResponse.json(
      { found: false, email, error: "Ingen användare med den adressen." },
      { status: 404 },
    );
  }

  const shouldVerify =
    url.searchParams.get("verify") === "1" && user.emailVerified === null;

  if (shouldVerify) {
    await prisma.user.update({
      where: { id: user.id },
      data: { emailVerified: new Date() },
    });
  }

  let codeSent = false;

  if (url.searchParams.get("resendCode") === "1") {
    const { code } = await createAuthToken({
      userId: user.id,
      purpose: "EMAIL_VERIFICATION",
      ttlMs: EMAIL_VERIFICATION_TTL_MS,
    });

    await sendVerificationEmail(user.email, code!);
    codeSent = true;
  }

  return NextResponse.json({
    found: true,
    email: user.email,
    verified: shouldVerify ? true : user.emailVerified !== null,
    verifiedNow: shouldVerify,
    codeSent,
    trialEndsAt: user.trialEndsAt,
    plan: user.plan,
    subscriptionStatus: user.subscriptionStatus,
    inTeam: user.teamId !== null,
    companies: user._count.companies,
    sessions: user._count.sessions,
  });
}
