/*
  Warnings:

  - You are about to drop the column `headlineSpecs` on the `Variant` table. All the data in the column will be lost.

*/
-- AlterTable
ALTER TABLE "Variant" DROP COLUMN "headlineSpecs",
ADD COLUMN     "headlineSpecKeys" TEXT[];
