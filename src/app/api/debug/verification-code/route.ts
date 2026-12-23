import { NextResponse } from "next/server";
import { verifyCronSecret } from "@/lib/auth/verifyCronSecret";
import { normalizeEmail } from "@/lib/account/emailAddress";
import {
  createAuthToken,
  EMAIL_VERIFICATION_TTL_MS,
} from "@/lib/auth/authTokens";
import { sendVerificationEmail } from "@/lib/auth/authEmails";
import { prisma } from "@/lib/prisma";

export const dynamic = "force-dynamic";

/**
 * Testverktyg: utfärdar en riktig verifieringskod och returnerar den i
 * klartext, i stället för att bara mejla den.
 *
 * **Existerar aldrig i produktion.** Koden är annars bara lagrad som hash —
 * se `authTokenSecret.ts` — och den här är den enda plats i tjänsten där
 * klartexten syns efter att den skapats, vilket är precis det ett riktigt
 * konto inte får utsättas för. Spärren är dubbel och kontrolleras i den här
 * ordningen: `VERCEL_ENV` avgör om routen ens svarar (produktionen ser en
 * vanlig 404, som att routen inte fanns), `CRON_SECRET` avgör vem som får
 * fråga när den gör det.
 *
 * Byggd för att verifiera hela kodflödet mot en riktig Vercel-preview — som
 * delar databas med produktionen — utan att behöva läsa en
 * inkorg. Mejlet går också ut som vanligt, så samma anrop dubbelkollar
 * utskicksvägen.
 *
 *   GET /api/debug/verification-code?secret=…&email=…
 */
export async function GET(request: Request): Promise<NextResponse> {
  if (process.env.VERCEL_ENV === "production") {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  const unauthorized = verifyCronSecret(request);

  if (unauthorized) {
    return unauthorized;
  }

  const url = new URL(request.url);
  const email = normalizeEmail(url.searchParams.get("email"));

  if (!email) {
    return NextResponse.json(
      { error: "email saknas eller ser inte ut som en adress" },
      { status: 400 },
    );
  }

  const user = await prisma.user.findUnique({
    where: { email },
    select: { id: true, emailVerified: true },
  });

  if (!user) {
    return NextResponse.json({ found: false, email }, { status: 404 });
  }

  const { code } = await createAuthToken({
    userId: user.id,
    purpose: "EMAIL_VERIFICATION",
    ttlMs: EMAIL_VERIFICATION_TTL_MS,
  });

  if (!code) {
    return NextResponse.json(
      { error: "Ingen kod genererades" },
      { status: 500 },
    );
  }

  try {
    await sendVerificationEmail(email, code);
  } catch (error) {
    console.error("Debug-utskick av verifieringskod misslyckades:", error);
  }

  return NextResponse.json({
    email,
    code,
    alreadyVerified: user.emailVerified !== null,
    expiresInMs: EMAIL_VERIFICATION_TTL_MS,
  });
}
