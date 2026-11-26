# Reglas de Negocio

**EUMAQUIMIN ERP — Arquitectura v1.2 — Fase 0 (Revisión definitiva)**
**Fecha de revisión:** 2026-11-24
**Base:** §5–§28 del requerimiento original y §3–§8 de la revisión correctiva
**Convención:** `BR-xxx` regla · `DP-xx` decisión pendiente · **〔v1.1〕** corrección de esta revisión
**Estado:** `Definida` · `Configurable` · `Pendiente`

---

## 1. Organización, usuarios y seguridad

| ID | Regla | Fuente | Estado |
|---|---|---|---|
| BR-001 | Sucursales y almacenes tienen código único y estado. | §6 | Definida |
| BR-002 | Un almacén pertenece a una sucursal cuando corresponde; existen ubicaciones sin sucursal (taller) y ubicaciones de sistema (`TRANSIT`). | §6 · v1.1 | Definida |
| BR-003 | Un usuario solo accede a las sucursales/almacenes asignados, además de sus permisos de rol. | §6, §7 | Definida |
| BR-004 | El backend es la autoridad final; la UI nunca sustituye una validación. | §7, §22 | Definida |
| BR-005 | Desactivar un usuario, cambiar su contraseña o sus roles revoca sus sesiones activas. | §7, §22 | Definida |
| BR-006 | No puede eliminarse el último superadministrador activo ni el propio usuario puede eliminarse. | §7 | Definida |
| BR-007 | Los roles son configurables; los permisos son catálogo estable por código. | §7 | Definida |
| BR-008 | Todo acceso y acción sensible se registra en auditoría inmutable. | §21 | Definida |
| BR-009 | Los datos financieros solo se muestran y devuelven con permiso explícito `view_financial`. | §20, §22 | Definida |
| BR-010 | Las contraseñas se almacenan con Argon2id y nunca se registran en logs. | §22 | Definida |
| BR-011 | **〔v1.1〕** Un usuario no puede aprobar un documento que él mismo creó cuando la operación exige aprobación independiente. | §8 · v1.1 | Definida (configurable, DP-46) |
| BR-012 | **〔v1.1〕** La política de sesiones concurrentes limita sesiones activas por usuario y revoca la más antigua al exceder el límite. | §8 · v1.1 | Pendiente (DP-44) |

---

## 2. Socios y capital

| ID | Regla | Fuente | Estado |
|---|---|---|---|
| BR-020 | La suma de participación de los socios activos debe ser exactamente 100 % en toda fecha efectiva. | §5 | Definida |
| BR-021 | La participación no se asume igualitaria; se registra por socio. | §5 | Definida |
| BR-022 | Capital aportado = suma de movimientos confirmados de aumento − disminuciones. | §5.1 | Definida |
| BR-023 | Capital pendiente = capital comprometido − capital aportado (calculado). | §5 | Definida |
| BR-024 | Los movimientos de capital confirmados son inmutables; se corrigen con reverso. | §5.1 | Definida |
| BR-025 | Todo movimiento registra socio, importe, fecha, tipo, descripción, usuario, documento de respaldo, estado y auditoría. | §5.1 | Definida (DP-16) |
| BR-026 | No se implementa distribución de utilidades, dividendos ni retiros hasta definición empresarial. | §5 | Pendiente (DP-15) |
| BR-027 | Los tipos de movimiento de capital son configurables con dirección (`INCREASE`, `DECREASE`, `NEUTRAL`). | §5.1 | Definida |
| BR-028 | **〔v1.1〕** Los cambios de participación societaria conservan vigencia histórica (`valid_from`/`valid_to`) y no se sobrescriben. | §7 · v1.1 | Definida |
| BR-029 | **〔v1.1〕** No se permiten periodos de participación solapados para un mismo socio ni fechas sin aprobación y respaldo. | §7 · v1.1 | Definida (DP-42) |

---

## 3. Vendedores y atribución

| ID | Regla | Fuente | Estado |
|---|---|---|---|
| BR-030 | Cada vendedor tiene cuenta individual y puede pertenecer a una o varias sucursales. | §8 | Definida |
| BR-031 | `createdBy`, `sellerId` y `branchId` son independientes y nunca se derivan entre sí. | §8.1 | Definida |
| BR-032 | Solo un administrador autorizado puede reasignar la atribución comercial. | §8.1 | Definida |
| BR-033 | La reasignación exige motivo obligatorio y registra anterior, nuevo, usuario, fecha e historial. | §8.1 | Definida |
| BR-034 | La reasignación no modifica `createdBy`. | §8.1 | Definida |
| BR-035 | `REASSIGNED` no es un estado comercial de la venta. | §8.1 | Definida |
| BR-036 | Si la comisión ya fue liquidada o pagada, no se modifica ni se borra: se genera un ajuste explícito. | §8.1, §16 | Definida |
| BR-037 | **〔v1.1〕** La reasignación posterior a una liquidación no altera la liquidación pagada; crea ajuste vinculado. | §4.3 · v1.1 | Definida |

---

## 4. Clientes y proveedores

| ID | Regla | Fuente | Estado |
|---|---|---|---|
| BR-040 | Cliente persona o empresa, con NIT cuando corresponda y documento cuando aplique. | §9.1 | Definida |
| BR-041 | No se asumen políticas de crédito ni límites de crédito. | §9.1 | Pendiente (DP-11) |
| BR-042 | El historial del cliente es una consulta derivada, no una tabla duplicada. | §9.1 | Definida |
| BR-043 | El proveedor registra razón social, NIT, contactos, país y datos comerciales; historial consultable. | §9.2 | Definida |
| BR-044 | No se elimina cliente o proveedor con documentos asociados; se desactiva. | §9 | Definida |

---

## 5. Catálogo y productos

| ID | Regla | Fuente | Estado |
|---|---|---|---|
| BR-050 | Todo producto usa una sola modalidad: serializado, por cantidad o con variantes. | §10 | Definida |
| BR-051 | Las variantes no duplican el producto padre; cada variante tiene SKU propio y stock independiente. | §10.3 | Definida |
| BR-052 | SKU único global; SKU de variante único global. | §10, §11.4 | Definida |
| BR-053 | Un código de barras pertenece a un único destino: producto, variante o unidad. | §11.3 | Definida |
| BR-054 | No se generan EAN que aparenten registro GS1; los internos usan CODE128/QR con `is_internal`. | §11.3 | Definida |
| BR-055 | Los productos fabricados pueden no tener código comercial y usan SKU/etiqueta interna. | §10.5 | Definida |
| BR-056 | La modalidad no cambia con movimientos o unidades; exige migración formal aprobada. | §10 · v1.1 | Definida |
| BR-057 | Todo cambio de precio o costo registra historial y auditoría. | §21 | Definida |
| BR-058 | El número de serie es único por producto. | §10.1 | Definida |
| BR-059 | Una misma unidad serializada no puede registrarse dos veces en una operación. | §11.6 | Definida |
| BR-060 | El escaneo solo identifica; no confirma ni descuenta existencias. | §11.6 | Definida |
| BR-061 | Las categorías son jerárquicas y sin ciclos. | §10.4 | Definida |
| BR-062 | Las unidades de medida definen los decimales permitidos. | §10.2 | Definida |
| BR-063 | **〔v1.1〕** Una variante puede además individualizarse por número de serie mediante `product_units.variant_id`, sin convertirse en producto padre. | §3.1 · v1.1 | Definida (DP-30) |

---

## 6. Inventario

| ID | Regla | Fuente | Estado |
|---|---|---|---|
| BR-070 | El inventario se administra por ubicación, producto, variante y unidad serializada. | §12 | Definida |
| BR-071 | Los movimientos de inventario son inmutables; se corrigen con movimientos compensatorios. | §12.1 | Definida |
| BR-072 | No se permiten existencias negativas salvo política autorizada. | §10.2, §23 | Pendiente de excepción (DP-10); por defecto prohibido |
| BR-073 | **〔v1.1〕** Para cantidad/variante: `available = on_hand − reservas activas no vencidas`. Para serializado: `available = unidades AVAILABLE`. | §3.2 · v1.1 | Definida |
| BR-074 | Una reserva es explícita; una cotización no reserva automáticamente. | §12.3, §14 | Definida |
| BR-075 | Una transferencia no se considera recibida hasta la confirmación física. | §12.2 | Definida |
| BR-076 | Los ajustes requieren motivo y aprobación; no editan movimientos históricos. | §12.1, §21 | Definida |
| BR-077 | El conteo físico cierra generando un ajuste por diferencias. | §12 | Definida |
| BR-078 | El backend y PostgreSQL son la fuente de verdad del saldo. | §23 | Definida |
| BR-079 | La reconciliación reporta; no corrige automáticamente. | §23 | Definida |
| BR-080 | Todo movimiento tiene documento origen y usuario responsable. | §12.1 · v1.1 | Definida |
| BR-081 | La valoración de inventario no se implementa hasta definir el método. | §28 | Pendiente (DP-08) |
| BR-082 | **〔v1.1〕** No se descuenta dos veces lo reservado: consumir una reserva libera la caché y registra una sola salida. | §3.2 · v1.1 | Definida |
| BR-083 | **〔v1.1〕** Una reserva vencida no bloquea stock aunque el job no haya ejecutado. | §3.4 · v1.1 | Definida |
| BR-084 | **〔v1.1〕** Una unidad serializada reservada no puede reservarse de nuevo. | §3.4 · v1.1 | Definida |
| BR-085 | **〔v1.1〕** Una unidad en tránsito reside en ubicación `TRANSIT` y no es disponible en origen ni destino. | §3.3 · v1.1 | Definida |
| BR-086 | **〔v1.1〕** `quantity_in_transit` es derivada; no se almacena como segunda verdad. | §3.3 · v1.1 | Definida |
| BR-087 | **〔v1.1〕** Una transferencia parcialmente recibida no se revierte: se cierra con diferencias documentadas. | §3.5 · v1.1 | Definida |
| BR-088 | **〔v1.1〕** La reversión invierte la dirección del movimiento original y solo puede ejecutarse una vez. | §3.7 · v1.1 | Definida |
| BR-089 | **〔v1.1〕** `occurred_at` (fecha de negocio) y `created_at` (registro) son distintos; el saldo corrido sigue la secuencia de registro. | §3.7 · v1.1 | Definida |
| BR-186 | **〔v1.2〕** Una reserva serializada vencida no bloquea la unidad aunque el job de expiración no haya ejecutado; la vigencia se evalúa con el reloj de PostgreSQL. | §3.3 · v1.2 | Definida |
| BR-187 | **〔v1.2〕** Crear o consumir una reserva resuelve transaccionalmente las reservas vencidas antes de validar el stock. | §3.3 · v1.2 | Definida |
| BR-188 | **〔v1.2〕** El cierre de una transferencia exige que cada línea tenga destino final documentado (`recibido`, `dañado` o `baja`) y `pending = 0`. | §3.3 · v1.2 | Definida |
| BR-189 | **〔v1.2〕** Una unidad `DAMAGED` solo vuelve a `AVAILABLE` por inspección y rehabilitación aprobada, con movimiento compensatorio. | §3.3 · v1.2 | Definida |
| BR-190 | **〔v1.2〕** Todo movimiento de inventario conserva trazabilidad de línea (entrega, recepción, transferencia, ajuste, devolución o fabricación). | §3.3 · v1.2 | Definida |
| BR-191 | **〔v1.2〕** `sequence_number` se asigna atómicamente bajo el lock del saldo y es único por producto, variante y ubicación. | §3.3 · v1.2 | Definida |
| BR-192 | **〔v1.2〕** Las restricciones que Prisma no expresa se implementan mediante migraciones SQL versionadas y se prueban desde base limpia. | §3.3 · v1.2 | Definida |

---

## 7. Compras y recepciones

| ID | Regla | Fuente | Estado |
|---|---|---|---|
| BR-090 | La orden de compra no incrementa inventario. | §13 | Definida |
| BR-091 | Solo la recepción confirmada incrementa inventario. | §13 | Definida |
| BR-092 | Se permiten recepciones parciales; la orden refleja el acumulado. | §13 | Definida |
| BR-093 | No se puede recibir más de lo pendiente. | §13, §23 | Definida |
| BR-094 | Para serializados se registra cada unidad y su serie en la recepción. | §13 | Definida |
| BR-095 | Orden de compra y recepción física son documentos separados. | §13 | Definida |
| BR-096 | Las compras requieren aprobación según reglas y límites. | §13, §28 | Pendiente (DP-13) |
| BR-097 | La recepción es idempotente. | §23 | Definida |
| BR-098 | **〔v1.1〕** La aprobación de compra exige usuario distinto del creador cuando la política de segregación está activa. | §8 · v1.1 | Definida (DP-46) |

---

## 8. Cotizaciones

| ID | Regla | Fuente | Estado |
|---|---|---|---|
| BR-100 | La cotización no descuenta inventario. | §14 | Definida |
| BR-101 | Estados: `DRAFT`, `SENT`, `APPROVED`, `REJECTED`, `EXPIRED`, `CONVERTED`, `CANCELLED`. | §14 | Definida |
| BR-102 | Una cotización se convierte en venta una sola vez. | §14, §23 | Definida |
| BR-103 | La conversión valida estado, vigencia, precios y existencias. | §14 | Definida |
| BR-104 | La venta conserva el vínculo con la cotización. | §14 | Definida |
| BR-105 | La conversión es transaccional. | §14, §23 | Definida |
| BR-106 | Una cotización vencida no se convierte sin revalidación explícita. | §14 | Definida |

---

## 9. Ventas, entregas y pagos

| ID | Regla | Fuente | Estado |
|---|---|---|---|
| BR-110 | Estados comerciales: `DRAFT`, `CONFIRMED`, `CANCELLED`. | §15.2 | Definida |
| BR-111 | Una venta confirmada no se elimina. | §15.2 | Definida |
| BR-112 | **〔v1.1〕** La anulación solo procede antes de la entrega; después de entregar se usa devolución. | §3.6 · v1.1 | Definida (DP-39) |
| BR-113 | La confirmación es idempotente y evita ventas duplicadas. | §15.1, §23 | Definida |
| BR-114 | La confirmación verifica permisos, stock, reservas y unidades serializadas. | §15.1 | Definida |
| BR-115 | El almacén de despacho puede diferir de la sucursal comercial. | §15 | Definida |
| BR-116 | **〔v1.1〕** Confirmar la venta **no** mueve inventario ni implica pago ni entrega. La salida ocurre al confirmar la entrega. | §4.1 · v1.1 | Definida |
| BR-117 | Totales y precios se calculan y validan en backend. | §22, §23 | Definida |
| BR-118 | Medios de pago configurables; pagos parciales modelados sin asumir política. | §15.3 | Configurable (DP-11) |
| BR-119 | Las líneas conservan snapshot de descripción, SKU y costo. | §18 | Definida |
| BR-120 | Los descuentos requieren autorización según política y límites. | §14, §15, §28 | Pendiente (DP-07) |
| BR-121 | **〔v1.1〕** La entrega es un documento separado (`sale_deliveries`) y admite entregas parciales. | §4.1 · v1.1 | Definida |
| BR-122 | **〔v1.1〕** La entrega confirmada genera `SALE_EXIT`, consume reservas y marca unidades `SOLD`. | §4.1 · v1.1 | Definida |
| BR-123 | **〔v1.1〕** `delivery_status` y `payment_status` son independientes del estado comercial. | §4.1 · v1.1 | Definida |
| BR-124 | **〔v1.1〕** No se entrega más de lo vendido ni dos veces la misma unidad serializada. | §4.1 · v1.1 | Definida |

---

## 10. Devoluciones

| ID | Regla | Fuente | Estado |
|---|---|---|---|
| BR-125 | **〔v1.1〕** No se reincorpora automáticamente al inventario un producto que sigue en poder del cliente. | §3.6 · v1.1 | Definida |
| BR-126 | **〔v1.1〕** La devolución de cliente exige recepción física e inspección antes de decidir su disposición. | §3.6 · v1.1 | Definida |
| BR-127 | **〔v1.1〕** Solo la disposición `RESTOCK` vuelve la unidad a `AVAILABLE`; `REPAIR`, `DAMAGED` y `SCRAP` no. | §3.6 · v1.1 | Definida |
| BR-128 | **〔v1.1〕** La devolución a proveedor genera salida física confirmada, efecto contrario a la devolución de cliente. | §3.6 · v1.1 | Definida |
| BR-129 | **〔v1.1〕** Toda devolución conserva vínculo con la venta/compra de origen y genera movimientos compensatorios auditados. | §3.6 · v1.1 | Definida |

---

## 11. Comisiones

| ID | Regla | Fuente | Estado |
|---|---|---|---|
| BR-130 | Las reglas se configuran por vendedor, producto, categoría, sucursal, tipo de operación y vigencia. | §16 | Definida |
| BR-131 | El tipo puede ser porcentaje o monto fijo. | §16 | Definida |
| BR-132 | La base de cálculo es configurable y no se asume. | §16 | Pendiente (DP-05) |
| BR-133 | Cada comisión conserva snapshot de regla y base. | §16 | Definida |
| BR-134 | Las comisiones se liquidan por vendedor y periodo; una liquidación no se duplica para el mismo tipo/periodo. | §16 · v1.1 | Definida |
| BR-135 | Una comisión liquidada o pagada no se modifica; se ajusta con registro explícito. | §16 | Definida |
| BR-136 | La reasignación posterior a la liquidación genera ajuste, nunca edición del pago. | §8.1, §16 | Definida |
| BR-137 | Los porcentajes y montos no se inventan; se configuran con aprobación. | §28 | Pendiente (DP-06) |
| BR-138 | **〔v1.1〕** Fase 5 registra la venta y los datos/snapshots necesarios; **Fase 6** implementa reglas, cálculo, aprobación y liquidación. | §4.2 · v1.1 | Definida |
| BR-139 | **〔v1.1〕** Pueden existir varios conceptos de comisión sobre una misma línea; no se usa una unicidad rígida que lo impida. | §4.3 · v1.1 | Definida |
| BR-140 | **〔v1.1〕** Los periodos de liquidación pueden ser semanales, quincenales, mensuales o extraordinarios según reglas aprobadas. | §4.3 · v1.1 | Pendiente (DP-40) |

---

## 12. Fabricación

| ID | Regla | Fuente | Estado |
|---|---|---|---|
| BR-141 | El producto terminado genera `MANUFACTURING_ENTRY`. | §17 | Definida |
| BR-142 | Los materiales consumidos generan movimientos de salida. | §17 | Definida |
| BR-143 | No se asume metodología de costeo industrial sin aprobación. | §17, §28 | Pendiente (DP-09) |
| BR-144 | El modelo de fabricación se propone y aprueba antes de implementarse. | §17 | Pendiente (DP-41) |
| BR-145 | **〔v1.1〕** Todo movimiento de fabricación referencia una orden de fabricación; no hay consumos ni entradas sin trazabilidad. | §5 · v1.1 | Definida |
| BR-146 | **〔v1.1〕** Se distinguen producto en proceso (WIP), merma, desperdicio y reproceso. | §5 · v1.1 | Definida |

---

## 13. Documentos y archivos

| ID | Regla | Fuente | Estado |
|---|---|---|---|
| BR-150 | Los documentos históricos conservan los datos del momento de generación. | §18 | Definida |
| BR-151 | Los binarios no se almacenan en PostgreSQL; solo metadatos. | §19 | Definida |
| BR-152 | El acceso a archivos es privado y autorizado; el directorio nunca se expone. | §19 | Definida |
| BR-153 | Se validan MIME, extensión y tamaño; nombres aleatorios. | §19 | Definida |
| BR-154 | `StorageProvider` permite migrar a S3 sin cambiar módulos. | §19 | Definida |
| BR-155 | Los documentos generados son auditables y descargables solo con permiso. | §19, §21 | Definida |
| BR-156 | **〔v1.1〕** La descarga de documentos con contenido financiero exige `view_financial`; sin él se sirve una versión redactada o se deniega. | §8 · v1.1 | Definida |

---

## 14. Auditoría y trazabilidad

| ID | Regla | Fuente | Estado |
|---|---|---|---|
| BR-160 | La auditoría registra usuario, fecha, tipo, entidad, id, antes/después, IP y contexto. | §21 | Definida |
| BR-161 | La auditoría no es editable por usuarios comunes. | §21 | Definida |
| BR-162 | Se auditan login/logout, fallos, creación, modificación, anulación, aprobación, rechazo, permisos, reasignaciones, inventario, precios, ajustes y finanzas. | §21 | Definida |
| BR-163 | Los logs no contienen contraseñas, tokens ni PII innecesaria. | §22 | Definida |
| BR-164 | **〔v1.1〕** La auditoría no otorga acceso financiero implícito: los campos financieros se redactan para quien no tiene `view_financial`. | §8 · v1.1 | Definida |
| BR-165 | **〔v1.1〕** El rol auditor es de solo lectura y no accede automáticamente a información financiera. | §8 · v1.1 | Definida |

---

## 15. Base de datos y concurrencia

| ID | Regla | Fuente | Estado |
|---|---|---|---|
| BR-170 | Los valores monetarios usan DECIMAL/NUMERIC; nunca FLOAT. | §23 | Definida |
| BR-171 | Las operaciones críticas usan transacciones. | §23 | Definida |
| BR-172 | Se previene sobreventa, stock negativo, doble confirmación, doble recepción, doble conversión y doble comisión. | §23 | Definida |
| BR-173 | Soft delete solo en maestros; las transacciones no se borran. | §23 | Definida |
| BR-174 | Las migraciones son versionadas y ordenadas. | §23 | Definida |
| BR-175 | La moneda se define por configuración; no se asumen conversiones. | §23 | Pendiente (DP-01) |
| BR-176 | **〔v1.1〕** La idempotencia es una entidad central que cubre ventas, pagos, recepciones, transferencias, ajustes, movimientos y liquidaciones. | §6.1 · v1.1 | Definida |
| BR-177 | **〔v1.1〕** Una clave de idempotencia reutilizada con contenido distinto se rechaza. | §6.1 · v1.1 | Definida |
| BR-178 | **〔v1.1〕** La unicidad de saldos con variante nula se garantiza con `UNIQUE NULLS NOT DISTINCT`. | §3.8 · v1.1 | Definida |
| BR-179 | **〔v1.1〕** La creación y bloqueo de una fila de saldo inexistente se resuelve con upsert y bloqueo posterior. | §3.8 · v1.1 | Definida |

---

## 16. Importación inicial

| ID | Regla | Fuente | Estado |
|---|---|---|---|
| BR-180 | La importación incluye carga, validación, vista previa, duplicados, errores, confirmación y auditoría. | §24 | Definida |
| BR-181 | El stock inicial genera `OPENING_BALANCE`. | §24 | Definida |
| BR-182 | Los serializados se individualizan al importar cuando corresponda. | §24 | Definida |
| BR-183 | Las variantes se importan con producto padre y SKU independiente. | §24 | Definida |
| BR-184 | No se modifican productos existentes sin estrategia explícita. | §24 | Pendiente (DP-25) |
| BR-185 | La importación se ejecuta en lotes controlados y es auditable. | §24 | Definida |

---

## 17. Reglas que NO se implementan sin aprobación (§28)

| Tema | Regla | Decisión |
|---|---|---|
| Participaciones | BR-020/021/028 | DP-04, DP-42 |
| Utilidades y retiros | BR-026 | DP-15 |
| Base de comisiones | BR-132 | DP-05 |
| Porcentajes de comisión | BR-137 | DP-06 |
| Descuentos y límites | BR-120 | DP-07 |
| Crédito | BR-041 | DP-11 |
| Pagos parciales | BR-118 | DP-11 |
| Impuestos y facturación | — | DP-03 |
| Valoración de inventario | BR-081 | DP-08 |
| Costos de fabricación | BR-143 | DP-09 |
| Monedas | BR-175 | DP-01 |
| Aprobación de compras | BR-096 | DP-13 |
| Aprobación de ventas | BR-114/120 | DP-14 |
| Reservas | BR-074 | DP-12 |
| Entregas parciales | BR-121 | DP-37 |
| Devoluciones | BR-125/126 | DP-39 |
| Liquidaciones | BR-140 | DP-40 |

---

## 18. Máquinas de estado

### 18.1 Venta y entrega

```mermaid
stateDiagram-v2
    state "Venta" as Sale {
        [*] --> DRAFT
        DRAFT --> CONFIRMED: confirm
        DRAFT --> CANCELLED: cancel
        CONFIRMED --> CANCELLED: cancel (solo sin entrega)
    }
    state "Entrega" as Delivery {
        [*] --> D_DRAFT
        D_DRAFT --> D_CONFIRMED: confirm (SALE_EXIT)
        D_DRAFT --> D_CANCELLED: cancel
        D_CONFIRMED --> D_DONE: recibida por cliente
    }
```

Estados de entrega: `DRAFT`, `CONFIRMED`, `CANCELLED`. `sales.delivery_status`: `PENDING`, `PARTIAL`, `DELIVERED`.

### 18.2 Devolución de cliente

```mermaid
stateDiagram-v2
    [*] --> DRAFT
    DRAFT --> RECEIVED: recepción física
    RECEIVED --> INSPECTED: inspección y disposición
    INSPECTED --> CLOSED: movimientos aplicados
    DRAFT --> CANCELLED
    CLOSED --> [*]
    CANCELLED --> [*]
```

### 18.3 Transferencia

```mermaid
stateDiagram-v2
    [*] --> DRAFT
    DRAFT --> IN_TRANSIT: send
    DRAFT --> CANCELLED: cancel sin movimientos
    IN_TRANSIT --> PARTIALLY_RECEIVED: receive parcial
    IN_TRANSIT --> RECEIVED: receive total
    IN_TRANSIT --> CANCELLED: cancel con reverso a origen
    PARTIALLY_RECEIVED --> RECEIVED: receive resto
    PARTIALLY_RECEIVED --> RECEIVED: close with differences
    RECEIVED --> [*]
    CANCELLED --> [*]
```

### 18.4 Reserva

```mermaid
stateDiagram-v2
    [*] --> ACTIVE
    ACTIVE --> CONSUMED: entrega confirmada
    ACTIVE --> RELEASED: liberación manual
    ACTIVE --> EXPIRED: vencimiento
    ACTIVE --> CANCELLED: anulación
    CONSUMED --> [*]
    RELEASED --> [*]
    EXPIRED --> [*]
    CANCELLED --> [*]
```

### 18.5 Liquidación de comisiones

```mermaid
stateDiagram-v2
    [*] --> DRAFT
    DRAFT --> APPROVED
    APPROVED --> PAID
    DRAFT --> CANCELLED
    APPROVED --> CANCELLED: solo antes de pagar
    PAID --> [*]
    CANCELLED --> [*]
```

---

## 19. Matriz de trazabilidad regla → módulo → prueba

| Regla | Módulo | Prueba obligatoria |
|---|---|---|
| BR-011/098 | compras, ajustes, liquidaciones | Creador no aprueba su propio documento |
| BR-028/029 | partners | Historial de participación sin solapamiento |
| BR-031/033/034 | sales | Reasignación no altera `createdBy` |
| BR-036/037/135 | commissions | Ajuste tras liquidación; pago intacto |
| BR-050/056/063 | products | Tres modalidades; variante + serial |
| BR-053/054 | barcodes | Destino único; sin EAN ficticio |
| BR-058/059 | product-units | Serial duplicado; unidad repetida en venta |
| BR-070/071/072 | inventory | Saldo por ubicación; inmutabilidad; no negativo |
| BR-073/082/083/084 | inventory | Disponibilidad sin doble descuento; reserva vencida |
| BR-085/086/087 | transfers | Tránsito, parcial, cierre con diferencias |
| BR-186/187 | reservations | Reserva serializada vencida y resolución transaccional |
| BR-188/189/190/191 | inventory, transfers | Cierre con disposición, dañado, trazabilidad por línea, secuencia |
| BR-192 | database | Migraciones SQL para constraints no expresables en Prisma |
| BR-088/089 | inventory | Reversión única y opuesta; fechas |
| BR-090/091/092/093 | purchases, receipts | Orden no mueve stock; parcial; no exceder |
| BR-100/102/103 | quotations, sales | Cotización no descuenta; conversión única |
| BR-110/111/112/116 | sales | Sin borrado; anulación; entrega separada |
| BR-121/122/123/124 | sales, deliveries | Entrega parcial; salida solo al entregar |
| BR-125/126/127/128 | returns | Reingreso solo tras recepción e inspección |
| BR-130/132/133/134/138/139/140 | commissions | Fase 6; conceptos múltiples; liquidación |
| BR-150/151/153/156 | documents, storage | Snapshot; binarios fuera; permiso financiero |
| BR-160/161/164/165 | audit | Inmutable; sin acceso financiero implícito |
| BR-170/171/172/176/177/178/179 | transversal | Concurrencia, idempotencia, NULLS |
| BR-180/181/182/183 | import | Preview, duplicados, `OPENING_BALANCE` |
