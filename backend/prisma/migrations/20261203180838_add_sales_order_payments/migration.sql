-- CreateEnum
CREATE TYPE "PaymentMethod" AS ENUM ('CASH', 'QR');

-- CreateEnum
CREATE TYPE "PaymentStatus" AS ENUM ('UNPAID', 'PARTIAL', 'PAID');

-- AlterTable
ALTER TABLE "sales_orders" ADD COLUMN     "balance_due" DECIMAL(18,2) NOT NULL DEFAULT 0,
ADD COLUMN     "paid_amount" DECIMAL(18,2) NOT NULL DEFAULT 0,
ADD COLUMN     "payment_status" "PaymentStatus" NOT NULL DEFAULT 'UNPAID';

-- CreateTable
CREATE TABLE "sales_order_payments" (
    "id" UUID NOT NULL,
    "sales_order_id" UUID NOT NULL,
    "payment_method" "PaymentMethod" NOT NULL,
    "amount" DECIMAL(18,2) NOT NULL,
    "amount_received" DECIMAL(18,2) NOT NULL,
    "change_returned" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "reference" VARCHAR(120),
    "notes" TEXT,
    "received_by_user_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sales_order_payments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "sales_order_payments_sales_order_id_created_at_idx" ON "sales_order_payments"("sales_order_id", "created_at");

-- CreateIndex
CREATE INDEX "sales_order_payments_payment_method_idx" ON "sales_order_payments"("payment_method");

-- CreateIndex
CREATE INDEX "sales_order_payments_received_by_user_id_idx" ON "sales_order_payments"("received_by_user_id");

-- CreateIndex
CREATE INDEX "sales_orders_payment_status_balance_due_idx" ON "sales_orders"("payment_status", "balance_due");

-- AddForeignKey
ALTER TABLE "sales_order_payments" ADD CONSTRAINT "sales_order_payments_sales_order_id_fkey" FOREIGN KEY ("sales_order_id") REFERENCES "sales_orders"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sales_order_payments" ADD CONSTRAINT "sales_order_payments_received_by_user_id_fkey" FOREIGN KEY ("received_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
