import Link from "next/link";
import { redirect } from "next/navigation";
import { AccountMenu } from "@/app/dashboard/_components/AccountMenu";
import { NavTabs } from "@/app/dashboard/_components/NavTabs";
import { AdminPreviewBar } from "@/app/dashboard/_components/AdminPreviewBar";
import {
  isAdminEmail,
  previewTrialEndsAt,
  PREVIEW_TEAM_NAME,
  resolveAdminPreview,
} from "@/lib/admin/preview";
import { isCompActive } from "@/lib/admin/compPremium";
import { auth, getRequiredUserId } from "@/lib/auth";
import { isActiveSubscription, isTrialActive, PLANS } from "@/lib/billing/plans";
import { prisma } from "@/lib/prisma";
import { TEXT_LINK } from "@/components/ui";

interface DashboardLayoutProps {
  children: React.ReactNode;
}

/**
 * Provperiodens banderoll räknar hela dagar kvar, avrundat uppåt: "1 dag
 * kvar" på förmiddagen sista dagen, aldrig "0 dagar kvar" på ett konto som
 * fortfarande fungerar.
 */
function heladagarKvar(till: Date): number {
  return Math.max(
    1,
    Math.ceil((till.getTime() - Date.now()) / (24 * 60 * 60 * 1000)),
  );
}

export default async function DashboardLayout({
  children,
}: DashboardLayoutProps) {
  const session = await auth();

  if (!session?.user) {
    redirect("/login");
  }

  const userLabel = session.user.email ?? session.user.name ?? "Inloggad";

  // Banderollen om provperioden. En extra fråga per sidvisning i dashboarden,
  // men den är indexerad på primärnyckeln och svaret styr det viktigaste
  // beskedet en ny användare behöver: att hen är på gratisperioden och när
  // den tar slut.
  const userId = await getRequiredUserId();
  const konto = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      email: true,
      subscriptionStatus: true,
      trialEndsAt: true,
      compPlan: true,
      compUntil: true,
      teamId: true,
      team: { select: { ownerId: true, subscriptionStatus: true, name: true } },
      _count: { select: { companies: true } },
    },
  });

  // "Granska som": admin ser bannrarna som den valda planen skulle se dem.
  // Överstyrningen sker här, i det lästa tillståndet, så att villkoren
  // nedan förblir EN uppsättning regler i stället för två parallella.
  const arAdmin = isAdminEmail(konto?.email);
  const granskaSom = arAdmin ? await resolveAdminPreview(konto?.email) : null;

  // Gratis premium. Läses ur databasen och inte ur granska-som-läget: kompet
  // är ett verkligt tillstånd på ett verkligt konto, och admin som tittar
  // genom en plans ögon ska ändå se sitt eget kompbesked försvinna med
  // förhandsvisningen — därför nollas det när en förhandsvisning är på.
  const harKomp = granskaSom === null && isCompActive(konto?.compPlan, konto?.compUntil);

  const vy = granskaSom
    ? {
        subscriptionStatus:
          granskaSom === "start" || granskaSom === "proffs" ? "active" : null,
        trialEndsAt: previewTrialEndsAt(granskaSom),
        iTeam: granskaSom === "team" || granskaSom === "team-pausad",
        teamStatus: granskaSom === "team" ? "active" : "past_due",
        teamNamn: PREVIEW_TEAM_NAME,
        agare: true,
      }
    : {
        subscriptionStatus: konto?.subscriptionStatus ?? null,
        trialEndsAt: konto?.trialEndsAt ?? null,
        iTeam: konto?.teamId != null,
        teamStatus: konto?.team?.subscriptionStatus ?? null,
        teamNamn: konto?.team?.name ?? "",
        agare: konto?.team?.ownerId === userId,
      };

  // En teammedlems rättighet är teamets — trialbanners gäller bara enskilda
  // konton. Teamets betalningsproblem visas för ALLA medlemmar: fyra
  // personer vars bevakning tyst dör för att en femtes kort gått ut är
  // precis det tysta fel bannern finns för.
  const visaTeamBetalningsBanner =
    vy.iTeam && !isActiveSubscription(vy.teamStatus);
  const visaTrialBanner =
    !vy.iTeam &&
    !harKomp &&
    !isActiveSubscription(vy.subscriptionStatus) &&
    isTrialActive(vy.trialEndsAt);
  const visaTrialSlutBanner =
    !vy.iTeam &&
    !harKomp &&
    !isActiveSubscription(vy.subscriptionStatus) &&
    !isTrialActive(vy.trialEndsAt) &&
    vy.trialEndsAt != null;

  return (
    <div className="min-h-full bg-papper">
      {/* Navigationen ligger direkt på papperet — bara en hårlinje skiljer
          den från sidan, ingen egen vit yta. */}
      <nav aria-label="Huvudmeny" className="border-b border-linje-svag">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-5 gap-y-2 px-4 py-2.5 sm:gap-x-8 sm:px-6">
          <Link
            href="/dashboard"
            className="text-lg font-semibold tracking-tight text-ink"
          >
            Kundnytt<span className="text-hav">.</span>
          </Link>
          <NavTabs companyCount={konto?._count.companies ?? 0} />
          {/* En meny för allt som inte är dagens ärende. Syns även på
              mobil — tidigare doldes kontolänken där, och den enda vägen
              till kontosidan var att veta adressen. */}
          <div className="ml-auto">
            <AccountMenu userLabel={userLabel} />
          </div>
        </div>
      </nav>
      {arAdmin ? <AdminPreviewBar aktiv={granskaSom} /> : null}
      {visaTeamBetalningsBanner ? (
        <div className="border-b border-linje-svag bg-ark">
          <p className="mx-auto max-w-5xl px-4 sm:px-6 py-2.5 text-xs leading-relaxed text-ink-mild">
            Betalningen för teamet {vy.teamNamn} behöver ses över —
            bevakningen är pausad under tiden, ingenting raderas.{" "}
            {vy.agare ? (
              <Link
                href="/dashboard/team"
                className="underline underline-offset-4 hover:text-ink"
              >
                Öppna teamsidan
              </Link>
            ) : (
              "Kontakta teamets ägare."
            )}
          </p>
        </div>
      ) : null}
      {visaTrialBanner ? (
        <div className="border-b border-linje-svag bg-ark">
          {/* text-sm och en riktig textlänk: banderollen bär tjänstens
              viktigaste besked till en ny användare och får inte se ut som
              finstilt. */}
          <p className="mx-auto max-w-5xl px-4 sm:px-6 py-2.5 text-sm leading-relaxed text-ink-mild">
            Du använder den gratis provperioden —{" "}
            <strong className="font-semibold text-ink">
              {heladagarKvar(vy.trialEndsAt!)}{" "}
              {heladagarKvar(vy.trialEndsAt!) === 1 ? "dag" : "dagar"} kvar
            </strong>
            . Allt ingår, inget kort behövs.{" "}
            <Link href="/priser" className={TEXT_LINK}>
              Se planerna
            </Link>{" "}
            när du vill fortsätta efteråt.
          </p>
        </div>
      ) : null}
      {visaTrialSlutBanner ? (
        <div className="border-b border-linje-svag bg-ark">
          <p className="mx-auto max-w-5xl px-4 sm:px-6 py-2.5 text-xs leading-relaxed text-ink-mild">
            Din provperiod är slut och bevakningen är pausad — bolagen finns
            kvar.{" "}
            <Link
              href="/priser"
              className="underline underline-offset-4 hover:text-ink"
            >
              Välj en plan
            </Link>{" "}
            så återupptas den.
          </p>
        </div>
      ) : null}
      {}
      {harKomp ? (
        <div className="border-b border-linje-svag bg-ark">
          <p className="mx-auto max-w-5xl px-4 sm:px-6 py-2.5 text-xs leading-relaxed text-ink-mild">
            Du har{" "}
            <strong className="font-semibold text-ink">
              gratis premium ({PLANS[konto!.compPlan!].namn})
            </strong>{" "}
            {konto!.compUntil
              ? `till och med ${new Intl.DateTimeFormat("sv-SE", { dateStyle: "long" }).format(konto!.compUntil)}`
              : "tills vidare"}
            . Inget kort behövs.
          </p>
        </div>
      ) : null}
      {children}
    </div>
  );
}
