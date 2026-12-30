-- AlterTable
ALTER TABLE "Lead" ADD COLUMN     "consentVersion" TEXT NOT NULL DEFAULT '2026-11-30-draft';

-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "consentVersion" TEXT NOT NULL DEFAULT '2026-11-30-draft';

-- AlterTable
ALTER TABLE "OwnedVehicle" ADD COLUMN     "consentVersion" TEXT NOT NULL DEFAULT '2026-11-30-draft';

-- AlterTable
ALTER TABLE "QuoteRequest" ADD COLUMN     "consentVersion" TEXT NOT NULL DEFAULT '2026-11-30-draft';

-- AlterTable
ALTER TABLE "WarrantyClaim" ADD COLUMN     "consentVersion" TEXT NOT NULL DEFAULT '2026-11-30-draft';
