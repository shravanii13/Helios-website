-- Product categories are no longer a fixed list: the team can add one through the catalogue sheet.
ALTER TABLE "Product" ALTER COLUMN "subsystem" TYPE TEXT USING "subsystem"::text;
DROP TYPE "Subsystem";
