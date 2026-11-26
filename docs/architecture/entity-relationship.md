# Modelo Entidad-Relación

**EUMAQUIMIN ERP — Arquitectura v1.2 — Fase 0 (Revisión definitiva)**
**Fecha de revisión:** 2026-11-24
**Convenciones y tipos:** [database-architecture.md](database-architecture.md)
**Estrategia de inventario:** [inventory-design.md](inventory-design.md)
**Decisiones pendientes:** [decisions-pending.md](decisions-pending.md) · [decision-log](../decisions/decision-log.md)

El modelo se presenta por dominios. Las correcciones de la revisión v1.1 están marcadas con **〔v1.1〕**.

---

## 1. Resumen de dominios

| # | Dominio | Entidades principales |
|---|---|---|
| A | Seguridad y organización | `users`, `roles`, `permissions`, `sessions`, `user_branch_access`, `branches`, `warehouses`, `system_settings`, `idempotency_keys` |
| B | Socios y capital | `partners`, `partner_participation_history`, `capital_movements`, `capital_movement_types` |
| C | Terceros | `customers`, `customer_contacts`, `suppliers`, `supplier_contacts` |
| D | Catálogo e identificación | `categories`, `brands`, `units_of_measure`, `products`, `product_variants`, `product_units`, `barcodes`, `product_price_history` |
| E | Inventario | `inventory_balances`, `inventory_movements`, `inventory_reservations`, `transfers`, `transfer_items`, `inventory_adjustments`, `inventory_adjustment_items`, `stock_counts`, `stock_count_items` |
| F | Compras | `purchase_requests`, `purchase_request_items`, `purchase_orders`, `purchase_order_items`, `purchase_receipts`, `purchase_receipt_items` |
| G | Cotizaciones, ventas y devoluciones | `quotations`, `quotation_items`, `sales`, `sale_items`, `sale_deliveries`, `sale_delivery_items`, `sale_payments`, `sale_attribution_history`, `sales_returns`, `sales_return_items`, `supplier_returns`, `supplier_return_items`, `payment_methods` |
| H | Comisiones | `commission_concepts`, `commission_rules`, `commissions`, `commission_settlements`, `commission_settlement_items`, `commission_adjustments` |
| I | Fabricación | `bill_of_materials`, `bom_items`, `manufacturing_orders`, `manufacturing_order_materials`, `manufacturing_order_outputs` |
| J | Documentos y archivos | `stored_files`, `document_templates`, `generated_documents`, `entity_files` |
| K | Auditoría y soporte | `audit_logs`, `notifications`, `document_sequences`, `outbox_events` |

---

## 2. Dominio A — Seguridad y organización

```mermaid
erDiagram
    USERS ||--o{ SESSIONS : tiene
    USERS ||--o{ PASSWORD_RESET_TOKENS : solicita
    USERS }o--o{ ROLES : user_roles
    ROLES }o--o{ PERMISSIONS : role_permissions
    USERS }o--o{ BRANCHES : user_branch_access
    BRANCHES ||--o{ WAREHOUSES : contiene
    USERS ||--o{ IDEMPOTENCY_KEYS : ejecuta
    USERS ||--o{ AUDIT_LOGS : genera
    USERS ||--o{ NOTIFICATIONS : recibe

    USERS {
        uuid id PK
        citext email UK
        string password_hash
        string first_name
        string last_name
        enum status
        boolean must_change_password
        int failed_login_attempts
        timestamptz locked_until
        string theme_preference
        uuid default_branch_id FK
        timestamptz last_login_at
        timestamptz created_at
        timestamptz updated_at
        timestamptz deleted_at
    }
    ROLES {
        uuid id PK
        string code UK
        string name
        string description
        boolean is_system
        enum status
    }
    PERMISSIONS {
        uuid id PK
        string code UK
        string module
        string resource
        string action
        string description
    }
    SESSIONS {
        uuid id PK
        uuid user_id FK
        string refresh_token_hash UK
        uuid family_id
        string ip_address
        string user_agent
        timestamptz expires_at
        timestamptz revoked_at
        uuid replaced_by_id FK
        timestamptz created_at
    }
    BRANCHES {
        uuid id PK
        string code UK
        string name
        string address
        string phone
        uuid manager_id FK
        enum status
        jsonb metadata
    }
    WAREHOUSES {
        uuid id PK
        string code UK
        string name
        enum type
        uuid branch_id FK
        string address
        uuid responsible_id FK
        enum status
        boolean is_default
        boolean is_system
        boolean allow_operations
    }
    USER_BRANCH_ACCESS {
        uuid user_id FK
        uuid branch_id FK
        boolean is_default
    }
    IDEMPOTENCY_KEYS {
        uuid id PK
        string key
        uuid user_id FK
        string operation
        string endpoint
        string request_hash
        enum status
        int response_status
        jsonb response_body
        string resource_type
        uuid resource_id
        timestamptz created_at
        timestamptz expires_at
        timestamptz completed_at
    }
    SYSTEM_SETTINGS {
        string key PK
        jsonb value
        string category
        uuid updated_by FK
        timestamptz updated_at
    }
```

**Correcciones v1.1:**
- `warehouses.type` incluye `TRANSIT`; las ubicaciones de sistema tienen `is_system = true` y `allow_operations = false`.
- `idempotency_keys` reemplaza las columnas sueltas de idempotencia. UNIQUE(`user_id`, `operation`, `key`); `request_hash` detecta reutilización con contenido distinto.
- `sessions` mantiene rotación por familia y revocación; política de sesiones concurrentes en DP-44.

---

## 3. Dominio B — Socios y capital

```mermaid
erDiagram
    PARTNERS ||--o{ CAPITAL_MOVEMENTS : registra
    PARTNERS ||--o{ PARTNER_PARTICIPATION_HISTORY : vigencia
    CAPITAL_MOVEMENT_TYPES ||--o{ CAPITAL_MOVEMENTS : clasifica
    USERS ||--o{ CAPITAL_MOVEMENTS : registra
    STORED_FILES ||--o{ CAPITAL_MOVEMENTS : respalda
    STORED_FILES ||--o{ PARTNER_PARTICIPATION_HISTORY : respalda

    PARTNERS {
        uuid id PK
        string full_name
        string document_type
        string document_number UK
        string email
        string phone
        date joined_at
        numeric committed_capital
        enum status
        text notes
        timestamptz created_at
        timestamptz updated_at
        timestamptz deleted_at
    }
    PARTNER_PARTICIPATION_HISTORY {
        uuid id PK
        uuid partner_id FK
        numeric participation_pct
        date valid_from
        date valid_to
        uuid approved_by FK
        uuid support_file_id FK
        text notes
        timestamptz created_at
    }
    CAPITAL_MOVEMENT_TYPES {
        uuid id PK
        string code UK
        string name
        enum direction
        boolean is_system
        enum status
    }
    CAPITAL_MOVEMENTS {
        uuid id PK
        uuid partner_id FK
        uuid movement_type_id FK
        numeric amount
        char currency
        date movement_date
        text description
        enum status
        uuid created_by FK
        uuid support_file_id FK
        uuid reversal_of_id FK
        timestamptz confirmed_at
        uuid confirmed_by FK
        timestamptz created_at
    }
```

**Correcciones v1.1:**
- La participación societaria deja de ser un campo mutable del socio y pasa a **historial con vigencia** (`valid_from`/`valid_to`), conservando la historia de cambios (§7 de la revisión).
- La participación vigente es la fila abierta (`valid_to IS NULL`) a la fecha de consulta.
- Se impide el solapamiento de periodos por socio (EXCLUDE con `daterange`) y se valida que la suma de participaciones vigentes sea 100 % en toda fecha efectiva (BR-020).
- `committed_capital` permanece en el socio; aportado/pendiente se calculan desde movimientos confirmados.
- El cambio de participación requiere aprobación y documento de respaldo (DP-42).

---

## 4. Dominio C — Terceros

```mermaid
erDiagram
    CUSTOMERS ||--o{ CUSTOMER_CONTACTS : tiene
    SUPPLIERS ||--o{ SUPPLIER_CONTACTS : tiene
    CUSTOMERS ||--o{ QUOTATIONS : solicita
    CUSTOMERS ||--o{ SALES : compra
    CUSTOMERS ||--o{ SALES_RETURNS : devuelve
    SUPPLIERS ||--o{ PURCHASE_ORDERS : provee
    SUPPLIERS ||--o{ SUPPLIER_RETURNS : recibe
    SUPPLIERS ||--o{ PRODUCT_UNITS : origina

    CUSTOMERS {
        uuid id PK
        enum type
        string legal_name
        string trade_name
        string tax_id UK
        string document_type
        string document_number
        string phone
        citext email
        string address
        enum status
        text notes
        uuid created_by FK
        timestamptz created_at
        timestamptz updated_at
        timestamptz deleted_at
    }
    CUSTOMER_CONTACTS {
        uuid id PK
        uuid customer_id FK
        string name
        string position
        string phone
        citext email
        boolean is_primary
    }
    SUPPLIERS {
        uuid id PK
        string legal_name
        string tax_id UK
        string country
        string address
        string phone
        citext email
        string website
        enum status
        text notes
        timestamptz created_at
        timestamptz updated_at
        timestamptz deleted_at
    }
    SUPPLIER_CONTACTS {
        uuid id PK
        uuid supplier_id FK
        string name
        string position
        string phone
        citext email
        boolean is_primary
    }
```

Sin cambios de fondo. Se añaden relaciones con devoluciones.

---

## 5. Dominio D — Catálogo e identificación

```mermaid
erDiagram
    CATEGORIES ||--o{ CATEGORIES : jerarquia
    CATEGORIES ||--o{ PRODUCTS : clasifica
    BRANDS ||--o{ PRODUCTS : fabrica
    UNITS_OF_MEASURE ||--o{ PRODUCTS : mide
    PRODUCTS ||--o{ PRODUCT_VARIANTS : tiene
    PRODUCTS ||--o{ PRODUCT_UNITS : serializa
    PRODUCT_VARIANTS ||--o{ PRODUCT_UNITS : individualiza
    PRODUCTS ||--o{ BARCODES : identifica
    PRODUCT_VARIANTS ||--o{ BARCODES : identifica
    PRODUCT_UNITS ||--o{ BARCODES : identifica
    PRODUCT_ATTRIBUTES ||--o{ PRODUCT_ATTRIBUTE_VALUES : define
    PRODUCT_VARIANTS ||--o{ PRODUCT_VARIANT_VALUES : compone
    PRODUCT_ATTRIBUTE_VALUES ||--o{ PRODUCT_VARIANT_VALUES : usada
    PRODUCTS ||--o{ PRODUCT_PRICE_HISTORY : registra
    PRODUCTS ||--o{ PRODUCT_SUPPLIERS : abastece

    PRODUCTS {
        uuid id PK
        string sku UK
        string name
        text description
        uuid category_id FK
        uuid brand_id FK
        string model
        enum product_type
        enum tracking_mode
        uuid unit_of_measure_id FK
        numeric cost_price
        numeric sale_price
        boolean is_manufactured
        enum status
        jsonb specifications
        text notes
        uuid created_by FK
        timestamptz created_at
        timestamptz updated_at
        timestamptz deleted_at
    }
    PRODUCT_VARIANTS {
        uuid id PK
        uuid product_id FK
        string sku UK
        string name
        numeric cost_price
        numeric sale_price
        enum status
        boolean is_default
    }
    PRODUCT_UNITS {
        uuid id PK
        uuid product_id FK
        uuid variant_id FK
        string serial_number
        string internal_code UK
        enum status
        numeric unit_cost
        numeric sale_price
        uuid current_warehouse_id FK
        uuid in_transit_transfer_id FK
        date received_at
        uuid supplier_id FK
        date warranty_until
        jsonb attributes
        text notes
        timestamptz created_at
        timestamptz updated_at
    }
    BARCODES {
        uuid id PK
        string value UK
        enum format
        uuid product_id FK
        uuid product_variant_id FK
        uuid product_unit_id FK
        boolean is_internal
        boolean is_primary
        enum source
        enum status
        timestamptz created_at
    }
    CATEGORIES {
        uuid id PK
        uuid parent_id FK
        string code UK
        string name
        string path
        int level
        enum status
    }
    BRANDS {
        uuid id PK
        string code UK
        string name
        string country
        enum status
    }
    UNITS_OF_MEASURE {
        uuid id PK
        string code UK
        string name
        int decimal_places
        enum status
    }
    PRODUCT_ATTRIBUTES {
        uuid id PK
        string code UK
        string name
        enum data_type
        enum status
    }
    PRODUCT_ATTRIBUTE_VALUES {
        uuid id PK
        uuid attribute_id FK
        string value
        string code
    }
    PRODUCT_VARIANT_VALUES {
        uuid variant_id FK
        uuid attribute_value_id FK
    }
    PRODUCT_PRICE_HISTORY {
        uuid id PK
        uuid product_id FK
        uuid variant_id FK
        numeric old_cost
        numeric new_cost
        numeric old_price
        numeric new_price
        uuid changed_by FK
        timestamptz changed_at
        text reason
    }
    PRODUCT_SUPPLIERS {
        uuid id PK
        uuid product_id FK
        uuid supplier_id FK
        string supplier_sku
        numeric last_cost
        timestamptz last_purchase_at
    }
```

**Correcciones v1.1:**
- `product_units.variant_id` permite **variante + serialización** sin convertir la variante en producto padre (resuelve §3.1 de la revisión).
- `product_units.in_transit_transfer_id` da representación explícita al tránsito junto con la ubicación `TRANSIT`.
- `status` de la unidad sigue la tabla de estados de [inventory-design.md](inventory-design.md) §4.
- `barcodes` mantiene destino único con CHECK e índices parciales para `is_primary`.
- SKU global único; serial único por producto.

---

## 6. Dominio E — Inventario

```mermaid
erDiagram
    PRODUCTS ||--o{ INVENTORY_BALANCES : saldo
    WAREHOUSES ||--o{ INVENTORY_BALANCES : ubica
    PRODUCTS ||--o{ INVENTORY_MOVEMENTS : mueve
    WAREHOUSES ||--o{ INVENTORY_MOVEMENTS : registra
    INVENTORY_MOVEMENTS ||--o| INVENTORY_MOVEMENTS : revierte
    TRANSFERS ||--o{ TRANSFER_ITEMS : contiene
    WAREHOUSES ||--o{ TRANSFERS : origen
    WAREHOUSES ||--o{ TRANSFERS : destino
    INVENTORY_ADJUSTMENTS ||--o{ INVENTORY_ADJUSTMENT_ITEMS : contiene
    PRODUCTS ||--o{ INVENTORY_RESERVATIONS : reserva
    STOCK_COUNTS ||--o{ STOCK_COUNT_ITEMS : contiene

    INVENTORY_BALANCES {
        uuid id PK
        uuid product_id FK
        uuid variant_id FK
        uuid warehouse_id FK
        numeric quantity_on_hand
        numeric quantity_reserved
        numeric min_stock
        numeric max_stock
        bigint last_sequence
        int version
        timestamptz updated_at
    }
    INVENTORY_MOVEMENTS {
        uuid id PK
        bigint sequence_number
        timestamptz occurred_at
        timestamptz created_at
        enum type
        uuid product_id FK
        uuid variant_id FK
        uuid product_unit_id FK
        uuid warehouse_id FK
        numeric quantity_in
        numeric quantity_out
        numeric unit_cost
        numeric balance_after
        uuid reversal_of_movement_id FK
        uuid reversal_group_id
        uuid purchase_receipt_id FK
        uuid purchase_receipt_item_id FK
        uuid sale_delivery_id FK
        uuid sale_delivery_item_id FK
        uuid transfer_id FK
        uuid transfer_item_id FK
        uuid inventory_adjustment_id FK
        uuid inventory_adjustment_item_id FK
        uuid sales_return_id FK
        uuid sales_return_item_id FK
        uuid supplier_return_id FK
        uuid supplier_return_item_id FK
        uuid manufacturing_order_id FK
        uuid manufacturing_order_item_id FK
        uuid opening_balance_batch_id FK
        uuid user_id FK
        text notes
    }
    INVENTORY_RESERVATIONS {
        uuid id PK
        uuid product_id FK
        uuid variant_id FK
        uuid product_unit_id FK
        uuid warehouse_id FK
        numeric quantity
        enum status
        string source_type
        uuid source_id
        timestamptz expires_at
        uuid created_by FK
        timestamptz created_at
        timestamptz released_at
        timestamptz resolved_at
    }
    TRANSFERS {
        uuid id PK
        string code UK
        uuid from_warehouse_id FK
        uuid to_warehouse_id FK
        enum status
        boolean has_differences
        text difference_reason
        uuid requested_by FK
        uuid shipped_by FK
        timestamptz sent_at
        uuid received_by FK
        timestamptz received_at
        timestamptz closed_at
        text notes
        timestamptz created_at
    }
    TRANSFER_ITEMS {
        uuid id PK
        uuid transfer_id FK
        uuid product_id FK
        uuid variant_id FK
        uuid product_unit_id FK
        numeric quantity_sent
        numeric quantity_received
        numeric quantity_damaged
        numeric quantity_written_off
        text notes
    }
    INVENTORY_ADJUSTMENTS {
        uuid id PK
        string code UK
        uuid warehouse_id FK
        enum status
        text reason
        uuid approved_by FK
        timestamptz applied_at
        uuid created_by FK
        timestamptz created_at
    }
    INVENTORY_ADJUSTMENT_ITEMS {
        uuid id PK
        uuid adjustment_id FK
        uuid product_id FK
        uuid variant_id FK
        uuid product_unit_id FK
        numeric quantity
        enum direction
        numeric unit_cost
        text notes
    }
    STOCK_COUNTS {
        uuid id PK
        string code UK
        uuid warehouse_id FK
        enum status
        timestamptz started_at
        timestamptz closed_at
        uuid responsible_id FK
    }
    STOCK_COUNT_ITEMS {
        uuid id PK
        uuid stock_count_id FK
        uuid product_id FK
        uuid variant_id FK
        uuid product_unit_id FK
        numeric expected_quantity
        numeric counted_quantity
        numeric difference
    }
```

**Correcciones v1.1:**
- Se elimina `quantity_in_transit` del saldo: es derivada de ubicaciones `TRANSIT` y transferencias abiertas.
- `inventory_balances` usa UNIQUE `NULLS NOT DISTINCT (product_id, variant_id, warehouse_id)` y `last_sequence` para el kardex.
- `inventory_movements` incorpora `sequence_number` y **FKs explícitas de documento origen** con CHECK de exactamente una; se elimina la referencia polimórfica débil.
- `reversal_of_movement_id` es UNIQUE: impide revertir dos veces.
- `transfer_items` distingue enviado, recibido, dañado y no recuperado.
- Se eliminan las columnas `idempotency_key` de documentos; la idempotencia es centralizada.

**Correcciones v1.2:**
- `inventory_movements` incorpora FKs de **línea** (`transfer_item_id`, `sale_delivery_item_id`, `purchase_receipt_item_id`, `inventory_adjustment_item_id`, `sales_return_item_id`, `supplier_return_item_id`, `manufacturing_order_item_id`) además de la cabecera.
- `reversal_group_id` agrupa los reversos de una operación con varios movimientos (transferencia, entrega, recepción).
- `inventory_reservations.resolved_at` registra expiración, liberación, consumo o cancelación.
- `product_units.current_warehouse_id` + trigger garantizan coherencia entre estado y ubicación; `IN_TRANSIT` exige ubicación `TRANSIT`.
- `TRANSIT` es una fila de sistema en `warehouses`, no una tabla paralela.

---

## 7. Dominio F — Compras

```mermaid
erDiagram
    PURCHASE_REQUESTS ||--o{ PURCHASE_REQUEST_ITEMS : contiene
    PURCHASE_REQUESTS ||--o{ PURCHASE_ORDERS : origina
    PURCHASE_ORDERS ||--o{ PURCHASE_ORDER_ITEMS : contiene
    PURCHASE_ORDERS ||--o{ PURCHASE_RECEIPTS : recibe
    PURCHASE_RECEIPTS ||--o{ PURCHASE_RECEIPT_ITEMS : contiene
    PURCHASE_ORDER_ITEMS ||--o{ PURCHASE_RECEIPT_ITEMS : recibe

    PURCHASE_REQUESTS {
        uuid id PK
        string code UK
        uuid branch_id FK
        uuid requested_by FK
        enum status
        date required_date
        text justification
        uuid approved_by FK
        timestamptz approved_at
        timestamptz created_at
    }
    PURCHASE_REQUEST_ITEMS {
        uuid id PK
        uuid request_id FK
        uuid product_id FK
        uuid variant_id FK
        numeric quantity
        text notes
    }
    PURCHASE_ORDERS {
        uuid id PK
        string code UK
        uuid supplier_id FK
        uuid branch_id FK
        uuid destination_warehouse_id FK
        uuid purchase_request_id FK
        char currency
        enum status
        numeric subtotal
        numeric discount_total
        numeric tax_total
        numeric total
        date expected_date
        uuid approved_by FK
        timestamptz approved_at
        text notes
        uuid created_by FK
        timestamptz created_at
        timestamptz updated_at
    }
    PURCHASE_ORDER_ITEMS {
        uuid id PK
        uuid purchase_order_id FK
        uuid product_id FK
        uuid variant_id FK
        string description
        numeric quantity
        numeric quantity_received
        numeric unit_cost
        numeric discount_amount
        numeric tax_rate
        numeric tax_amount
        numeric line_total
    }
    PURCHASE_RECEIPTS {
        uuid id PK
        string code UK
        uuid purchase_order_id FK
        uuid warehouse_id FK
        enum status
        uuid received_by FK
        timestamptz received_at
        text notes
        timestamptz created_at
    }
    PURCHASE_RECEIPT_ITEMS {
        uuid id PK
        uuid receipt_id FK
        uuid purchase_order_item_id FK
        uuid product_id FK
        uuid variant_id FK
        numeric quantity_received
        numeric unit_cost
        jsonb serial_numbers
    }
```

**Correcciones v1.1:** idempotencia centralizada; la aprobación exige usuario distinto del creador por defecto (segregación de funciones, DP-46). La recepción crea unidades serializadas con `variant_id` cuando aplique.

---

## 8. Dominio G — Cotizaciones, ventas, entregas y devoluciones

```mermaid
erDiagram
    CUSTOMERS ||--o{ QUOTATIONS : solicita
    QUOTATIONS ||--o{ QUOTATION_ITEMS : contiene
    QUOTATIONS ||--o| SALES : convierte
    SALES ||--o{ SALE_ITEMS : contiene
    SALES ||--o{ SALE_DELIVERIES : entrega
    SALE_DELIVERIES ||--o{ SALE_DELIVERY_ITEMS : contiene
    SALE_ITEMS ||--o{ SALE_DELIVERY_ITEMS : despacha
    SALES ||--o{ SALE_PAYMENTS : paga
    SALES ||--o{ SALE_ATTRIBUTION_HISTORY : reatribuye
    SALES ||--o{ SALES_RETURNS : devuelve
    SALES_RETURNS ||--o{ SALES_RETURN_ITEMS : contiene
    SUPPLIERS ||--o{ SUPPLIER_RETURNS : recibe
    SUPPLIER_RETURNS ||--o{ SUPPLIER_RETURN_ITEMS : contiene
    SELLERS ||--o{ SALES : atribuye
    USERS ||--o{ SALES : crea
    PAYMENT_METHODS ||--o{ SALE_PAYMENTS : clasifica

    QUOTATIONS {
        uuid id PK
        string code UK
        uuid customer_id FK
        uuid branch_id FK
        uuid seller_id FK
        uuid created_by FK
        enum status
        date valid_until
        char currency
        numeric subtotal
        numeric discount_total
        numeric tax_total
        numeric total
        text notes
        timestamptz sent_at
        timestamptz decided_at
        timestamptz created_at
        timestamptz updated_at
    }
    QUOTATION_ITEMS {
        uuid id PK
        uuid quotation_id FK
        uuid product_id FK
        uuid variant_id FK
        uuid product_unit_id FK
        string description_snapshot
        numeric quantity
        numeric unit_price
        numeric discount_amount
        numeric tax_rate
        numeric tax_amount
        numeric line_total
    }
    SALES {
        uuid id PK
        string code UK
        uuid customer_id FK
        uuid branch_id FK
        uuid dispatch_warehouse_id FK
        uuid seller_id FK
        uuid created_by FK
        uuid quotation_id FK, UK
        enum status
        enum delivery_status
        enum payment_status
        char currency
        numeric subtotal
        numeric discount_total
        numeric tax_total
        numeric total
        numeric paid_total
        numeric refunded_total
        text notes
        timestamptz confirmed_at
        uuid confirmed_by FK
        timestamptz cancelled_at
        uuid cancelled_by FK
        text cancel_reason
        timestamptz created_at
        timestamptz updated_at
    }
    SALE_ITEMS {
        uuid id PK
        uuid sale_id FK
        uuid product_id FK
        uuid variant_id FK
        uuid product_unit_id FK
        string description_snapshot
        string sku_snapshot
        numeric quantity
        numeric quantity_delivered
        numeric quantity_returned
        numeric unit_price
        numeric discount_amount
        numeric tax_rate
        numeric tax_amount
        numeric line_total
        numeric unit_cost_snapshot
        numeric line_cost_snapshot
    }
    SALE_DELIVERIES {
        uuid id PK
        string code UK
        uuid sale_id FK
        uuid warehouse_id FK
        enum status
        uuid delivered_by FK
        timestamptz delivered_at
        string receiver_name
        string receiver_document
        text notes
        timestamptz created_at
    }
    SALE_DELIVERY_ITEMS {
        uuid id PK
        uuid delivery_id FK
        uuid sale_item_id FK
        uuid product_unit_id FK
        numeric quantity_delivered
        text notes
    }
    SALE_PAYMENTS {
        uuid id PK
        uuid sale_id FK
        uuid payment_method_id FK
        numeric amount
        string reference
        enum status
        timestamptz paid_at
        uuid created_by FK
        timestamptz created_at
    }
    SALE_ATTRIBUTION_HISTORY {
        uuid id PK
        uuid sale_id FK
        uuid from_seller_id FK
        uuid to_seller_id FK
        uuid changed_by FK
        text reason
        timestamptz created_at
    }
    SALES_RETURNS {
        uuid id PK
        string code UK
        uuid sale_id FK
        uuid warehouse_id FK
        enum status
        text reason
        uuid received_by FK
        timestamptz received_at
        uuid inspected_by FK
        timestamptz inspected_at
        text notes
        timestamptz created_at
    }
    SALES_RETURN_ITEMS {
        uuid id PK
        uuid return_id FK
        uuid sale_item_id FK
        uuid product_unit_id FK
        numeric quantity
        enum disposition
        text inspection_notes
    }
    SUPPLIER_RETURNS {
        uuid id PK
        string code UK
        uuid supplier_id FK
        uuid warehouse_id FK
        enum status
        text reason
        uuid approved_by FK
        uuid shipped_by FK
        timestamptz shipped_at
        timestamptz created_at
    }
    SUPPLIER_RETURN_ITEMS {
        uuid id PK
        uuid return_id FK
        uuid product_id FK
        uuid variant_id FK
        uuid product_unit_id FK
        numeric quantity
        numeric unit_cost
    }
    PAYMENT_METHODS {
        uuid id PK
        string code UK
        string name
        boolean requires_reference
        enum status
    }
```

**Correcciones v1.1 (§4.1 y §3.6 de la revisión):**
- **Venta, pago y entrega son hechos separados.** La venta confirmada no mueve inventario ni implica pago.
- `sale_deliveries` genera la salida de inventario (`SALE_EXIT`) al confirmarse; admite entregas parciales.
- `delivery_status` y `payment_status` son estados independientes del estado comercial.
- Devolución de cliente (`sales_returns`) exige recepción física e inspección antes de reingresar stock.
- Devolución a proveedor (`supplier_returns`) genera salida física confirmada.
- Anulación después de entrega bloqueada; se usa devolución (DP-39).
- Snapshots de línea conservan descripción, SKU y costo para documentos e insumos de comisión (Fase 6).

---

## 9. Dominio H — Comisiones

```mermaid
erDiagram
    COMMISSION_CONCEPTS ||--o{ COMMISSION_RULES : define
    SELLERS ||--o{ COMMISSION_RULES : aplica
    SELLERS ||--o{ COMMISSIONS : genera
    SALES ||--o{ COMMISSIONS : origina
    SALE_ITEMS ||--o{ COMMISSIONS : calcula
    COMMISSION_RULES ||--o{ COMMISSIONS : sustenta
    SELLERS ||--o{ COMMISSION_SETTLEMENTS : liquida
    COMMISSION_SETTLEMENTS ||--o{ COMMISSION_SETTLEMENT_ITEMS : agrupa
    COMMISSIONS ||--o| COMMISSION_SETTLEMENT_ITEMS : incluye
    COMMISSIONS ||--o{ COMMISSION_ADJUSTMENTS : ajusta

    COMMISSION_CONCEPTS {
        uuid id PK
        string code UK
        string name
        enum base_type
        enum calculation_type
        enum status
    }
    COMMISSION_RULES {
        uuid id PK
        string name
        uuid concept_id FK
        uuid seller_id FK
        uuid product_id FK
        uuid category_id FK
        uuid branch_id FK
        enum operation_type
        enum calculation_type
        enum calculation_base
        numeric value
        int priority
        date valid_from
        date valid_to
        enum status
        uuid created_by FK
        timestamptz created_at
    }
    COMMISSIONS {
        uuid id PK
        uuid sale_id FK
        uuid sale_item_id FK
        uuid seller_id FK
        uuid rule_id FK
        uuid concept_id FK
        jsonb rule_snapshot
        numeric base_amount
        enum base_type
        numeric rate
        numeric amount
        enum status
        timestamptz generated_at
        uuid approved_by FK
        timestamptz approved_at
    }
    COMMISSION_SETTLEMENTS {
        uuid id PK
        string code UK
        uuid seller_id FK
        enum settlement_type
        date period_start
        date period_end
        enum status
        numeric total_amount
        uuid approved_by FK
        timestamptz approved_at
        timestamptz paid_at
        uuid paid_by FK
        text notes
        timestamptz created_at
    }
    COMMISSION_SETTLEMENT_ITEMS {
        uuid id PK
        uuid settlement_id FK
        uuid commission_id FK
        numeric amount
    }
    COMMISSION_ADJUSTMENTS {
        uuid id PK
        uuid commission_id FK
        uuid sale_id FK
        uuid seller_id FK
        numeric amount
        text reason
        enum status
        uuid created_by FK
        uuid settlement_id FK
        timestamptz created_at
    }
```

**Correcciones v1.1 (§4.2 y §4.3):**
- `commission_concepts` permite **varios conceptos de comisión sobre una misma línea** (p. ej. comisión base + bono), evitando la restricción única rígida.
- Unicidad de comisión: UNIQUE(`sale_item_id`, `rule_id`, `seller_id`) solo para estados vigentes; permite múltiples reglas/conceptos distintos.
- Liquidaciones: `settlement_type` (`REGULAR`, `EXTRAORDINARY`, `ADJUSTMENT`) y UNIQUE(`seller_id`, `period_start`, `period_end`, `settlement_type`). No se asume una liquidación por periodo ni periodicidad mensual.
- La generación definitiva de comisiones pertenece a **Fase 6**; Fase 5 solo deja los datos y snapshots necesarios.

---

## 10. Dominio I — Fabricación (modelo propuesto, no implementado)

```mermaid
erDiagram
    PRODUCTS ||--o{ BILL_OF_MATERIALS : define
    BILL_OF_MATERIALS ||--o{ BOM_ITEMS : compone
    PRODUCTS ||--o{ MANUFACTURING_ORDERS : produce
    MANUFACTURING_ORDERS ||--o{ MANUFACTURING_ORDER_MATERIALS : consume
    MANUFACTURING_ORDERS ||--o{ MANUFACTURING_ORDER_OUTPUTS : genera

    BILL_OF_MATERIALS {
        uuid id PK
        uuid product_id FK
        uuid variant_id FK
        string version
        enum status
        date effective_from
        date effective_to
        numeric standard_cost
        timestamptz created_at
    }
    BOM_ITEMS {
        uuid id PK
        uuid bom_id FK
        uuid component_product_id FK
        uuid component_variant_id FK
        numeric quantity
        uuid unit_of_measure_id FK
        numeric scrap_pct
    }
    MANUFACTURING_ORDERS {
        uuid id PK
        string code UK
        uuid product_id FK
        uuid variant_id FK
        uuid bom_id FK
        numeric quantity_planned
        numeric quantity_produced
        numeric quantity_scrap
        uuid materials_warehouse_id FK
        uuid wip_warehouse_id FK
        uuid target_warehouse_id FK
        enum status
        uuid responsible_id FK
        timestamptz planned_start
        timestamptz started_at
        timestamptz finished_at
        text notes
        timestamptz created_at
    }
    MANUFACTURING_ORDER_MATERIALS {
        uuid id PK
        uuid order_id FK
        uuid product_id FK
        uuid variant_id FK
        numeric quantity_planned
        numeric quantity_issued
        numeric quantity_consumed
        numeric quantity_returned
        numeric quantity_scrap
        numeric unit_cost
    }
    MANUFACTURING_ORDER_OUTPUTS {
        uuid id PK
        uuid order_id FK
        uuid product_id FK
        numeric quantity_produced
        numeric quantity_scrap
        numeric quantity_rework
        numeric unit_cost
        jsonb serial_numbers
    }
```

**Correcciones v1.1 (§5):**
- BOM versionada y con vigencia.
- Orden con almacén de materiales, **almacén de producto en proceso (WIP/taller)** y almacén destino.
- Materiales distinguen planificado, entregado, consumido, devuelto y merma.
- Salidas distinguen producido, merma, desperdicio y reproceso.
- Todo movimiento de fabricación referencia `manufacturing_order_id`.
- Tipos de movimiento: `MANUFACTURING_CONSUMPTION`, `MANUFACTURING_ENTRY`, `MANUFACTURING_SCRAP`.
- Costeo y reglas contables: **DP-09**. Alcance en piloto: **DP-41**.

---

## 11. Dominio J — Documentos y archivos

```mermaid
erDiagram
    STORED_FILES ||--o{ ENTITY_FILES : adjunta
    DOCUMENT_TEMPLATES ||--o{ GENERATED_DOCUMENTS : genera
    STORED_FILES ||--o| GENERATED_DOCUMENTS : almacena
    USERS ||--o{ STORED_FILES : sube

    STORED_FILES {
        uuid id PK
        string storage_provider
        string storage_key UK
        string original_name
        string mime_type
        bigint size_bytes
        string checksum
        string category
        uuid uploaded_by FK
        boolean is_private
        timestamptz created_at
    }
    DOCUMENT_TEMPLATES {
        uuid id PK
        string code UK
        string name
        enum document_type
        enum format
        enum orientation
        text template_html
        boolean is_active
        timestamptz updated_at
    }
    GENERATED_DOCUMENTS {
        uuid id PK
        uuid template_id FK
        string document_type
        string entity_type
        uuid entity_id
        uuid file_id FK
        jsonb data_snapshot
        string checksum
        uuid generated_by FK
        timestamptz generated_at
    }
    ENTITY_FILES {
        uuid id PK
        uuid file_id FK
        string entity_type
        uuid entity_id
        string category
        uuid linked_by FK
        timestamptz created_at
    }
```

**Corrección v1.1:** la descarga de documentos financieros exige permiso y auditoría; los campos financieros del snapshot se redactan para usuarios sin `view_financial`.

---

## 12. Dominio K — Auditoría y soporte

```mermaid
erDiagram
    USERS ||--o{ AUDIT_LOGS : actor
    USERS ||--o{ NOTIFICATIONS : destinatario
    DOCUMENT_SEQUENCES }o--|| BRANCHES : numera

    AUDIT_LOGS {
        uuid id PK
        uuid actor_user_id FK
        string action
        string entity_type
        uuid entity_id
        jsonb before_data
        jsonb after_data
        string ip_address
        string user_agent
        string trace_id
        jsonb metadata
        timestamptz created_at
    }
    NOTIFICATIONS {
        uuid id PK
        uuid user_id FK
        string type
        string title
        text body
        string entity_type
        uuid entity_id
        timestamptz read_at
        timestamptz created_at
    }
    DOCUMENT_SEQUENCES {
        uuid id PK
        string document_type
        uuid branch_id FK
        string prefix
        int year
        bigint next_number
        int padding
    }
    OUTBOX_EVENTS {
        uuid id PK
        string type
        jsonb payload
        timestamptz created_at
        timestamptz published_at
    }
```

**Corrección v1.1:** `audit_logs.before_data/after_data` aplican redacción de campos financieros cuando el consultante no tiene `view_financial`; la auditoría no otorga acceso financiero implícito.

---

## 13. Relaciones entre dominios

```mermaid
flowchart LR
    A[Seguridad y organización] --> B[Socios y capital]
    A --> C[Terceros]
    A --> D[Catálogo]
    D --> E[Inventario]
    C --> F[Compras]
    C --> G[Ventas y devoluciones]
    F --> E
    E --> G
    G --> H[Comisiones]
    D --> I[Fabricación]
    I --> E
    A --> J[Documentos]
    F --> J
    G --> J
    E --> J
    B --> J
    A --> K[Auditoría]
    F --> K
    G --> K
    E --> K
```

---

## 14. Decisiones de modelado (v1.1)

| # | Decisión | Motivo |
|---|---|---|
| M-01 | Saldo mantenido + ledger inmutable | Rendimiento de consulta con historia auditable |
| M-02 | `product_units` como fuente de verdad serializada; balances como proyección | Evita dos verdades y doble descuento |
| M-03 | Variantes con atributos relacionales y `variant_id` en unidades | Permite variante + serial sin duplicar producto |
| M-04 | `barcodes` polimórfico con CHECK de destino único | Resolución simple y sin ambigüedad |
| M-05 | Snapshots en líneas de venta/cotización | Documentos históricos correctos |
| M-06 | Comisiones por línea con conceptos múltiples | Reglas por producto/categoría y bonos |
| M-07 | Una empresa, N sucursales (no multi-tenant) | Alcance del proyecto |
| M-08 | Auditoría particionada con redacción financiera | Consultable y segura |
| M-09 | FKs explícitas de documento origen en movimientos | Integridad referencial real |
| M-10 | UNIQUE `NULLS NOT DISTINCT` para saldos | Correcta unicidad con `variant_id` nulo |
| M-11 | Ubicación `TRANSIT` para unidades en tránsito | Ubicación inequívoca y conservación del stock |
| M-12 | Entrega separada de venta y pago | Evita stock ficticio y estados ambiguos |
| M-13 | Historial de participación de socios con vigencia | Trazabilidad de cambios societarios |
| M-14 | Idempotencia centralizada | Cubre todas las operaciones críticas |
| M-15 | `TRANSIT` como ubicación de sistema en `warehouses` | Una sola FK de ubicación y total físico conservado |
| M-16 | FKs de línea en movimientos de inventario | Trazabilidad por línea y prevención de duplicados |
| M-17 | Resolución transaccional de reservas vencidas con reloj de BD | Evita bloqueo por job pendiente y mantiene el índice único |
| M-18 | `reversal_group_id` para reversiones conjuntas | Transferencias y entregas se compensan completas |
