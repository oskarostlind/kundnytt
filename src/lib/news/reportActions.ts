"use server";

import { revalidatePath } from "next/cache";
import { NewsItemStatus } from "@/generated/prisma/enums";
import { getRequiredUserId } from "@/lib/auth";
import {
  isMutableDomain,
  isReportReason,
  normalizeNote,
  offersMute,
} from "@/lib/news/reportPolicy";
import { buildSnapshot } from "@/lib/news/reportSnapshot";
import { prisma } from "@/lib/prisma";

/**
 * Rapportera en felaktig träff.
 *
 * Handlingen gör tre saker i en, och ordningen är vald med omsorg:
 *
 * 1. **Rapporten sparas.** Först, eftersom den är det enda som inte går att
 *    göra om. Posten kan alltid ignoreras i efterhand, källan kan alltid
 *    tystas i efterhand, men det användaren skrev finns bara den här gången.
 * 2. **Posten göms.** Rapportera gör allt Ignorera gör. Ingen ska behöva
 *    klicka två gånger för att bli av med något de nyss förklarat varför de
 *    inte vill ha.
 * 3. **Källan tystas — bara om rutan var ikryssad.** Uttryckligt val och
 *    aldrig automatik: en enskild rapport ska inte kunna tysta en källa.
 *
 * Fel sväljs och loggas, precis som i `approveNewsItem`. En rapport som inte
 * gick att spara får inte bli en felsida över artikeln användaren försökte bli
 * av med — det vore att straffa den som hjälpte till.
 */
export async function reportNewsItem(
  newsItemId: string,
  formData: FormData,
): Promise<void> {
  try {
    const userId = await getRequiredUserId();
    const reason = formData.get("anledning");

    if (!isReportReason(reason)) {
      console.warn(`Report for ${newsItemId} had an unknown reason.`);
      return;
    }

    // Ägarkontrollen ligger i frågan och inte i en separat if: raden hämtas
    // bara om den tillhör den inloggade, så en gissad id ger `null` och
    // ingenting händer. Till skillnad från `updatePendingNewsItemStatus`
    // krävs inte PENDING här — en artikel användaren redan godkänt och
    // sedan ångrat ska gå att rapportera.
    const item = await prisma.newsItem.findFirst({
      where: { id: newsItemId, company: { userId } },
      select: {
        id: true,
        companyId: true,
        url: true,
        title: true,
        company: { select: { name: true } },
      },
    });

    if (!item) {
      console.warn(`Report for ${newsItemId} was ignored (missing or forbidden).`);
      return;
    }

    const snapshot = buildSnapshot({
      url: item.url,
      title: item.title,
      companyName: item.company.name,
    });

    const report = await prisma.articleReport.create({
      data: {
        userId,
        reason,
        note: normalizeNote(formData.get("kommentar")),
        newsItemId: item.id,
        ...snapshot,
      },
      select: { id: true },
    });

    await prisma.newsItem.updateMany({
      where: { id: item.id, status: NewsItemStatus.PENDING },
      data: { status: NewsItemStatus.REJECTED },
    });

    // Kryssrutan gäller bara om anledningen faktiskt pekar på källan. Kontrollen
    // görs om här och inte bara i gränssnittet: en POST kan bära vilka fält som
    // helst, och "tysta Norran för att artikeln var ointressant" är ett beslut
    // användaren aldrig erbjöds och därför inte kan ha menat.
    const wantsMute = formData.get("tystaKallan") === "ja";
    const domain = snapshot.sourceDomain;

    if (wantsMute && domain !== null && offersMute(reason, domain)) {
      await muteDomainForUser(userId, domain, report.id);
    }

    revalidateNewsViews(item.companyId);
  } catch (error) {
    console.error(`Failed to report news item ${newsItemId}:`, error);
  }
}

/**
 * Tystar en källa för en användare.
 *
 * `upsert` och inte `create`: att tysta en redan tystad domän ska vara en
 * tyst no-op. Den sammansatta primärnyckeln gör ett andra försök till en
 * unikhetskrock, och en krock här hade fällt hela rapporten — efter att den
 * redan sparats.
 */
async function muteDomainForUser(
  userId: string,
  domain: string,
  reportId: string,
): Promise<void> {
  await prisma.mutedSource.upsert({
    where: { userId_domain: { userId, domain } },
    // Den första tystningen är den som räknas. En senare rapport om samma
    // domän ska inte skriva om datumet — "sedan när ser jag inte Norran" är
    // hela frågan listan på kontosidan finns för att svara på.
    update: {},
    create: { userId, domain, reportId },
  });
}

/**
 * Ångrar en tystad källa. Nås från kontosidan.
 *
 * `deleteMany` och inte `delete`: en rad som redan är borttagen (två flikar,
 * två klick) ska inte kasta. Filtret på `userId` är samtidigt ägarkontrollen.
 */
export async function unmuteSource(formData: FormData): Promise<void> {
  try {
    const userId = await getRequiredUserId();
    const domain = formData.get("doman");

    if (typeof domain !== "string" || !isMutableDomain(domain)) {
      return;
    }

    await prisma.mutedSource.deleteMany({ where: { userId, domain } });

    revalidatePath("/dashboard/konto");
    revalidatePath("/dashboard");
  } catch (error) {
    console.error("Failed to unmute source:", error);
  }
}

function revalidateNewsViews(companyId: string): void {
  revalidatePath("/dashboard");
  revalidatePath("/dashboard/companies");
  revalidatePath(`/dashboard/companies/${companyId}`);
  revalidatePath("/dashboard/konto");
}
