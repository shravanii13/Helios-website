-- A price the team hasn't given stays unknown (NULL), never 0. GST answers: NULL = unknown.
ALTER TABLE "Product" ALTER COLUMN "pricePaise" DROP NOT NULL;
ALTER TABLE "Addon" ALTER COLUMN "pricePaise" DROP NOT NULL;
ALTER TABLE "Livery" ALTER COLUMN "pricePaise" DROP NOT NULL, ALTER COLUMN "pricePaise" DROP DEFAULT;
ALTER TABLE "Product" ADD COLUMN "gstIncluded" BOOLEAN;
ALTER TABLE "Variant" ADD COLUMN "gstIncluded" BOOLEAN;
