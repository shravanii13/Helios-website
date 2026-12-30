-- Sample (invented) content leaves the site. Catalogue rows that were sample are
-- hidden, not deleted, so existing orders, bookings and enquiries keep working.
-- Sample figures are emptied: a value is now either confirmed or TBC (empty).

ALTER TABLE "Livery" ADD COLUMN "active" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "Location" ADD COLUMN "rideMinutesConfirmed" BOOLEAN NOT NULL DEFAULT false;

UPDATE "Product" SET "active" = false WHERE "isSample";
UPDATE "Addon" SET "active" = false WHERE "isSample";
UPDATE "Livery" SET "active" = false WHERE "isSample";
UPDATE "Faq" SET "active" = false WHERE "isSample";

-- Services: hidden, except the one approved warranty claims are booked under.
UPDATE "ServiceType" SET "active" = false WHERE "isSample" AND "slug" <> 'warranty-repair';
UPDATE "ServiceType" SET "name" = 'Warranty repair', "description" = 'Used for approved warranty claims. Priced on inspection.' WHERE "slug" = 'warranty-repair' AND "isSample";

-- Loan and EMI options stay, with every invented term emptied.
UPDATE "FinanceOption" SET "summary" = '', "eligibility" = '{}', "documents" = '{}', "rateMinBps" = NULL, "rateMaxBps" = NULL, "tenuresMonths" = '{}', "minDownPct" = NULL, "partners" = '[]' WHERE "isSample";

UPDATE "WarrantyTerm" SET "months" = NULL, "kmLimit" = NULL, "hourLimit" = NULL, "coverage" = '', "exclusions" = '{}' WHERE "isSample";

UPDATE "SpecItem" SET "value" = NULL WHERE "isSample";
UPDATE "Variant" SET "tagline" = 'GT27 ' || "name" || ' variant', "features" = '{}' WHERE "isSample";
UPDATE "Vehicle" SET "heroCopy" = 'Built by the e-BAJA team of RV College of Engineering, Bengaluru.', "overview" = 'GT27 is Team Helios Racing''s electric all-terrain car.' WHERE "isSample";
UPDATE "Faq" SET "answer" = 'GT27 is Team Helios Racing''s electric all-terrain car, built by the e-BAJA team of RVCE. Its specifications are to be confirmed.' WHERE "slug" = 'what-is-gt27';
UPDATE "Faq" SET "answer" = 'The Finance page lists the ways to pay. Loan and EMI terms are to be confirmed; final rates and approval depend on the lender.' WHERE "slug" = 'finance-available';
DELETE FROM "Blackout" WHERE "reason" ILIKE '%(sample)%';

-- "(sample)" comes off every name, including hidden rows and past order lines.
UPDATE "Product" SET "name" = regexp_replace("name", '\s*\(sample\)', '', 'gi');
UPDATE "Addon" SET "name" = regexp_replace("name", '\s*\(sample\)', '', 'gi'), "description" = regexp_replace("description", '^Sample add-on\..*$', '', 'i');
UPDATE "Livery" SET "name" = regexp_replace("name", '\s*\(sample\)', '', 'gi');
UPDATE "ServiceType" SET "name" = regexp_replace("name", '\s*\(sample\)', '', 'gi'), "description" = regexp_replace("description", '^Sample service\..*$', '', 'i');
UPDATE "FinanceOption" SET "name" = regexp_replace("name", '\s*\(sample\)', '', 'gi');
UPDATE "Resource" SET "name" = regexp_replace("name", '\s*\(sample\)', '', 'gi');
UPDATE "OrderItem" SET "name" = regexp_replace("name", '\s*\(sample\)', '', 'gi');

ALTER TABLE "Vehicle" DROP COLUMN "isSample";
ALTER TABLE "Variant" DROP COLUMN "isSample";
ALTER TABLE "Livery" DROP COLUMN "isSample";
ALTER TABLE "SpecItem" DROP COLUMN "isSample";
ALTER TABLE "Addon" DROP COLUMN "isSample";
ALTER TABLE "Product" DROP COLUMN "isSample";
ALTER TABLE "Location" DROP COLUMN "isSample";
ALTER TABLE "ServiceType" DROP COLUMN "isSample";
ALTER TABLE "WarrantyTerm" DROP COLUMN "isSample";
ALTER TABLE "FinanceOption" DROP COLUMN "isSample";
ALTER TABLE "Faq" DROP COLUMN "isSample";
ALTER TABLE "Order" DROP COLUMN "shippingSample";
