# Diseño de Inventario

**EUMAQUIMIN ERP — Arquitectura v1.2 — Fase 0 (Revisión definitiva)**
**Fecha de revisión:** 2026-11-24
**Base:** §10, §11, §12, §13, §15, §23 del requerimiento original y §3 de la revisión correctiva
**Correcciones v1.2:** reserva serializada vencida, reloj de base de datos, unicidad de reservas activas, cierre de transferencias, coherencia estado/ubicación, trazabilidad por línea, secuencia de kardex y límites de Prisma.
**Documentos relacionados:** [entity-relationship](entity-relationship.md) · [database](database-architecture.md) · [business-rules](business-rules.md) · [modules](modules.md)

---

## 1. Objetivo y principio rector

Controlar existencias por producto, variante, unidad serializada y ubicación, con historia inmutable, disponibilidad inequívoca, reservas consistentes, transferencias trazables y cero sobreventa.

**Principio rector (corrección v1.1):** cada modalidad tiene **una sola fuente de verdad** y una **sola fórmula de disponibilidad**. No se combinan ambas fuentes ni se descuenta dos veces lo reservado.

| Modalidad | Fuente de verdad | `inventory_balances` |
|---|---|---|
| `SERIALIZED` | `product_units` (cada unidad física) | Proyección reconciliable (conteo por estado/almacén) |
| `QUANTITY` | `inventory_balances.quantity_on_hand` + kardex | Fuente de verdad de la cantidad |
| `VARIANT` | `inventory_balances` por variante + kardex | Fuente de verdad de la cantidad por variante |

La proyección de saldos para serializados **nunca** es una segunda verdad: se recalcula desde `product_units` y se compara en el job de reconciliación.

---

## 2. Modalidades de control

| Modalidad | Unidad de control | Individualización | Stock comercial |
|---|---|---|---|
| `SERIALIZED` | Unidad física (`product_units`) | `serial_number` único por producto | Unidades en estado `AVAILABLE` |
| `QUANTITY` | Producto en almacén | No | `on_hand − reservas activas` |
| `VARIANT` | Variante en almacén | No (por variante) | `on_hand − reservas activas` |

### 2.1 Reglas de modalidad

- La modalidad se define al crear el producto y **no cambia** si existen movimientos o unidades; el cambio exige un procedimiento formal de migración de inventario aprobado y auditado.
- Una variante **no** se convierte en producto padre para poder serializarse. El modelo admite que una unidad física referencie una variante (`product_units.variant_id`), de modo que una bota por talla/color o una máquina con variante pueda además individualizarse. La decisión de qué productos requieren serial + variante es **DP-30**.
- Un producto fabricado puede ser `QUANTITY` o `SERIALIZED`; su código interno no requiere código de barras comercial.

---

## 3. Disponibilidad: regla única e inequívoca

### 3.1 Definiciones

| Concepto | Definición |
|---|---|
| `quantity_on_hand` | Existencia física registrada en el almacén |
| `quantity_reserved` | Cantidad comprometida por reservas `ACTIVE` **no vencidas** |
| `quantity_in_transit` | **Derivada**: existencia en ubicaciones `TRANSIT` atribuible a transferencias abiertas. No se almacena en el saldo operativo |
| `quantity_available` | Disponibilidad comercial, calculada según modalidad |

### 3.2 Fórmulas

**Productos `QUANTITY` y `VARIANT`:**

```
available = quantity_on_hand − reserved_effective
reserved_effective = Σ reservas con status = 'ACTIVE' AND expires_at > now()
```

**Productos `SERIALIZED`:**

```text
available = COUNT(unidades con estado efectivo AVAILABLE en el almacén W)

estado_efectivo(u) =
  AVAILABLE   si u.status = 'AVAILABLE'
  AVAILABLE   si u.status = 'RESERVED' y NO existe reserva ACTIVE con expires_at > now()
  u.status    en cualquier otro caso
```

La segunda condición es obligatoria **〔v1.2〕**: una reserva vencida no puede mantener bloqueada una unidad serializada aunque el job de expiración todavía no haya ejecutado. La consulta de disponibilidad y la creación de una nueva reserva usan `now()` de PostgreSQL, nunca el reloj de la aplicación.

**Prohibido:** para serializados, calcular `on_hand − quantity_reserved`. Las unidades `RESERVED` ya están excluidas de `AVAILABLE`; restarlas de nuevo produce el doble descuento que esta revisión corrige.

### 3.3 Validación obligatoria (caso de referencia)

10 unidades físicas en el almacén:

| Estado | Unidades |
|---|---|
| `AVAILABLE` | 8 |
| `RESERVED` | 2 |

Resultado correcto: **disponible = 8**.
El cálculo prohibido `on_hand − reserved` para serializados puede coincidir por casualidad en este caso (10 − 2 = 8), pero no es la fuente de verdad y falla cuando hay unidades dañadas, en reparación o en tránsito. El doble descuento real ocurre si además se resta la reserva al conteo de `AVAILABLE`: 8 − 2 = 6, que es incorrecto. El sistema debe devolver **8** y las pruebas deben cubrirlo explícitamente.

### 3.4 `quantity_reserved` como caché

- Para `QUANTITY`/`VARIANT`, `quantity_reserved` es una **caché** mantenida en la misma transacción que crea/libera/consume reservas.
- Toda validación de disponibilidad usa la suma de reservas activas no vencidas; la caché se reconcilia y se corrige si difiere.
- Una reserva vencida **no bloquea** aunque el job de expiración no haya corrido: todas las consultas filtran `expires_at > now()`.
- El job solo marca `EXPIRED` y ajusta la caché; no es la garantía de disponibilidad.

### 3.5 Resolución transaccional de reservas vencidas 〔v1.2〕

Una reserva vencida es **inefectiva por definición**, aunque su fila siga en `ACTIVE`. Para que la unicidad parcial y la disponibilidad sean compatibles:

1. Toda operación que reserva, consume o consulta disponibilidad usa el reloj de PostgreSQL (`now()` / `transaction_timestamp()`), nunca `new Date()` del proceso Node.
2. Antes de crear una reserva sobre una unidad serializada, en la **misma transacción** y tras `SELECT ... FOR UPDATE` de la unidad:
   - `UPDATE inventory_reservations SET status='EXPIRED', resolved_at=now() WHERE product_unit_id = $1 AND status='ACTIVE' AND expires_at <= now();`
   - `UPDATE product_units SET status='AVAILABLE' WHERE id = $1 AND status='RESERVED' AND NOT EXISTS (reserva ACTIVE con expires_at > now());`
   - validar disponibilidad, insertar la nueva reserva y marcar la unidad `RESERVED`.
3. El índice único parcial `ux_reservation_active_unit (product_unit_id) WHERE status='ACTIVE'` se conserva. Es compatible porque las reservas vencidas se resuelven antes del `INSERT` en la misma transacción. **No se puede usar `expires_at > now()` en el predicado de un índice**: `now()` no es inmutable y PostgreSQL lo rechaza.
4. Consumir una reserva en la entrega vuelve a validar `status='ACTIVE' AND expires_at > now()` con el reloj de la base. Si venció entre la consulta y el consumo, se resuelve como vencida y la operación continúa como reserva nueva o falla con `409`, sin consumir dos veces.
5. La caché `quantity_reserved` no puede impedir una reserva válida: si contiene reservas vencidas, se normaliza en la misma transacción con la suma efectiva (`expires_at > now()`), y solo después se decide la disponibilidad.
6. El job de expiración es mantenimiento y observabilidad; **no** es el mecanismo que garantiza la correctitud.

**Prueba obligatoria:** con una unidad `RESERVED` cuya reserva venció hace un minuto y el job aún no ejecutó, una nueva reserva debe tener éxito (o la venta debe poder tomarla), sin violar el índice único.

---

## 4. Estados de la unidad serializada

| Estado | ¿Cuenta como stock físico? | ¿Disponible para venta? | Ubicación | Notas |
|---|---|---|---|---|
| `AVAILABLE` | Sí | **Sí** | Almacén operativo | Única fuente de disponibilidad |
| `RESERVED` | Sí | No | Almacén operativo | Reserva activa de una unidad concreta |
| `IN_TRANSIT` | Sí | No | Ubicación `TRANSIT` | Ni origen ni destino |
| `SOLD` | No | No | — (fuera de la empresa) | Solo vuelve por devolución recibida |
| `IN_REPAIR` | Sí | No | Taller / ubicación de reparación | Reingresa tras inspección |
| `DAMAGED` | Sí | No | Ubicación de dañados / cuarentena | Baja o rehabilitación aprobada |
| `RETIRED` | No | No | — | Baja definitiva |
| `RETURNED` | Sí | No | Almacén de recepción | Pendiente de inspección y disposición |

**Regla:** el stock físico es el conjunto `{AVAILABLE, RESERVED, IN_TRANSIT, IN_REPAIR, DAMAGED, RETURNED}`. La disponibilidad comercial es **solo `AVAILABLE`**. `SOLD` y `RETIRED` no forman parte del stock físico.

```mermaid
stateDiagram-v2
    [*] --> AVAILABLE: recepción / alta
    AVAILABLE --> RESERVED: reserva explícita
    RESERVED --> AVAILABLE: liberación / expiración
    AVAILABLE --> IN_TRANSIT: envío de transferencia
    IN_TRANSIT --> AVAILABLE: recepción en destino
    IN_TRANSIT --> DAMAGED: daño en tránsito
    RESERVED --> SOLD: entrega confirmada
    AVAILABLE --> SOLD: entrega confirmada
    SOLD --> RETURNED: devolución recibida
    RETURNED --> AVAILABLE: inspección conforme
    RETURNED --> IN_REPAIR: requiere reparación
    RETURNED --> DAMAGED: no conforme
    AVAILABLE --> IN_REPAIR: taller
    IN_REPAIR --> AVAILABLE: reparación aprobada
    AVAILABLE --> DAMAGED: siniestro
    DAMAGED --> AVAILABLE: rehabilitación aprobada
    DAMAGED --> RETIRED: baja
    AVAILABLE --> RETIRED: baja
    RETIRED --> [*]
```

---

## 5. Ubicación y tránsito

### 5.1 Ubicación de tránsito

Se define una ubicación lógica de tipo `TRANSIT` (sistema, no operativa, `allow_operations = false`). Puede ser única por empresa o una por ruta/sucursal; se recomienda **una por empresa** para simplicidad y trazabilidad.

**〔v1.2〕 Representación elegida:** `TRANSIT` se modela como **una fila de sistema en la tabla de ubicaciones/almacenes** (`type = 'TRANSIT'`, `is_system = true`, `allow_operations = false`), no como una tabla paralela ni como un estado sin ubicación. Motivo: los saldos y movimientos mantienen una sola FK de ubicación, el total físico se conserva y no se duplica la lógica de existencias. Se excluye de selectores operativos, reportes de venta y asignaciones de usuario. La alternativa de un almacén lógico independiente se descarta por introducir una segunda dimensión de ubicación sin beneficio.

**Al enviar una transferencia (misma transacción):**

1. `TRANSFER_OUT` desde el almacén origen (disminuye `on_hand`).
2. `TRANSFER_IN` hacia la ubicación `TRANSIT` (aumenta su `on_hand`).
3. Unidades serializadas: `status = IN_TRANSIT`, `current_warehouse_id = ubicación TRANSIT`.

**Al recibir:**

1. `TRANSFER_OUT` desde `TRANSIT`.
2. `TRANSFER_IN` hacia el almacén destino.
3. Unidades: `status = AVAILABLE`, `current_warehouse_id = destino`.

Así el total físico se conserva, la unidad tiene ubicación inequívoca y **no está disponible ni en origen ni en destino** hasta la recepción.

### 5.2 `quantity_in_transit`

No se almacena como columna del saldo operativo. Se deriva de:

```
in_transit(producto, variante) =
  Σ on_hand en ubicaciones TRANSIT para ese producto/variante
  (equivalente a Σ cantidad pendiente de transferencias abiertas)
```

Se expone como campo calculado en la API y en reportes. Esto evita dos fuentes y evita contar dos veces durante el traslado.

---

## 6. Reservas

### 6.1 Reglas

- Una cotización **no** reserva automáticamente (§12.3, §14).
- La reserva identifica producto, variante o unidad serializada concreta, y ubicación.
- Estados: `ACTIVE`, `EXPIRED`, `RELEASED`, `CONSUMED`, `CANCELLED`.
- Una reserva vencida no bloquea stock aunque el job no haya ejecutado (filtro por `expires_at`).
- Una unidad serializada `RESERVED` no puede reservarse de nuevo (índice único parcial sobre `product_unit_id` con reservas activas).
- **〔v1.2〕** Una reserva serializada vencida se resuelve en la misma transacción antes de una nueva reserva; no bloquea la unidad ni choca con el índice único.
- **〔v1.2〕** La vigencia se evalúa siempre con `now()` de PostgreSQL, tanto al reservar como al consumir.
- Consumir una reserva al entregar **no descuenta dos veces**: se libera la reserva y se registra la salida una sola vez.

### 6.2 Transacción de reserva

```text
BEGIN
  lock unidad serializada o saldo (orden por id)
  -- v1.2: resolver vencidas antes de validar o insertar
  UPDATE inventory_reservations
     SET status='EXPIRED', resolved_at=now()
   WHERE (product_unit_id = $unit OR saldo coincidente)
     AND status='ACTIVE' AND expires_at <= now()
  si serializado:
      UPDATE product_units SET status='AVAILABLE'
       WHERE status='RESERVED' AND no existe reserva ACTIVE no vencida
  recalcular reserved_effective con now()
  validar available >= cantidad
  INSERT inventory_reservations (status=ACTIVE, expires_at)
  UPDATE inventory_balances SET quantity_reserved = reserved_effective + qty  -- caché normalizada
  si serializado: UPDATE product_units SET status='RESERVED'
COMMIT
```

### 6.3 Transacción de consumo en entrega

```text
BEGIN
  lock reserva y saldo/unidad (orden por id)
  -- v1.2: revalidar con el reloj de la base, no con el de la app
  SELECT ... FROM inventory_reservations WHERE id=$r FOR UPDATE
  si reserva.status='ACTIVE' Y reserva.expires_at > now():
      UPDATE reserva SET status='CONSUMED', resolved_at=now()
      UPDATE balance SET quantity_reserved = reserved_effective - qty   -- libera caché
      INSERT movimiento SALE_EXIT (quantity_out = qty, sale_delivery_item_id=$line)
      UPDATE balance SET quantity_on_hand = quantity_on_hand - qty
  si la reserva venció:
      resolverla como EXPIRED y validar disponibilidad vigente; no consumirla dos veces
  si no hay reserva:
      validar disponibilidad y registrar salida directamente
  si serializado:
      UPDATE product_units SET status='SOLD'
COMMIT
```

**Invariante:** la salida se registra exactamente una vez, con o sin reserva.

### 6.4 Pruebas de concurrencia de reservas

1. Dos reservas simultáneas sobre la última unidad → una sola `ACTIVE`.
2. Reserva vencida y venta concurrentes → la venta puede tomar la unidad; no se bloquea.
3. Reserva activa y venta concurrentes → la venta consume la reserva o falla por falta de disponibilidad, sin doble descuento.
4. Liberación y expiración simultáneas → caché consistente, sin negativos.
5. **〔v1.2〕** Unidad `RESERVED` con reserva vencida y job pendiente → nueva reserva o entrega tiene éxito; no hay violación del índice único ni doble conteo.
6. **〔v1.2〕** Consumo y expiración simultáneos con reloj de BD → una sola salida o `409`; nunca dos descuentos.

---

## 7. Transferencias

### 7.1 Estados (conservados)

`DRAFT`, `IN_TRANSIT`, `PARTIALLY_RECEIVED`, `RECEIVED`, `CANCELLED`.

Campos adicionales: `has_differences`, `closed_at`, `difference_reason`, `sent_at`, `received_at`.

### 7.2 Cantidades por línea

| Campo | Significado |
|---|---|
| `quantity_sent` | Enviada desde origen |
| `quantity_received` | Recibida conforme en destino |
| `quantity_damaged` | Recibida con daño (pasa a `DAMAGED`) |
| `quantity_pending` | Derivada: `sent − received − damaged − written_off` |
| `quantity_written_off` | No recuperada, cerrada con diferencia aprobada |
| `difference_reason` | Obligatorio si hay diferencias |

### 7.3 Reglas por estado

| Situación | Acción permitida | Efecto |
|---|---|---|
| `DRAFT` | Cancelar | Sin movimientos |
| `DRAFT` | Enviar | `TRANSFER_OUT` origen + `TRANSFER_IN` tránsito; unidades `IN_TRANSIT` |
| `IN_TRANSIT` | Recibir total/parcial | `TRANSFER_OUT` tránsito + `TRANSFER_IN` destino; unidades `AVAILABLE` o `DAMAGED` |
| `IN_TRANSIT` | Cancelar | Reverso: `TRANSFER_OUT` tránsito + `TRANSFER_IN` origen; unidades `AVAILABLE` |
| `PARTIALLY_RECEIVED` | Recibir resto | Igual que recepción |
| `PARTIALLY_RECEIVED` | **No cancelar** | Debe cerrarse con diferencias |
| `PARTIALLY_RECEIVED` | Cerrar con diferencias | Lo no recibido se registra como dañado o baja aprobada; estado final `RECEIVED` con `has_differences = true` |
| `RECEIVED` | — | Inmutable; correcciones por ajuste |

**Regla:** una transferencia parcialmente recibida **no se revierte como si nunca hubiera existido**. Se cierra documentando el destino de cada unidad faltante.

### 7.4 Flujo

```mermaid
stateDiagram-v2
    [*] --> DRAFT
    DRAFT --> IN_TRANSIT: send
    DRAFT --> CANCELLED: cancel (sin movimientos)
    IN_TRANSIT --> PARTIALLY_RECEIVED: receive parcial
    IN_TRANSIT --> RECEIVED: receive total
    IN_TRANSIT --> CANCELLED: cancel (reverso a origen)
    PARTIALLY_RECEIVED --> RECEIVED: receive resto
    PARTIALLY_RECEIVED --> RECEIVED: close with differences
    RECEIVED --> [*]
    CANCELLED --> [*]
```

### 7.5 Cierre y disposición final 〔v1.2〕

Antes de pasar a `RECEIVED`, cada línea debe cumplir:

```text
quantity_pending = quantity_sent - quantity_received - quantity_damaged - quantity_written_off = 0
```

- `quantity_received`: ingresa al almacén destino como `AVAILABLE`.
- `quantity_damaged`: ingresa a la ubicación de dañados con estado `DAMAGED`; **nunca** pasa automáticamente a `AVAILABLE`. Requiere inspección y rehabilitación aprobada.
- `quantity_written_off`: baja definitiva aprobada; no reingresa stock.
- Si `quantity_damaged + quantity_written_off > 0`, `difference_reason` es obligatorio y la transferencia se cierra con `has_differences = true`.
- Al cerrar no puede quedar ninguna unidad en `IN_TRANSIT` ni cantidad pendiente sin disposición documentada.
- `PARTIALLY_RECEIVED` no admite cancelación: se recibe el resto o se cierra con diferencias.
- Una transferencia `RECEIVED` es inmutable; cualquier corrección posterior es un ajuste aprobado.

### 7.6 Trazabilidad por línea y reversión conjunta 〔v1.2〕

- Cada movimiento de transferencia referencia **la línea** (`transfer_item_id`) además de la cabecera (`transfer_id`). El CHECK de integridad valida que la línea pertenezca a la transferencia.
- Envío: `TRANSFER_OUT` origen y `TRANSFER_IN` tránsito se generan en la misma transacción, ambos con la misma línea y un `reversal_group_id` común.
- Recepción: `TRANSFER_OUT` tránsito y `TRANSFER_IN` destino se generan juntos, con la misma línea.
- Cancelación en `DRAFT`: no genera movimientos.
- Cancelación en `IN_TRANSIT`: revierte **conjuntamente** los dos movimientos del envío (salida de tránsito y entrada a origen) en una sola transacción; no se permite revertir solo uno.
- Una transferencia con recepción parcial no se revierte: se cierra con diferencias.
- La reversión de una transferencia no puede ejecutarse dos veces; se apoya en `reversal_of_movement_id` único y en el estado del documento.

---

## 8. Venta, pago, entrega y salida de inventario

### 8.1 Hechos separados

| Hecho | Entidad | Efecto en inventario |
|---|---|---|
| Venta confirmada (compromiso comercial) | `sales.status = CONFIRMED` | **Ninguno** (valida disponibilidad; opcionalmente reserva) |
| Pago | `sale_payments` | Ninguno |
| Entrega | `sale_deliveries` confirmada | `SALE_EXIT` por cantidades entregadas |
| Anulación antes de entrega | `sales.status = CANCELLED` | Libera reservas; sin salida |
| Anulación después de entrega | **No permitida** | Debe usarse devolución de cliente |
| Devolución de cliente | `sales_returns` recibida e inspeccionada | `RETURN` de entrada solo tras recepción física |
| Devolución a proveedor | `supplier_returns` confirmada | `RETURN` de salida |

**Corrección v1.1:** confirmar una venta **no** significa pagada ni entregada. La salida de inventario ocurre en la **entrega confirmada**.

### 8.2 Entrega

- `sale_deliveries`: `DRAFT`, `CONFIRMED`, `CANCELLED`.
- Permite entregas parciales; `sales.delivery_status` = `PENDING`, `PARTIAL`, `DELIVERED` (derivado).
- En venta de mostrador, la entrega puede crearse y confirmarse en la misma solicitud (fast path), pero como registro separado y auditable.
- Al confirmar: valida disponibilidad, consume reservas, registra `SALE_EXIT`, marca unidades `SOLD`, actualiza `delivery_status`.
- No se puede entregar más de lo vendido ni dos veces la misma unidad serializada.
- **〔v1.2〕** Cada movimiento `SALE_EXIT` referencia `sale_delivery_item_id` además de la entrega; el CHECK valida que la línea pertenezca a la entrega y que la cantidad acumulada no exceda la línea vendida. La entrega parcial es idempotente y no duplica movimientos.

### 8.3 Pago

- `sales.payment_status` = `UNPAID`, `PARTIAL`, `PAID`, `REFUNDED` (derivado de pagos confirmados y reembolsos).
- Pagos parciales, múltiples medios, anticipos y saldos quedan modelados; su política es **DP-11**.
- No se implementan reglas de crédito ni facturación fiscal sin aprobación.

---

## 9. Anulaciones y devoluciones

### 9.1 Procesos separados

1. **Anulación antes de entrega:** libera reservas, cancela entregas pendientes, no mueve stock, exige motivo y permiso.
2. **Anulación después de entrega:** **bloqueada**; se usa devolución. Si el cliente no devuelve la mercancía, la operación es comercial/financiera y requiere decisión y permiso especial (DP-39).
3. **Devolución de cliente:** recepción física, inspección, disposición y movimientos compensatorios.
4. **Devolución a proveedor:** salida física confirmada y movimiento de salida.
5. **Reversión de movimientos:** compensación de un movimiento erróneo, con reglas estrictas (§10.3).

### 9.2 Devolución de cliente

Estados: `DRAFT`, `RECEIVED`, `INSPECTED`, `CLOSED`, `CANCELLED`.

Flujo:

1. Registrar devolución con líneas, cantidades y motivo.
2. Confirmar recepción física → unidades `RETURNED`, movimiento `RETURN` de entrada a ubicación de recepción.
3. Inspeccionar y decidir disposición por línea: `RESTOCK` (→ `AVAILABLE`), `REPAIR` (→ `IN_REPAIR`), `DAMAGED` (→ `DAMAGED`), `SCRAP` (→ `RETIRED`).
4. Solo `RESTOCK` vuelve a estar disponible; el resto no.

**Regla fundamental:** nunca se reincorpora automáticamente al inventario un producto que sigue en poder del cliente.

- **〔v1.2〕** Los movimientos `RETURN` referencian `sales_return_item_id` o `supplier_return_item_id`; la disposición se decide por línea y queda auditada.
- Una unidad `DAMAGED` solo pasa a `AVAILABLE` mediante inspección y rehabilitación aprobada, con movimiento compensatorio; nunca por cambio directo de estado.

### 9.3 Devolución a proveedor

Estados: `DRAFT`, `CONFIRMED`, `CANCELLED`. Al confirmar se registra `RETURN` de salida desde el almacén y se valida la existencia y el estado de las unidades. Requiere aprobación según DP-39.

---

## 10. Kardex y movimientos inmutables

### 10.1 Tipos

`OPENING_BALANCE`, `PURCHASE_ENTRY`, `SALE_EXIT`, `TRANSFER_OUT`, `TRANSFER_IN`, `ADJUSTMENT`, `RETURN`, `REVERSAL`, `MANUFACTURING_ENTRY`, `MANUFACTURING_CONSUMPTION`, `MANUFACTURING_SCRAP`.

### 10.2 Semántica de fechas y saldo

| Campo | Significado |
|---|---|
| `occurred_at` | Fecha de negocio del hecho (puede ser retroactiva) |
| `created_at` | Fecha de registro en el sistema (siempre avanza) |
| `sequence_number` | Secuencia monotónica por `(producto, variante, almacén)` asignada bajo bloqueo |
| `balance_after` | Saldo resultante tras aplicar el movimiento en orden de `sequence_number` |

- El kardex se ordena por `sequence_number`, no por `occurred_at`.
- Un movimiento retroactivo **no reescribe** `balance_after` de movimientos posteriores; los reportes por fecha de negocio muestran la fecha y advierten que el saldo corrido sigue la secuencia de registro.
- `balance_after` es el saldo del **almacén del movimiento** para ese producto/variante.

**〔v1.2〕 Asignación segura de `sequence_number`:**

```text
BEGIN
  -- fila de saldo previamente asegurada y bloqueada (upsert + FOR UPDATE)
  UPDATE inventory_balances
     SET last_sequence = last_sequence + 1
   WHERE id = $balance
  RETURNING last_sequence;          -- queda lock de fila hasta COMMIT
  INSERT inventory_movements (..., sequence_number = $last_sequence, balance_after = ...);
COMMIT
```

- El `UPDATE ... RETURNING` es atómico y la fila queda bloqueada, por lo que dos transacciones no obtienen el mismo número.
- `UNIQUE(product_id, variant_id, warehouse_id, sequence_number)` refuerza la garantía en base de datos.
- Los huecos por rollback son aceptables: `sequence_number` ordena, no es un correlativo documental ni debe ser continuo.
- No se usa `max(sequence_number)+1` sin bloqueo.
- La importación masiva puede procesar por lotes, pero cada saldo se bloquea una vez y asigna secuencias dentro de la misma transacción.

### 10.3 Reversión

- `reversal_of_movement_id` es **UNIQUE**: un movimiento solo puede revertirse una vez.
- La reversión debe tener dirección opuesta: si el original fue entrada, el reverso es salida, y viceversa. Se valida en servicio y con trigger/CHECK.
- Un movimiento de tipo `REVERSAL` no puede revertirse.
- El reverso conserva `source_type`/`source_id` del documento que motivó la corrección y referencia al original.
- No se permite revertir un movimiento cuyo efecto ya fue compensado por otro documento (validación de estado del documento origen).
- **〔v1.2〕** Las operaciones que generan varios movimientos (envío/recepción de transferencia, entrega, recepción) se revierten **en conjunto** y en una sola transacción. `reversal_group_id` agrupa los reversos de una misma operación; no se permite revertir un subconjunto.

### 10.4 Integridad del documento origen

Se sustituye la referencia polimórfica débil por **claves foráneas explícitas y mutuamente excluyentes**:

`purchase_receipt_id`, `sale_delivery_id`, `transfer_id`, `inventory_adjustment_id`, `sales_return_id`, `supplier_return_id`, `manufacturing_order_id`, `opening_balance_batch_id`.

Además, para trazabilidad por línea, el movimiento referencia la línea concreta cuando exista:

`purchase_receipt_item_id`, `sale_delivery_item_id`, `transfer_item_id`, `inventory_adjustment_item_id`, `sales_return_item_id`, `supplier_return_item_id`, `manufacturing_order_item_id`.

CHECK: exactamente una FK de cabecera no es nula; la FK de línea, si existe, pertenece a esa cabecera y al mismo producto/variante. `source_type` se deriva de la FK poblada para consultas y reportes. Esto garantiza integridad referencial real, evita documentos origen inexistentes y permite auditar cada línea.

### 10.5 Inmutabilidad

- `inventory_movements`: trigger `BEFORE UPDATE OR DELETE` → excepción.
- `balance_after` y `sequence_number` no se actualizan jamás.
- Correcciones: nuevo movimiento compensatorio.

---

## 11. Restricciones PostgreSQL

### 11.1 Unicidad de saldos con `variant_id` nulo

PostgreSQL 16 admite `UNIQUE NULLS NOT DISTINCT`:

```sql
ALTER TABLE inventory_balances
  ADD CONSTRAINT ux_balance_product_variant_warehouse
  UNIQUE NULLS NOT DISTINCT (product_id, variant_id, warehouse_id);
```

Esto garantiza **una sola fila** por producto sin variante y por producto con variante, sin depender de índices parciales. Se documenta como decisión M-10.

Alternativa conservada para otros casos: índices únicos parciales.

### 11.2 Creación y bloqueo de una fila inexistente

`SELECT ... FOR UPDATE` no bloquea filas que no existen. Estrategia adoptada:

```sql
-- 1) asegurar la fila (toma lock si compite)
INSERT INTO inventory_balances (product_id, variant_id, warehouse_id, ...)
VALUES (...)
ON CONFLICT (product_id, variant_id, warehouse_id) DO UPDATE
  SET updated_at = now()
RETURNING id;

-- 2) bloquear explícitamente para el resto de la transacción
SELECT * FROM inventory_balances
 WHERE product_id = $1
   AND variant_id IS NOT DISTINCT FROM $2
   AND warehouse_id = $3
 FOR UPDATE;
```

Reglas:
- El `ON CONFLICT DO UPDATE` (no `DO NOTHING`) garantiza bloqueo de la fila existente.
- Los bloqueos se toman en orden ascendente de `id` para evitar deadlocks.
- Reintentos hasta 3 ante `40001`/`40P01`.
- La fila se crea dentro de la misma transacción que el primer movimiento; nunca fuera.

### 11.3 Otras restricciones

| Tabla | Restricción |
|---|---|
| `inventory_movements` | `num_nonnulls(quantity_in, quantity_out) = 1`; `reversal_of_movement_id UNIQUE`; CHECK de dirección del reverso; UNIQUE(`product_id`,`variant_id`,`warehouse_id`,`sequence_number`); FK de línea coherente con la cabecera |
| `inventory_balances` | `quantity_on_hand >= 0`; `quantity_reserved >= 0`; `quantity_reserved <= quantity_on_hand` **solo para `QUANTITY`/`VARIANT`** (trigger de modalidad); `quantity_reserved = 0` para `SERIALIZED` |
| `inventory_reservations` | `quantity > 0`; `quantity = 1` cuando `product_unit_id` no es nulo; UNIQUE parcial `product_unit_id` con `status='ACTIVE'`; `expires_at > created_at` |
| `product_units` | UNIQUE(`product_id`, `serial_number`); trigger de coherencia estado ↔ tipo de ubicación |
| `transfer_items` | `quantity_received + quantity_damaged + quantity_written_off <= quantity_sent`; al cerrar, la suma debe ser exactamente `quantity_sent` |
| `sale_delivery_items` | `quantity_delivered > 0`; no exceder lo vendido; UNIQUE lógico por `(delivery_id, sale_item_id, product_unit_id)` cuando aplica |

**〔v1.2〕 Coherencia estado ↔ ubicación de la unidad serializada (trigger):**

| Estado | Ubicación exigida |
|---|---|
| `AVAILABLE`, `RESERVED` | Almacén operativo (`allow_operations = true`, tipo distinto de `TRANSIT`) |
| `IN_TRANSIT` | Ubicación de sistema `TRANSIT` y `in_transit_transfer_id` no nulo |
| `RETURNED`, `IN_REPAIR`, `DAMAGED` | Ubicación operativa designada (recepción, taller o cuarentena) |
| `SOLD`, `RETIRED` | Sin ubicación (`current_warehouse_id IS NULL`) |

El trigger `BEFORE INSERT OR UPDATE` rechaza combinaciones inválidas, incluida una unidad `DAMAGED` que intente pasar a `AVAILABLE` sin inspección/rehabilitación registrada.

### 11.4 Límites de Prisma y migraciones SQL 〔v1.2〕

Prisma no expresa de forma nativa varias garantías de este diseño. Se implementan con **migraciones SQL personalizadas, versionadas e inmutables**:

| Necesidad | Prisma | Solución |
|---|---|---|
| `UNIQUE NULLS NOT DISTINCT` | No soportado en el esquema | `ALTER TABLE ... ADD CONSTRAINT ... UNIQUE NULLS NOT DISTINCT` en migración SQL |
| Índices parciales (`WHERE status='ACTIVE'`) | No soportado de forma estable | `CREATE UNIQUE INDEX ... WHERE ...` en SQL |
| CHECK multi-columna/multi-tabla | Soporte limitado | `ALTER TABLE ... ADD CONSTRAINT ... CHECK` o trigger |
| Triggers de inmutabilidad y coherencia | No soportado | Función + trigger en SQL |
| `EXCLUDE USING gist` (participaciones) | No soportado | Extensión `btree_gist` + constraint SQL |
| `ON CONFLICT` con variante nula | Requiere coincidencia exacta del constraint | SQL explícito con `IS NOT DISTINCT FROM` y el constraint `NULLS NOT DISTINCT` |

Reglas: el esquema Prisma sigue siendo la fuente del modelo; el SQL personalizado se añade en migraciones revisadas y probadas desde base limpia; CI compara `prisma migrate diff` y ejecuta las pruebas de constraints. No se usa `db push` en staging ni producción.

---

## 12. Concurrencia: escenarios y pruebas obligatorias

| Escenario | Garantía |
|---|---|
| Dos entregas de la última unidad | Lock de saldo/unidad + CHECK → una falla con 409 |
| Dos reservas simultáneas de la misma unidad | UNIQUE parcial + lock → una sola activa |
| Reserva vencida + entrega concurrente | Filtro `expires_at > now()` → no bloquea |
| **〔v1.2〕** Reserva serializada vencida + nueva reserva | Resolución en la misma transacción + reloj de BD → no bloquea ni viola el índice |
| **〔v1.2〕** Consumo de reserva justo al vencer | Revalidación `expires_at > now()` con reloj de BD → una sola salida |
| Consumo de reserva + salida | Una sola salida; sin doble descuento |
| Venta y transferencia simultáneas en origen | Lock ordenado → sin stock negativo |
| Recepción repetida | Idempotencia + lock + estado |
| Recepción parcial concurrente | Suma recibida ≤ enviada/pedida |
| Ajuste y entrega simultáneos | Saldo final = kardex |
| Reasignación de vendedor + liquidación | Lock de comisión/liquidación → sin doble pago |
| Anulación + devolución | Estados y movimientos compensatorios consistentes |
| Reversión doble | UNIQUE de `reversal_of_movement_id` |
| **〔v1.2〕** Dos movimientos en el mismo saldo | `UPDATE last_sequence` atómico + UNIQUE de secuencia → sin duplicados |
| **〔v1.2〕** Cierre de transferencia parcial | `pending = 0` validado → no quedan unidades sin disposición |
| **〔v1.2〕** Cancelación de transferencia en tránsito | Reversión conjunta de los dos movimientos → sin unidades huérfanas |

Todas se ejecutan con promesas concurrentes contra PostgreSQL real en pruebas de integración.

---

## 13. Valoración de inventario (pendiente)

No se implementa método contable oficial hasta DP-08. Se conserva `unit_cost` por movimiento y snapshots de costo en líneas de venta. Los reportes de valorización se marcan como **informativos**.

---

## 14. Reconciliación

Job programado que compara:

1. Σ kardex por producto/variante/almacén vs `inventory_balances`.
2. Conteo de `product_units` por estado/almacén vs proyección de saldos serializados.
3. Reservas `ACTIVE` no vencidas vs caché `quantity_reserved`.

Discrepancia → alerta y reporte; **no corrige automáticamente**. La corrección requiere ajuste aprobado.

---

## 15. Criterios de aceptación del inventario (v1.2)

- [ ] Cada modalidad tiene una sola fuente de verdad documentada.
- [ ] Disponibilidad serializada = unidades `AVAILABLE`; el caso 8 + 2 devuelve 8.
- [ ] No existe doble descuento de reservas en ningún flujo.
- [ ] **〔v1.2〕** Una reserva serializada vencida no bloquea la unidad ni impide una nueva reserva aunque el job no haya ejecutado.
- [ ] **〔v1.2〕** La vigencia de reservas se evalúa con `now()` de PostgreSQL al reservar y al consumir.
- [ ] Toda unidad en tránsito tiene ubicación `TRANSIT` y no es disponible en origen ni destino.
- [ ] Transferencia parcialmente recibida se cierra con diferencias, no se revierte.
- [ ] **〔v1.2〕** El cierre exige `pending = 0`; las unidades dañadas no pasan automáticamente a `AVAILABLE`.
- [ ] **〔v1.2〕** Estado y ubicación de la unidad serializada son coherentes por trigger.
- [ ] **〔v1.2〕** Movimientos, entregas y devoluciones tienen trazabilidad por línea.
- [ ] **〔v1.2〕** La reversión de una transferencia trata conjuntamente sus movimientos.
- [ ] Anulación y devolución son procesos separados; no hay reingreso sin recepción física.
- [ ] `REVERSAL` invierte la dirección y no puede duplicarse.
- [ ] `occurred_at` y `created_at` diferenciados; kardex ordenado por secuencia.
- [ ] **〔v1.2〕** `sequence_number` se asigna con `UPDATE ... RETURNING` bajo lock y tiene UNIQUE por saldo.
- [ ] Referencias de origen con FK reales, CHECK de exclusividad y FK de línea.
- [ ] UNIQUE de saldos cubre `variant_id NULL`.
- [ ] Creación/bloqueo de fila inexistente resuelto con upsert + `FOR UPDATE`.
- [ ] **〔v1.2〕** Las constraints que Prisma no expresa se implementan en migraciones SQL y se prueban desde base limpia.
- [ ] Pruebas de concurrencia de §12 verdes.
