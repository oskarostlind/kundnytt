import Link from "next/link";
import { InviteForm } from "@/app/dashboard/team/_components/InviteForm";
import { SubmitButton } from "@/components/SubmitButton";
import {
  ALERT_ERROR,
  ALERT_NOTICE,
  BTN_DANGER,
  BTN_PRIMARY,
  BTN_SECONDARY,
  BYLINE,
  CARD,
  INPUT,
  TEXT_LINK,
} from "@/components/ui";
import { getRequiredUserId } from "@/lib/auth";
import {
  TEAM_BOLAG_PER_PLATS,
  TEAM_MAX_PLATSER,
  TEAM_PLATS_PRIS_SEK,
  isActiveSubscription,
} from "@/lib/billing/plans";
import {
  cancelInviteAction,
  leaveTeamAction,
  openTeamPortalAction,
  removeMemberAction,
  transferOwnershipAction,
  updateSeatsAction,
} from "@/lib/team/actions";
import { getTeamView, type TeamView } from "@/lib/team/queries";
import {
  PREVIEW_TEAM_NAME,
  PREVIEW_TEAM_SEATS,
  resolveAdminPreview,
} from "@/lib/admin/preview";
import { prisma } from "@/lib/prisma";
import { KONTAKT_MAILTO } from "@/lib/site";

export const dynamic = "force-dynamic";

/**
 * Teamsidan: allt ägaren behöver i tre block (medlemmar, platser och pott,
 * betalning), och för medlemmar samma bild utan reglagen. En separat
 * "admin"-roll finns inte — på den här teamstorleken vore den bara en yta
 * till att bygga och förklara.
 */

interface TeamPageProps {
  searchParams: Promise<{
    betalning?: string;
    faktura?: string;
    platser?: string;
    valkommen?: string;
    fel?: string;
    golv?: string;
  }>;
}

function felmeddelande(
  fel: string | undefined,
  golv: string | undefined,
): string | null {
  switch (fel) {
    case "platser":
      return "Ange ett antal platser mellan 3 och 50.";
    case "platser-golv":
      return `Teamet har redan ${golv ?? "fler"} medlemmar och inbjudningar — platserna kan inte bli färre än så. Ta bort medlemmar eller inbjudningar först.`;
    case "ingen-prenumeration":
      return "Teamet har ingen prenumeration att ändra ännu.";
    case "redan-prenumerant":
      return "Teamet har redan en aktiv prenumeration. Ändra platser eller betalning nedan.";
    case "stripe":
      return "Betalningen kan inte hanteras just nu. Hör av dig så hjälper vi dig.";
    case "adress":
      return "Tjänsten vet inte sin publika adress. Hör av dig så rättar vi det.";
    default:
      return null;
  }
}

/**
 * Låtsasdata för adminens "granska som team". Namnen är uppenbart påhittade
 * med flit — en skärmdump av det här ska aldrig kunna misstas för ett
 * riktigt team.
 */
function buildPreviewTeam(
  userId: string,
  email: string,
  pausad: boolean,
): TeamView {
  return {
    id: "granskning",
    name: PREVIEW_TEAM_NAME,
    ownerId: userId,
    isOwner: true,
    seats: PREVIEW_TEAM_SEATS,
    companyLimit: PREVIEW_TEAM_SEATS * TEAM_BOLAG_PER_PLATS,
    companiesUsed: 317,
    subscriptionStatus: pausad ? "past_due" : "active",
    currentPeriodEnd: new Date(Date.now() + 30 * 24 * 60 * 60 * 1000),
    collectionMethod: "send_invoice",
    stripeCustomerId: null,
    members: [
      { id: userId, email, isOwner: true, companies: 112 },
      {
        id: "granskning-2",
        email: "kollega.ett@exempel.se",
        isOwner: false,
        companies: 180,
      },
      {
        id: "granskning-3",
        email: "kollega.tva@exempel.se",
        isOwner: false,
        companies: 25,
      },
    ],
    pendingInvites: [
      {
        id: "granskning-inbjudan",
        email: "kollega.tre@exempel.se",
        expiresAt: new Date(Date.now() + 5 * 24 * 60 * 60 * 1000),
      },
    ],
  };
}

export default async function TeamPage({ searchParams }: TeamPageProps) {
  const { betalning, faktura, platser, valkommen, fel, golv } =
    await searchParams;
  const userId = await getRequiredUserId();

  const anvandare = await prisma.user.findUnique({
    where: { id: userId },
    select: { email: true },
  });
  const granskaSom = await resolveAdminPreview(anvandare?.email);
  const teamGranskning =
    granskaSom === "team" || granskaSom === "team-pausad";

  const team = teamGranskning
    ? buildPreviewTeam(
        userId,
        anvandare?.email ?? "",
        granskaSom === "team-pausad",
      )
    : await getTeamView(userId);

  if (!team) {
    return (
      <main className="mx-auto max-w-3xl px-6 py-8">
        <div className={`${CARD} px-8 py-12 text-center`}>
          <p className="text-base font-semibold text-ink">
            Du tillhör inget team ännu
          </p>
          <p className="mx-auto mt-2 max-w-md text-sm leading-relaxed text-ink-mild">
            Ett team är en faktura, en ägare och platser att fördela — var och
            en med sin egen bolagslista. Från tre platser,{" "}
            {TEAM_PLATS_PRIS_SEK} kr per plats och månad.
          </p>
          <p className="mt-6">
            <Link href="/priser" className={`${BTN_PRIMARY} px-6`}>
              Starta ett team
            </Link>
          </p>
        </div>
      </main>
    );
  }

  const aktiv = isActiveSubscription(team.subscriptionStatus);
  const felText = felmeddelande(fel, golv);

  return (
    <>
      <header className="border-b border-linje-svag">
        <div className="mx-auto max-w-3xl px-6 py-6">
          <h1 className="text-2xl font-semibold tracking-tight text-ink">
            {team.name}
          </h1>
          <p className="mt-1 text-sm text-ink-mild tabular-nums">
            {team.seats} platser · {team.companiesUsed} av {team.companyLimit}{" "}
            bolag i potten
            {team.collectionMethod === "send_invoice"
              ? " · betalas mot faktura"
              : ""}
          </p>
        </div>
      </header>

      <main className="mx-auto max-w-3xl space-y-6 px-6 py-8">
        {valkommen ? (
          <p role="status" className={ALERT_NOTICE}>
            Välkommen till teamet! Lägg in dina bolag under Mina bolag — de
            räknas mot teamets gemensamma pott.
          </p>
        ) : null}

        {betalning === "klar" ? (
          <p role="status" className={ALERT_NOTICE}>
            Tack! Betalningen är genomförd. Det kan dröja någon minut innan
            platserna syns — ladda om sidan om de inte dykt upp.
          </p>
        ) : null}

        {faktura === "skickad" ? (
          <p role="status" className={ALERT_NOTICE}>
            Fakturan är skickad med 14 dagars betalningsvillkor. Teamet är
            igång direkt — bjud in medlemmarna nedan.
          </p>
        ) : null}

        {platser === "uppdaterade" ? (
          <p role="status" className={ALERT_NOTICE}>
            Platserna är uppdaterade.
          </p>
        ) : null}

        {felText ? (
          <p role="alert" className={ALERT_ERROR}>
            {felText}
          </p>
        ) : null}

        {teamGranskning ? (
          <p className="rounded-lg bg-falt px-4 py-3 font-mono text-xs text-ink-mild shadow-[inset_0_0_0_1px_var(--linje-svag)]">
            Förhandsvisning med låtsasdata — knapparna är avstängda. Stäng av
            granskningsläget i listen högst upp för att se ditt riktiga konto.
          </p>
        ) : null}

        {!aktiv && team.subscriptionStatus ? (
          <p role="alert" className={ALERT_ERROR}>
            Teamets betalning har stannat — bevakningen är pausad för alla
            medlemmar tills den är löst.{" "}
            {team.isOwner
              ? "Öppna kundportalen nedan och se över betalningen."
              : "Kontakta teamets ägare."}
          </p>
        ) : null}

        {/* ------------------------------------------------ Medlemmar */}
        <section className={`${CARD} p-6`}>
          <h2 className="text-lg font-semibold tracking-tight text-ink">
            Medlemmar
          </h2>
          <p className="mt-1 text-sm text-ink-mild tabular-nums">
            {team.members.length} av {team.seats} platser använda
            {team.pendingInvites.length > 0
              ? `, ${team.pendingInvites.length} inbjudan väntar`
              : ""}
            .
          </p>

          <ul className="mt-4 divide-y divide-linje-svag">
            {team.members.map((member) => (
              <li
                key={member.id}
                className="flex flex-wrap items-center justify-between gap-3 py-3"
              >
                <div className="min-w-0">
                  <p className="truncate text-sm font-medium text-ink">
                    {member.email}
                    {member.isOwner ? (
                      <span className="ml-2 rounded bg-falt px-1.5 py-0.5 text-xs font-normal text-ink-mild">
                        Ägare
                      </span>
                    ) : null}
                  </p>
                  <p className={`mt-0.5 ${BYLINE}`}>
                    {member.companies}{" "}
                    {member.companies === 1 ? "bolag" : "bolag"} ur potten
                  </p>
                </div>

                {team.isOwner && !member.isOwner ? (
                  <div className="flex items-center gap-2">
                    <form action={transferOwnershipAction.bind(null, member.id)}>
                      <SubmitButton
                        disabled={teamGranskning}
                        pendingLabel="Överlåter..."
                        className={`${BTN_SECONDARY} h-9! px-3 text-xs`}
                      >
                        Gör till ägare
                      </SubmitButton>
                    </form>
                    <form action={removeMemberAction.bind(null, member.id)}>
                      <SubmitButton
                        disabled={teamGranskning}
                        pendingLabel="Tar bort..."
                        className={`${BTN_DANGER} h-9! px-3 text-xs`}
                      >
                        Ta bort
                      </SubmitButton>
                    </form>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>

          {team.pendingInvites.length > 0 ? (
            <div className="mt-2 border-t border-linje-svag pt-4">
              <p className="text-sm font-medium text-ink">Väntande inbjudningar</p>
              <ul className="mt-2 space-y-2">
                {team.pendingInvites.map((invite) => (
                  <li
                    key={invite.id}
                    className="flex items-center justify-between gap-3"
                  >
                    <span className="truncate text-sm text-ink-mild">
                      {invite.email}
                    </span>
                    {team.isOwner ? (
                      <form action={cancelInviteAction.bind(null, invite.id)}>
                        <SubmitButton
                          disabled={teamGranskning}
                          pendingLabel="Återkallar..."
                          className={`${BTN_SECONDARY} h-9! px-3 text-xs`}
                        >
                          Återkalla
                        </SubmitButton>
                      </form>
                    ) : null}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {team.isOwner ? (
            <div className="mt-4 border-t border-linje-svag pt-4">
              <InviteForm disabled={teamGranskning} />
            </div>
          ) : null}
        </section>

        {/* ------------------------------------------- Platser och pott */}
        <section className={`${CARD} p-6`}>
          <h2 className="text-lg font-semibold tracking-tight text-ink">
            Platser och bolagspott
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-ink-mild">
            Varje plats kostar {TEAM_PLATS_PRIS_SEK} kr/mån och bidrar med{" "}
            {TEAM_BOLAG_PER_PLATS} bolag till den gemensamma potten — först
            till kvarn. Just nu bevakar teamet{" "}
            <strong className="font-semibold text-ink">
              {team.companiesUsed} av {team.companyLimit}
            </strong>{" "}
            bolag.
          </p>

          {team.isOwner && team.subscriptionStatus ? (
            <form
              action={updateSeatsAction}
              className="mt-4 flex flex-wrap items-end gap-3"
            >
              <label className="flex flex-col gap-1.5">
                <span className="text-sm font-medium text-ink">
                  Antal platser
                </span>
                <input
                  type="number"
                  name="seats"
                  min={3}
                  max={TEAM_MAX_PLATSER}
                  defaultValue={team.seats}
                  className={`${INPUT} w-28`}
                />
              </label>
              <SubmitButton
                disabled={teamGranskning}
                pendingLabel="Uppdaterar..."
                className={BTN_SECONDARY}
              >
                Uppdatera platser
              </SubmitButton>
              <p className="w-full text-xs text-ink-svag">
                Fler platser debiteras direkt för resten av perioden. Färre
                gäller utan återbetalning — priset sjunker från nästa
                förnyelse.
              </p>
            </form>
          ) : null}
        </section>

        {/* ------------------------------------------------- Betalning */}
        <section className={`${CARD} p-6`}>
          <h2 className="text-lg font-semibold tracking-tight text-ink">
            Betalning
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-ink-mild">
            {team.collectionMethod === "send_invoice" ? (
              <>
                Teamet betalar mot faktura med 14 dagars villkor — den mejlas
                varje månad.
              </>
            ) : (
              <>Teamet betalar med kort via Stripe.</>
            )}
            {team.currentPeriodEnd
              ? ` Nästa period börjar ${new Intl.DateTimeFormat("sv-SE", { dateStyle: "long" }).format(team.currentPeriodEnd)}.`
              : ""}
          </p>

          {team.isOwner && team.stripeCustomerId ? (
            <form action={openTeamPortalAction} className="mt-4">
              <SubmitButton
                disabled={teamGranskning}
                pendingLabel="Öppnar portalen..."
                className={`${BTN_SECONDARY} w-full sm:w-auto`}
              >
                Hantera i kundportalen
              </SubmitButton>
            </form>
          ) : null}

          {!team.isOwner ? (
            <p className="mt-3 text-sm text-ink-mild">
              Betalningen hanteras av teamets ägare.
            </p>
          ) : null}
        </section>

        {/* ------------------------------------------------- Lämna */}
        {!team.isOwner ? (
          <section className={`${CARD} p-6`}>
            <h2 className="text-lg font-semibold tracking-tight text-ink">
              Lämna teamet
            </h2>
            <p className="mt-2 text-sm leading-relaxed text-ink-mild">
              Dina bolag följer med dig men bevakningen pausas tills du har en
              egen plan — ingenting raderas.
            </p>
            <form action={leaveTeamAction} className="mt-4">
              <SubmitButton disabled={teamGranskning} pendingLabel="Lämnar..." className={BTN_DANGER}>
                Lämna teamet
              </SubmitButton>
            </form>
          </section>
        ) : (
          <p className="text-xs leading-relaxed text-ink-svag">
            Som ägare lämnar du teamet genom att först göra någon annan till
            ägare, eller genom att säga upp prenumerationen i kundportalen.
            Frågor?{" "}
            <a className={TEXT_LINK} href={KONTAKT_MAILTO}>
              Hör av dig
            </a>
            .
          </p>
        )}
      </main>
    </>
  );
}
