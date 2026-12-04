-- CreateEnum
CREATE TYPE "PayoutPeriodType" AS ENUM ('DAY', 'WEEK', 'MONTH');

-- CreateEnum
CREATE TYPE "SellerCommissionStatus" AS ENUM ('PENDING', 'PAID');

-- AlterTable
ALTER TABLE "sales_orders" ADD COLUMN     "seller_commission_amount" DECIMAL(18,2),
ADD COLUMN     "seller_commission_pct" DECIMAL(6,2),
ADD COLUMN     "seller_commission_status" "SellerCommissionStatus" NOT NULL DEFAULT 'PENDING',
ADD COLUMN     "seller_paid_at" TIMESTAMPTZ(6),
ADD COLUMN     "seller_payout_id" UUID;

-- CreateTable
CREATE TABLE "seller_payouts" (
    "id" UUID NOT NULL,
    "code" VARCHAR(40) NOT NULL,
    "seller_id" UUID NOT NULL,
    "period_type" "PayoutPeriodType" NOT NULL,
    "period_start" TIMESTAMPTZ(6) NOT NULL,
    "period_end" TIMESTAMPTZ(6) NOT NULL,
    "commission_pct" DECIMAL(6,2) NOT NULL,
    "sales_total" DECIMAL(18,2) NOT NULL,
    "commission_amount" DECIMAL(18,2) NOT NULL,
    "payment_method" "PaymentMethod" NOT NULL,
    "reference" VARCHAR(120),
    "notes" TEXT,
    "created_by_user_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "seller_payouts_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "seller_payouts_code_key" ON "seller_payouts"("code");

-- CreateIndex
CREATE INDEX "seller_payouts_seller_id_period_start_period_end_idx" ON "seller_payouts"("seller_id", "period_start", "period_end");

-- CreateIndex
CREATE INDEX "seller_payouts_period_type_created_at_idx" ON "seller_payouts"("period_type", "created_at");

-- CreateIndex
CREATE INDEX "seller_payouts_created_by_user_id_idx" ON "seller_payouts"("created_by_user_id");

-- CreateIndex
CREATE INDEX "sales_orders_seller_id_status_seller_commission_status_idx" ON "sales_orders"("seller_id", "status", "seller_commission_status");

-- CreateIndex
CREATE INDEX "sales_orders_seller_payout_id_idx" ON "sales_orders"("seller_payout_id");

-- AddForeignKey
ALTER TABLE "seller_payouts" ADD CONSTRAINT "seller_payouts_seller_id_fkey" FOREIGN KEY ("seller_id") REFERENCES "sellers"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "seller_payouts" ADD CONSTRAINT "seller_payouts_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_orders" ADD CONSTRAINT "sales_orders_seller_payout_id_fkey" FOREIGN KEY ("seller_payout_id") REFERENCES "seller_payouts"("id") ON DELETE SET NULL ON UPDATE CASCADE;
