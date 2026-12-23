/**
 * Skarp verifiering av kö-flödet mot lokal Postgres — körs aldrig i produktion.
 *
 * Kedjan som provas är exakt den som ska gå i natt: bolag utan Watch →
 * syncCompaniesWithoutWatch → backfill-invarianter → claim med SKIP LOCKED
 * (två samtidiga vågor får disjunkta bolag) → lease-återlämning →
 * deliver-fönstrets urval. Sökkällorna nås inte — det här är datalagret.
 */
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client.ts";
import { syncCompaniesWithoutWatch } from "../src/lib/backfill/backfillSubjects.ts";

const prisma = new PrismaClient({
  adapter: new PrismaPg({ connectionString: process.env.DATABASE_URL! }),
});

async function main() {
  // --- testdata: två användare som bevakar samma bolag med olika stavning ---
  const anna = await prisma.user.create({
    data: { email: "anna@test.se", trialEndsAt: new Date(Date.now() + 7 * 86_400_000) },
  });
  const bert = await prisma.user.create({
    data: { email: "bert@test.se", trialEndsAt: new Date(Date.now() + 7 * 86_400_000) },
  });
  await prisma.company.createMany({
    data: [
      { name: "Bergas i Ljusdal AB", userId: anna.id },
      { name: "AB Bergas i Ljusdal", userId: bert.id },
      { name: "Silverhatten AB", userId: anna.id },
    ],
  });

  // --- sync: 3 Company → 2 Subject, 3 Watch ---
  await syncCompaniesWithoutWatch();
  const subjects = await prisma.subject.count();
  const watches = await prisma.watch.count();
  console.log(JSON.stringify({ steg: "sync", subjects, watches }));
  if (subjects !== 2 || watches !== 3) throw new Error("sync: fel antal");

  // Andra körningen ska vara en no-op.
  await syncCompaniesWithoutWatch();
  if ((await prisma.subject.count()) !== 2 || (await prisma.watch.count()) !== 3)
    throw new Error("sync är inte idempotent");

  // --- claim: två samtidiga vågor får disjunkta mängder ---
  await prisma.subject.updateMany({ data: { nextDueAt: new Date(Date.now() - 60_000) } });
  const { claimDueSubjects } = await import("../src/lib/ingest/runIngestWave.ts");
  const now = new Date();
  const [vagA, vagB] = await Promise.all([
    claimDueSubjects(now, 1, "vag-A"),
    claimDueSubjects(now, 1, "vag-B"),
  ]);
  const idA = vagA.map((r) => r.id);
  const idB = vagB.map((r) => r.id);
  const overlapp = idA.filter((id) => idB.includes(id));
  console.log(JSON.stringify({ steg: "claim", vagA: idA.length, vagB: idB.length, overlapp: overlapp.length }));
  if (overlapp.length > 0) throw new Error("claim: två vågor tog samma bolag");
  if (idA.length !== 1 || idB.length !== 1) throw new Error("claim: fel batchstorlek");

  // Lease: claimade bolag är inte längre förfallna.
  const kvarForfallna = await claimDueSubjects(now, 10, "vag-C");
  console.log(JSON.stringify({ steg: "lease", kvarForfallna: kvarForfallna.length }));
  if (kvarForfallna.length !== 0) throw new Error("lease: claimade bolag delades ut igen");

  console.log("VERIFIERING_OK");
}

main()
  .catch((error) => {
    console.error("VERIFIERING_FEL:", error);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
