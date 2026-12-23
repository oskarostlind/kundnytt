-- CreateTable
-- Berikningen bakom profilsidans faktaruta. Null betyder "inte hämtat ännu";
-- tidsstämplarna per källa (bolagsverketAt/scbAt/tedAt) skiljer det från
-- "saknas hos källan". Se kommentarerna i schema.prisma.
CREATE TABLE "CompanyProfile" (
    "companyId" TEXT NOT NULL,
    "orgNumber" TEXT,
    "orgNumberSource" TEXT,
    "legalForm" TEXT,
    "sniCode" TEXT,
    "sniText" TEXT,
    "seat" TEXT,
    "address" TEXT,
    "registeredAt" TIMESTAMP(3),
    "registryStatus" TEXT,
    "vatRegistered" BOOLEAN,
    "fTaxRegistered" BOOLEAN,
    "bolagsverketAt" TIMESTAMP(3),
    "employeeSizeClass" TEXT,
    "workplaceCount" INTEGER,
    "scbAt" TIMESTAMP(3),
    "website" TEXT,
    "logoUrl" TEXT,
    "tedAt" TIMESTAMP(3),
    "enrichedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "CompanyProfile_pkey" PRIMARY KEY ("companyId")
);

-- CreateTable
-- Vunna upphandlingar ur TED. Publiceringsnumret är TED:s stabila nyckel,
-- URL:en är härledd ur det — därför unikhet på numret och inte adressen.
CREATE TABLE "ProcurementNotice" (
    "id" TEXT NOT NULL,
    "companyId" TEXT NOT NULL,
    "publicationNumber" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "buyerName" TEXT,
    "url" TEXT NOT NULL,
    "publishedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ProcurementNotice_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "CompanyProfile_enrichedAt_idx" ON "CompanyProfile"("enrichedAt");

-- CreateIndex
CREATE UNIQUE INDEX "ProcurementNotice_companyId_publicationNumber_key" ON "ProcurementNotice"("companyId", "publicationNumber");

-- CreateIndex
CREATE INDEX "ProcurementNotice_companyId_publishedAt_idx" ON "ProcurementNotice"("companyId", "publishedAt");

-- AddForeignKey
ALTER TABLE "CompanyProfile" ADD CONSTRAINT "CompanyProfile_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "ProcurementNotice" ADD CONSTRAINT "ProcurementNotice_companyId_fkey" FOREIGN KEY ("companyId") REFERENCES "Company"("id") ON DELETE CASCADE ON UPDATE CASCADE;
