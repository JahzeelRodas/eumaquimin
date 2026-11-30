-- CreateEnum
CREATE TYPE "WarehouseType" AS ENUM ('CENTRAL', 'BRANCH', 'SECONDARY', 'SHOWROOM', 'WORKSHOP', 'TRANSIT', 'OTHER');

-- CreateEnum
CREATE TYPE "PartnerStatus" AS ENUM ('ACTIVE', 'INACTIVE');

-- CreateEnum
CREATE TYPE "CapitalDirection" AS ENUM ('INCREASE', 'DECREASE', 'NEUTRAL');

-- CreateEnum
CREATE TYPE "CapitalMovementStatus" AS ENUM ('DRAFT', 'CONFIRMED', 'CANCELLED');

-- CreateEnum
CREATE TYPE "EmployeeStatus" AS ENUM ('ACTIVE', 'INACTIVE');

-- CreateEnum
CREATE TYPE "PartyStatus" AS ENUM ('ACTIVE', 'INACTIVE');

-- CreateEnum
CREATE TYPE "CustomerType" AS ENUM ('PERSON', 'COMPANY');

-- AlterTable
ALTER TABLE "users" ADD COLUMN     "default_branch_id" UUID;

-- CreateTable
CREATE TABLE "warehouses" (
    "id" UUID NOT NULL,
    "code" VARCHAR(30) NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "type" "WarehouseType" NOT NULL DEFAULT 'BRANCH',
    "branch_id" UUID,
    "address" VARCHAR(300),
    "phone" VARCHAR(40),
    "responsible_id" UUID,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "is_default" BOOLEAN NOT NULL DEFAULT false,
    "is_system" BOOLEAN NOT NULL DEFAULT false,
    "allow_operations" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "warehouses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "partners" (
    "id" UUID NOT NULL,
    "full_name" VARCHAR(200) NOT NULL,
    "document_type" VARCHAR(30),
    "document_number" VARCHAR(60),
    "email" VARCHAR(320),
    "phone" VARCHAR(40),
    "joined_at" DATE,
    "committed_capital" DECIMAL(18,2) NOT NULL DEFAULT 0,
    "status" "PartnerStatus" NOT NULL DEFAULT 'ACTIVE',
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "deleted_at" TIMESTAMPTZ(6),

    CONSTRAINT "partners_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "partner_participation_history" (
    "id" UUID NOT NULL,
    "partner_id" UUID NOT NULL,
    "participation_pct" DECIMAL(7,4) NOT NULL,
    "valid_from" DATE NOT NULL,
    "valid_to" DATE,
    "approved_by_user_id" UUID,
    "support_document_reference" VARCHAR(300),
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "partner_participation_history_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "capital_movement_types" (
    "id" UUID NOT NULL,
    "code" VARCHAR(60) NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "direction" "CapitalDirection" NOT NULL,
    "is_system" BOOLEAN NOT NULL DEFAULT false,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "capital_movement_types_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "capital_movements" (
    "id" UUID NOT NULL,
    "partner_id" UUID NOT NULL,
    "movement_type_id" UUID NOT NULL,
    "direction" "CapitalDirection" NOT NULL,
    "amount" DECIMAL(18,2) NOT NULL,
    "currency" CHAR(3) NOT NULL DEFAULT 'BOB',
    "movement_date" DATE NOT NULL,
    "description" TEXT NOT NULL,
    "status" "CapitalMovementStatus" NOT NULL DEFAULT 'DRAFT',
    "created_by_user_id" UUID NOT NULL,
    "confirmed_by_user_id" UUID,
    "confirmed_at" TIMESTAMPTZ(6),
    "reversal_of_id" UUID,
    "support_document_reference" VARCHAR(300),
    "cancellation_reason" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "capital_movements_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "employees" (
    "id" UUID NOT NULL,
    "code" VARCHAR(30) NOT NULL,
    "first_name" VARCHAR(100) NOT NULL,
    "last_name" VARCHAR(100) NOT NULL,
    "document_type" VARCHAR(30),
    "document_number" VARCHAR(60),
    "position" VARCHAR(120) NOT NULL,
    "department" VARCHAR(120),
    "phone" VARCHAR(40),
    "email" VARCHAR(320),
    "branch_id" UUID,
    "user_id" UUID,
    "hire_date" DATE,
    "status" "EmployeeStatus" NOT NULL DEFAULT 'ACTIVE',
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "deleted_at" TIMESTAMPTZ(6),

    CONSTRAINT "employees_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "sellers" (
    "id" UUID NOT NULL,
    "code" VARCHAR(30) NOT NULL,
    "user_id" UUID NOT NULL,
    "employee_id" UUID,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "sellers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "seller_branches" (
    "seller_id" UUID NOT NULL,
    "branch_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "seller_branches_pkey" PRIMARY KEY ("seller_id","branch_id")
);

-- CreateTable
CREATE TABLE "customers" (
    "id" UUID NOT NULL,
    "type" "CustomerType" NOT NULL DEFAULT 'COMPANY',
    "legal_name" VARCHAR(200) NOT NULL,
    "trade_name" VARCHAR(200),
    "tax_id" VARCHAR(40),
    "document_type" VARCHAR(30),
    "document_number" VARCHAR(60),
    "phone" VARCHAR(40),
    "email" VARCHAR(320),
    "address" VARCHAR(300),
    "status" "PartyStatus" NOT NULL DEFAULT 'ACTIVE',
    "notes" TEXT,
    "created_by_user_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "deleted_at" TIMESTAMPTZ(6),

    CONSTRAINT "customers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "customer_contacts" (
    "id" UUID NOT NULL,
    "customer_id" UUID NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "position" VARCHAR(120),
    "phone" VARCHAR(40),
    "email" VARCHAR(320),
    "is_primary" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "customer_contacts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "suppliers" (
    "id" UUID NOT NULL,
    "legal_name" VARCHAR(200) NOT NULL,
    "tax_id" VARCHAR(40),
    "country" VARCHAR(80),
    "address" VARCHAR(300),
    "phone" VARCHAR(40),
    "email" VARCHAR(320),
    "website" VARCHAR(200),
    "status" "PartyStatus" NOT NULL DEFAULT 'ACTIVE',
    "notes" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "deleted_at" TIMESTAMPTZ(6),

    CONSTRAINT "suppliers_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "supplier_contacts" (
    "id" UUID NOT NULL,
    "supplier_id" UUID NOT NULL,
    "name" VARCHAR(160) NOT NULL,
    "position" VARCHAR(120),
    "phone" VARCHAR(40),
    "email" VARCHAR(320),
    "is_primary" BOOLEAN NOT NULL DEFAULT false,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "supplier_contacts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "system_settings" (
    "key" VARCHAR(120) NOT NULL,
    "value" JSONB NOT NULL,
    "category" VARCHAR(60) NOT NULL,
    "description" TEXT,
    "is_system" BOOLEAN NOT NULL DEFAULT false,
    "updated_by_user_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "system_settings_pkey" PRIMARY KEY ("key")
);

-- CreateIndex
CREATE UNIQUE INDEX "warehouses_code_key" ON "warehouses"("code");

-- CreateIndex
CREATE INDEX "warehouses_branch_id_is_active_idx" ON "warehouses"("branch_id", "is_active");

-- CreateIndex
CREATE INDEX "warehouses_responsible_id_idx" ON "warehouses"("responsible_id");

-- CreateIndex
CREATE INDEX "warehouses_type_idx" ON "warehouses"("type");

-- CreateIndex
CREATE UNIQUE INDEX "partners_document_number_key" ON "partners"("document_number");

-- CreateIndex
CREATE INDEX "partners_status_idx" ON "partners"("status");

-- CreateIndex
CREATE INDEX "partners_deleted_at_idx" ON "partners"("deleted_at");

-- CreateIndex
CREATE INDEX "partner_participation_history_partner_id_valid_from_idx" ON "partner_participation_history"("partner_id", "valid_from");

-- CreateIndex
CREATE INDEX "partner_participation_history_valid_to_idx" ON "partner_participation_history"("valid_to");

-- CreateIndex
CREATE UNIQUE INDEX "capital_movement_types_code_key" ON "capital_movement_types"("code");

-- CreateIndex
CREATE INDEX "capital_movement_types_is_active_idx" ON "capital_movement_types"("is_active");

-- CreateIndex
CREATE UNIQUE INDEX "capital_movements_reversal_of_id_key" ON "capital_movements"("reversal_of_id");

-- CreateIndex
CREATE INDEX "capital_movements_partner_id_status_idx" ON "capital_movements"("partner_id", "status");

-- CreateIndex
CREATE INDEX "capital_movements_movement_type_id_idx" ON "capital_movements"("movement_type_id");

-- CreateIndex
CREATE INDEX "capital_movements_movement_date_idx" ON "capital_movements"("movement_date");

-- CreateIndex
CREATE INDEX "capital_movements_status_idx" ON "capital_movements"("status");

-- CreateIndex
CREATE UNIQUE INDEX "employees_code_key" ON "employees"("code");

-- CreateIndex
CREATE UNIQUE INDEX "employees_document_number_key" ON "employees"("document_number");

-- CreateIndex
CREATE UNIQUE INDEX "employees_user_id_key" ON "employees"("user_id");

-- CreateIndex
CREATE INDEX "employees_status_idx" ON "employees"("status");

-- CreateIndex
CREATE INDEX "employees_branch_id_idx" ON "employees"("branch_id");

-- CreateIndex
CREATE INDEX "employees_deleted_at_idx" ON "employees"("deleted_at");

-- CreateIndex
CREATE UNIQUE INDEX "sellers_code_key" ON "sellers"("code");

-- CreateIndex
CREATE UNIQUE INDEX "sellers_user_id_key" ON "sellers"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "sellers_employee_id_key" ON "sellers"("employee_id");

-- CreateIndex
CREATE INDEX "sellers_is_active_idx" ON "sellers"("is_active");

-- CreateIndex
CREATE INDEX "seller_branches_branch_id_idx" ON "seller_branches"("branch_id");

-- CreateIndex
CREATE UNIQUE INDEX "customers_tax_id_key" ON "customers"("tax_id");

-- CreateIndex
CREATE INDEX "customers_status_idx" ON "customers"("status");

-- CreateIndex
CREATE INDEX "customers_legal_name_idx" ON "customers"("legal_name");

-- CreateIndex
CREATE INDEX "customers_deleted_at_idx" ON "customers"("deleted_at");

-- CreateIndex
CREATE INDEX "customer_contacts_customer_id_idx" ON "customer_contacts"("customer_id");

-- CreateIndex
CREATE UNIQUE INDEX "suppliers_tax_id_key" ON "suppliers"("tax_id");

-- CreateIndex
CREATE INDEX "suppliers_status_idx" ON "suppliers"("status");

-- CreateIndex
CREATE INDEX "suppliers_legal_name_idx" ON "suppliers"("legal_name");

-- CreateIndex
CREATE INDEX "suppliers_deleted_at_idx" ON "suppliers"("deleted_at");

-- CreateIndex
CREATE INDEX "supplier_contacts_supplier_id_idx" ON "supplier_contacts"("supplier_id");

-- CreateIndex
CREATE INDEX "system_settings_category_idx" ON "system_settings"("category");

-- CreateIndex
CREATE INDEX "users_default_branch_id_idx" ON "users"("default_branch_id");

-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "users_default_branch_id_fkey" FOREIGN KEY ("default_branch_id") REFERENCES "branches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "warehouses" ADD CONSTRAINT "warehouses_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "warehouses" ADD CONSTRAINT "warehouses_responsible_id_fkey" FOREIGN KEY ("responsible_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "partner_participation_history" ADD CONSTRAINT "partner_participation_history_partner_id_fkey" FOREIGN KEY ("partner_id") REFERENCES "partners"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "partner_participation_history" ADD CONSTRAINT "partner_participation_history_approved_by_user_id_fkey" FOREIGN KEY ("approved_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "capital_movements" ADD CONSTRAINT "capital_movements_partner_id_fkey" FOREIGN KEY ("partner_id") REFERENCES "partners"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "capital_movements" ADD CONSTRAINT "capital_movements_movement_type_id_fkey" FOREIGN KEY ("movement_type_id") REFERENCES "capital_movement_types"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "capital_movements" ADD CONSTRAINT "capital_movements_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "capital_movements" ADD CONSTRAINT "capital_movements_confirmed_by_user_id_fkey" FOREIGN KEY ("confirmed_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "capital_movements" ADD CONSTRAINT "capital_movements_reversal_of_id_fkey" FOREIGN KEY ("reversal_of_id") REFERENCES "capital_movements"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employees" ADD CONSTRAINT "employees_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "employees" ADD CONSTRAINT "employees_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sellers" ADD CONSTRAINT "sellers_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "sellers" ADD CONSTRAINT "sellers_employee_id_fkey" FOREIGN KEY ("employee_id") REFERENCES "employees"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "seller_branches" ADD CONSTRAINT "seller_branches_seller_id_fkey" FOREIGN KEY ("seller_id") REFERENCES "sellers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "seller_branches" ADD CONSTRAINT "seller_branches_branch_id_fkey" FOREIGN KEY ("branch_id") REFERENCES "branches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customers" ADD CONSTRAINT "customers_created_by_user_id_fkey" FOREIGN KEY ("created_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "customer_contacts" ADD CONSTRAINT "customer_contacts_customer_id_fkey" FOREIGN KEY ("customer_id") REFERENCES "customers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "supplier_contacts" ADD CONSTRAINT "supplier_contacts_supplier_id_fkey" FOREIGN KEY ("supplier_id") REFERENCES "suppliers"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "system_settings" ADD CONSTRAINT "system_settings_updated_by_user_id_fkey" FOREIGN KEY ("updated_by_user_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;


-- ============================================================================
-- Restricciones de integridad de Fase 2
-- ============================================================================

-- Un solo almacén por defecto por sucursal (DP-31, valor seguro: sin implícitos).
CREATE UNIQUE INDEX "warehouses_one_default_per_branch"
  ON "warehouses" ("branch_id")
  WHERE "is_default" = true AND "branch_id" IS NOT NULL;

-- Las ubicaciones de sistema (p. ej. TRANSIT) no permiten operaciones directas.
ALTER TABLE "warehouses"
  ADD CONSTRAINT "warehouses_system_no_operations_check"
  CHECK (NOT "is_system" OR "allow_operations" = false);

-- Un almacén TRANSIT debe ser de sistema y no pertenecer a una sucursal.
ALTER TABLE "warehouses"
  ADD CONSTRAINT "warehouses_transit_check"
  CHECK ("type" <> 'TRANSIT' OR ("is_system" = true AND "branch_id" IS NULL));

-- Importes de capital positivos y moneda ISO de tres letras.
ALTER TABLE "capital_movements"
  ADD CONSTRAINT "capital_movements_amount_positive_check" CHECK ("amount" > 0);

ALTER TABLE "capital_movements"
  ADD CONSTRAINT "capital_movements_currency_check" CHECK ("currency" = upper("currency") AND "currency" ~ '^[A-Z]{3}$');

ALTER TABLE "capital_movements"
  ADD CONSTRAINT "capital_movements_not_self_reversal_check"
  CHECK ("reversal_of_id" IS NULL OR "reversal_of_id" <> "id");

-- Participación entre 0 y 100 y periodos coherentes.
ALTER TABLE "partner_participation_history"
  ADD CONSTRAINT "partner_participation_pct_check"
  CHECK ("participation_pct" >= 0 AND "participation_pct" <= 100);

ALTER TABLE "partner_participation_history"
  ADD CONSTRAINT "partner_participation_period_check"
  CHECK ("valid_to" IS NULL OR "valid_to" >= "valid_from");

-- Un único periodo abierto (vigente) por socio.
CREATE UNIQUE INDEX "partner_participation_one_open_per_partner"
  ON "partner_participation_history" ("partner_id")
  WHERE "valid_to" IS NULL;

-- Sin solapamiento de periodos de participación por socio (BR-029).
CREATE OR REPLACE FUNCTION "prevent_participation_overlap"()
RETURNS trigger AS $$
BEGIN
  IF EXISTS (
    SELECT 1
      FROM "partner_participation_history" existing
     WHERE existing."partner_id" = NEW."partner_id"
       AND existing."id" <> NEW."id"
       AND daterange(
             existing."valid_from",
             COALESCE(existing."valid_to", 'infinity'::date),
             '[]'
           ) && daterange(
             NEW."valid_from",
             COALESCE(NEW."valid_to", 'infinity'::date),
             '[]'
           )
  ) THEN
    RAISE EXCEPTION 'Los periodos de participación del socio no pueden solaparse'
      USING ERRCODE = 'exclusion_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "partner_participation_no_overlap"
  BEFORE INSERT OR UPDATE ON "partner_participation_history"
  FOR EACH ROW EXECUTE FUNCTION "prevent_participation_overlap"();

-- Los movimientos de capital confirmados son inmutables (BR-024).
CREATE OR REPLACE FUNCTION "prevent_confirmed_capital_mutation"()
RETURNS trigger AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN
    IF OLD."status" = 'CONFIRMED' THEN
      RAISE EXCEPTION 'Los movimientos de capital confirmados no se eliminan'
        USING ERRCODE = 'restrict_violation';
    END IF;
    RETURN OLD;
  END IF;

  IF OLD."status" = 'CONFIRMED' AND (
       NEW."partner_id" <> OLD."partner_id"
    OR NEW."movement_type_id" <> OLD."movement_type_id"
    OR NEW."direction" <> OLD."direction"
    OR NEW."amount" <> OLD."amount"
    OR NEW."currency" <> OLD."currency"
    OR NEW."movement_date" <> OLD."movement_date"
    OR NEW."description" <> OLD."description"
    OR NEW."created_by_user_id" <> OLD."created_by_user_id"
    OR NEW."confirmed_by_user_id" IS DISTINCT FROM OLD."confirmed_by_user_id"
    OR NEW."confirmed_at" IS DISTINCT FROM OLD."confirmed_at"
    OR NEW."reversal_of_id" IS DISTINCT FROM OLD."reversal_of_id"
  ) THEN
    RAISE EXCEPTION 'Los movimientos de capital confirmados son inmutables; use un reverso'
      USING ERRCODE = 'restrict_violation';
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER "capital_movements_confirmed_immutable"
  BEFORE UPDATE OR DELETE ON "capital_movements"
  FOR EACH ROW EXECUTE FUNCTION "prevent_confirmed_capital_mutation"();

-- Un solo contacto principal por cliente y proveedor.
CREATE UNIQUE INDEX "customer_contacts_one_primary"
  ON "customer_contacts" ("customer_id")
  WHERE "is_primary" = true;

CREATE UNIQUE INDEX "supplier_contacts_one_primary"
  ON "supplier_contacts" ("supplier_id")
  WHERE "is_primary" = true;
