-- AlterTable
ALTER TABLE "Order" ADD COLUMN     "deliveryEstimate" TEXT,
ADD COLUMN     "paidAt" TIMESTAMP(3),
ADD COLUMN     "shippingSample" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "stockReleasedAt" TIMESTAMP(3),
ADD COLUMN     "stockReservedUntil" TIMESTAMP(3);

-- CreateIndex
CREATE INDEX "Order_status_stockReservedUntil_idx" ON "Order"("status", "stockReservedUntil");
