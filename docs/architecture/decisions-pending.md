# Decisiones Pendientes de Aprobación

**EUMAQUIMIN ERP — Arquitectura v1.2 — Fase 0 (Revisión definitiva)**
**Fecha de revisión:** 2026-11-24
**Instrucción:** ninguna de estas decisiones se implementará con valores arbitrarios (§28, §30.5). Mientras no se aprueben, el sistema aplica el **comportamiento por defecto seguro** indicado.
**Responsable de aprobar:** gerencia/propietarios, con validación técnica cuando corresponda.
**Registro central:** [decision-log.md](../decisions/decision-log.md) (canónico) · este documento conserva el detalle narrativo.
**Estado v1.2 (2026-11-24):** las 46 decisiones permanecen **PENDIENTES**. Esta revisión no aprueba ninguna; el detalle y la fecha de resolución se registran en el decision-log.

---

## Resumen

| ID | Decisión | Fase bloqueada | Prioridad |
|---|---|---|---|
| DP-01 | Moneda base y monedas permitidas | 1 | Alta |
| DP-02 | Zona horaria, locale y formato numérico | 1 | Alta |
| DP-03 | Régimen tributario, impuestos y facturación | 4–5 | Alta |
| DP-04 | Porcentajes de participación de los socios | 2 | Alta |
| DP-05 | Base de cálculo de comisiones | 5–6 | Alta |
| DP-06 | Porcentajes y reglas de comisión | 6 | Alta |
| DP-07 | Política de descuentos y límites de autorización | 5 | Alta |
| DP-08 | Método de valoración de inventario | 3 y 7 | Media |
| DP-09 | Costeo de fabricación | 6 | Media |
| DP-10 | Política de stock negativo | 3 | Alta |
| DP-11 | Política de crédito y pagos parciales | 5 | Alta |
| DP-12 | Política de reservas | 3 | Media |
| DP-13 | Reglas de aprobación de compras y transferencias | 4 | Media |
| DP-14 | Reglas de aprobación de ventas y anulaciones | 5 | Alta |
| DP-15 | Distribución de utilidades y retiros de capital | Futuro | Baja |
| DP-16 | Obligatoriedad del documento de respaldo en capital | 2 | Media |
| DP-17 | Reglas de redondeo e impuestos por línea | 1 | Alta |
| DP-18 | Formatos de SKU interno y etiquetas | 3 | Media |
| DP-19 | Numeración documental, prefijos y reinicio anual | 1 | Media |
| DP-20 | Datos de la empresa, logo y textos legales | 1 | Alta |
| DP-21 | Retención de datos y de auditoría | 1 | Media |
| DP-22 | RPO/RTO y política de backups | 1 y 8 | Alta |
| DP-23 | Librería de datos en cliente (TanStack Query) | 1 | Baja |
| DP-24 | Row Level Security en PostgreSQL | Futuro | Baja |
| DP-25 | Estrategia de actualización en importación masiva | 3 | Media |
| DP-26 | Algoritmo y duración de tokens JWT | 1 | Media |
| DP-27 | MFA para roles críticos | Futuro | Media |
| DP-28 | Antivirus en archivos subidos | 1 | Media |
| DP-29 | Chromium en backend vs servicio de documentos separado | 1 | Media |
| DP-30 | Productos serializados con variantes | 3 | Media |
| DP-31 | Almacén por defecto y multi-almacén por sucursal | 2 | Media |
| DP-32 | Conversión entre unidades de medida | 3 | Media |
| DP-33 | Correo transaccional y canales de notificación | 1 y 7 | Baja |
| DP-34 | Ventana y límites de reasignación de vendedor | 5 | Media |
| DP-35 | Visibilidad de auditoría para roles no auditores | 1 | Baja |
| DP-36 | Nivel de aprobación para anular ventas | 5 | Alta |
| DP-37 | Modelo de entrega y entregas parciales | 5 | Alta |
| DP-38 | Representación de tránsito (ubicación `TRANSIT`) | 3 | Alta |
| DP-39 | Política de devoluciones y reingreso al inventario | 5 | Alta |
| DP-40 | Tipos y periodicidad de liquidación de comisiones | 6 | Media |
| DP-41 | Alcance de fabricación en el piloto | 6/8 | Media |
| DP-42 | Vigencia histórica de participaciones de socios | 2 | Media |
| DP-43 | Retención y expiración de claves de idempotencia | 1 | Media |
| DP-44 | Política de sesiones concurrentes | 1 | Media |
| DP-45 | Consistencia coordinada de backups BD + archivos | 8 | Alta |
| DP-46 | Segregación de funciones y aprobaciones independientes | 1/5 | Alta |

---

## Detalle

### DP-01 — Moneda base y monedas permitidas

- **Por qué:** §23 exige definir la moneda por configuración y no asumir conversiones. Afecta precios, costos, totales, comisiones y reportes.
- **Opciones:**
  - A. Una sola moneda base (recomendada para iniciar).
  - B. Multimoneda con tipo de cambio manual por documento.
  - C. Multimoneda con tabla de tipos de cambio y conversión automática.
- **Recomendación:** A en Fase 1, con `currency` en documentos y estructura preparada para B. No implementar C sin política contable.
- **Por defecto seguro:** una moneda base configurable; no se permiten conversiones.
- **Datos requeridos:** código ISO, símbolo, decimales, país.

### DP-02 — Zona horaria, locale y formato numérico

- **Por qué:** afecta fechas de negocio, cortes de caja, vencimientos y reportes.
- **Opciones:** `America/La_Paz` (probable por contexto), otra zona, o UTC en pantalla.
- **Recomendación:** almacenar UTC y operar con la zona de la empresa; confirmar zona exacta y formato (`1.234,56` vs `1,234.56`).
- **Por defecto seguro:** UTC en BD; presentación según configuración explícita.

### DP-03 — Régimen tributario, impuestos y facturación

- **Por qué:** §28 excluye asumir reglas tributarias. Impacta precios, totales, documentos y eventual integración fiscal.
- **Opciones:**
  - A. Sin impuestos en el sistema (solo registro comercial).
  - B. Impuestos configurables por producto/servicio con tasa y base.
  - C. Facturación electrónica integrada con proveedor autorizado.
- **Recomendación:** B con catálogo de impuestos deshabilitado hasta definición; C como fase posterior con integración específica.
- **Por defecto seguro:** campo de impuesto presente pero en 0 % y sin cálculos fiscales automáticos.

### DP-04 — Porcentajes de participación de los socios

- **Por qué:** §5 prohíbe asumir participaciones iguales; BR-020 exige suma 100 %.
- **Opciones:** definir porcentajes exactos por socio; o registrar capital comprometido y derivar el porcentaje.
- **Recomendación:** registrar ambos y validar coherencia; el porcentaje es dato maestro aprobado por gerencia.
- **Por defecto seguro:** no se crea ningún socio ni porcentaje; el módulo queda vacío hasta carga autorizada.
- **Bloquea:** reportes de capital y dashboard de socios.

### DP-05 — Base de cálculo de comisiones

- **Por qué:** §16 prohíbe asumir total, subtotal, utilidad o margen.
- **Opciones:**
  - A. Total de venta.
  - B. Subtotal sin impuestos.
  - C. Utilidad (precio − costo snapshot).
  - D. Margen porcentual.
  - E. Base configurable por regla (recomendada).
- **Recomendación:** E: el motor soporta las cuatro bases y cada regla declara la suya; la empresa define cuál usar.
- **Por defecto seguro:** ninguna comisión se genera hasta que exista al menos una regla activa aprobada.

### DP-06 — Porcentajes y reglas de comisión

- **Por qué:** §28 prohíbe inventar porcentajes.
- **Opciones:** porcentaje único por vendedor; por producto/categoría; escalonado por volumen; monto fijo por operación.
- **Recomendación:** cargar reglas reales aprobadas por escrito, con vigencia. El sistema no trae valores por defecto.
- **Por defecto seguro:** catálogo de reglas vacío; comisiones en 0 y estado `PENDING_APPROVAL` si se generan sin regla.

### DP-07 — Política de descuentos y límites de autorización

- **Por qué:** §28 y BR-120. Afecta ventas, cotizaciones y márgenes.
- **Opciones:** descuento libre; límite por rol; límite por porcentaje o monto; aprobación por gerencia sobre el límite.
- **Recomendación:** límite porcentual por rol con aprobación superior; registrar motivo del descuento.
- **Por defecto seguro:** descuento permitido solo con permiso explícito y motivo; sin límites definidos, todo descuento requiere aprobación.

### DP-08 — Método de valoración de inventario

- **Por qué:** §28. Afecta costo de ventas, margen, reportes y comisiones sobre utilidad.
- **Opciones:** costo promedio ponderado; FIFO; costo estándar.
- **Recomendación:** promedio ponderado por su simplicidad operativa; FIFO si se requiere trazabilidad de lotes; decidir antes de reportes financieros.
- **Por defecto seguro:** reportes de valorización marcados como informativos, sin asientos ni método oficial.

### DP-09 — Costeo de fabricación

- **Por qué:** §17 y §28. Define cómo se costea el producto terminado y se valoran mermas.
- **Opciones:** costo de materiales + mano de obra + indirectos; solo materiales; costo estándar.
- **Recomendación:** iniciar con costo de materiales + costos directos registrados manualmente; no asignar indirectos sin metodología.
- **Por defecto seguro:** módulo no implementado hasta aprobación del modelo.

### DP-10 — Política de stock negativo

- **Por qué:** §10.2 y §23. Por defecto prohibido; la excepción debe ser explícita.
- **Opciones:** prohibido siempre (recomendado); permitido con permiso y justificación; permitido por almacén.
- **Recomendación:** prohibido siempre; si el negocio lo requiere, habilitar por almacén con auditoría reforzada.
- **Por defecto seguro:** prohibido con constraint en base de datos.

### DP-11 — Política de crédito y pagos parciales

- **Por qué:** §9.1 y §15.3 prohíben asumir crédito, cuotas o condiciones.
- **Opciones:** pago total al confirmar; pagos parciales sin crédito formal; crédito con límite y vencimiento.
- **Recomendación:** modelar pagos parciales desde el inicio, pero no habilitar crédito ni vencimientos hasta definición.
- **Por defecto seguro:** venta confirmable con pago registrado; saldo pendiente visible; sin bloqueo por crédito.

### DP-12 — Política de reservas

- **Por qué:** §12.3 y §14. Debe ser explícita y configurable.
- **Opciones:** sin reservas; reserva manual con vencimiento; reserva automática al aprobar cotización (requiere decisión expresa).
- **Recomendación:** reserva manual con vencimiento configurable (p. ej. 48–72 h) y permiso dedicado.
- **Por defecto seguro:** reservas deshabilitadas; cotización nunca reserva.

### DP-13 — Reglas de aprobación de compras y transferencias

- **Por qué:** §13 y §28.
- **Opciones:** sin aprobación; aprobación por monto; aprobación por gerencia siempre; doble aprobación sobre umbral.
- **Recomendación:** aprobación por umbral configurable con roles definidos.
- **Por defecto seguro:** toda orden requiere aprobación de un rol superior al creador; transferencias entre sucursales requieren aprobación.

### DP-14 — Reglas de aprobación de ventas y anulaciones

- **Por qué:** §15.2 y §28. La anulación impacta inventario y comisiones.
- **Opciones:** venta directa sin aprobación; aprobación sobre descuento o monto; anulación por gerencia.
- **Recomendación:** venta directa permitida; anulación siempre con aprobación y motivo (ver DP-36).
- **Por defecto seguro:** anulación solo con permiso `sales.sale.cancel` y motivo obligatorio.

### DP-15 — Distribución de utilidades y retiros de capital

- **Por qué:** §5 lo excluye explícitamente hasta definición.
- **Opciones:** no implementar; distribución proporcional; distribución por acuerdo; retiros con preaviso.
- **Recomendación:** no implementar en el alcance actual; dejar el modelo preparado (`direction` en movimientos).
- **Por defecto seguro:** funcionalidad ausente; ningún cálculo de utilidades.

### DP-16 — Obligatoriedad del documento de respaldo en movimientos de capital

- **Por qué:** §5.1 lo lista como campo; su obligatoriedad es una decisión.
- **Opciones:** obligatorio siempre; obligatorio sobre cierto monto; opcional con justificación.
- **Recomendación:** obligatorio para aportaciones y ajustes; opcional para movimientos menores con motivo.
- **Por defecto seguro:** campo visible y recomendado; no bloquea el registro hasta definición.

### DP-17 — Reglas de redondeo e impuestos por línea

- **Por qué:** evita discrepancias de centavos entre líneas, totales y documentos.
- **Opciones:** redondeo por línea y suma; cálculo sobre total; redondeo bancario vs comercial.
- **Recomendación:** calcular por línea, redondear a 2 decimales y sumar; documentar la regla en el contrato de API.
- **Por defecto seguro:** redondeo comercial a 2 decimales por línea; sin impuestos activos.

### DP-18 — Formatos de SKU interno y etiquetas

- **Por qué:** §11.4. Los ejemplos son referenciales, no obligatorios.
- **Opciones:** prefijo por categoría (`REP-0001`); prefijo por taller (`FAB-SOP-0001`); secuencia por año.
- **Recomendación:** patrón configurable por categoría con separador y padding; etiqueta A4 y térmica 50×30 mm.
- **Por defecto seguro:** SKU manual obligatorio; generación automática deshabilitada.

### DP-19 — Numeración documental, prefijos y reinicio anual

- **Por qué:** §18 y operación real. Afecta correlativos y auditoría.
- **Opciones:** correlativo global; por sucursal; por año; prefijo por tipo.
- **Recomendación:** por sucursal y por año, con prefijo por tipo (`VTA`, `COT`, `OC`, `REC`, `TRF`).
- **Por defecto seguro:** correlativo por tipo y año, sin prefijo hasta configuración.

### DP-20 — Datos de la empresa, logo y textos legales

- **Por qué:** documentos, PDF y encabezados requieren datos reales.
- **Datos requeridos:** razón social, NIT, dirección, teléfonos, correo, logo en alta resolución, textos de pie, firmas autorizadas.
- **Por defecto seguro:** documentos se generan con marcadores pendientes, nunca con datos inventados.

### DP-21 — Retención de datos y de auditoría

- **Por qué:** §21 y §25. Impacta almacenamiento y obligaciones legales.
- **Opciones:** 5 años; 10 años; indefinido para documentos comerciales.
- **Recomendación:** auditoría ≥ 5 años; documentos comerciales y movimientos de inventario permanentes.
- **Por defecto seguro:** no se purga nada automáticamente salvo tokens y notificaciones.

### DP-22 — RPO/RTO y política de backups

- **Por qué:** §25 exige estrategia y verificación. Define costo y arquitectura.
- **Opciones:** RPO 24 h (backup diario); RPO 1 h (WAL/PITR); RTO 4 h u 8 h.
- **Recomendación:** iniciar con diario + verificación semanal; evaluar PITR si el volumen lo justifica.
- **Por defecto seguro:** backup diario, retención 7/4/6, copia externa, restauración probada.

### DP-23 — Librería de datos en cliente

- **Por qué:** §2 limita tecnologías; añadir dependencias requiere justificación.
- **Opciones:** fetch nativo + estado local (sin dependencia); TanStack Query; SWR.
- **Recomendación:** iniciar sin dependencia; adoptar TanStack Query solo si la pantalla de ventas lo requiere, con aprobación.
- **Por defecto seguro:** no se instala.

### DP-24 — Row Level Security en PostgreSQL

- **Por qué:** defensa adicional para alcance por sucursal.
- **Opciones:** solo autorización en aplicación (actual); RLS adicional.
- **Recomendación:** mantener aplicación como autoridad en Fase 1; evaluar RLS si crece el equipo o el riesgo.
- **Por defecto seguro:** sin RLS.

### DP-25 — Estrategia de actualización en importación masiva

- **Por qué:** §24 prohíbe modificar productos existentes sin estrategia explícita.
- **Opciones:** solo crear y rechazar duplicados; actualizar campos seleccionados; actualización completa con confirmación.
- **Recomendación:** solo crear en la primera importación; actualización selectiva en una segunda etapa con vista previa de cambios.
- **Por defecto seguro:** duplicados se reportan y no se modifican.

### DP-26 — Algoritmo y duración de tokens JWT

- **Por qué:** equilibrio entre seguridad y operación.
- **Opciones:** HS256 con secreto rotable (simple); RS256 con par de claves (mejor para múltiples servicios).
- **Recomendación:** HS256 en monolito con secreto de 256 bits; migrar a RS256 si se extraen módulos.
- **Por defecto seguro:** HS256, access 15 min, refresh 7 días con rotación.

### DP-27 — MFA para roles críticos

- **Por qué:** superadministrador y finanzas son objetivos de alto valor.
- **Opciones:** sin MFA; TOTP para roles críticos; obligatorio para todos.
- **Recomendación:** TOTP obligatorio para superadministrador y finanzas en una fase posterior.
- **Por defecto seguro:** sin MFA en Fase 1; documentado como evolución.

### DP-28 — Antivirus en archivos subidos

- **Por qué:** §19 exige protección contra archivos maliciosos.
- **Opciones:** validación MIME/extensión/tamaño; añadir ClamAV en contenedor.
- **Recomendación:** iniciar con validación estricta y cuarentena; añadir ClamAV si se reciben archivos externos.
- **Por defecto seguro:** validación estricta + descarga forzada + sin ejecución.

### DP-29 — Chromium en backend vs servicio de documentos separado

- **Por qué:** Puppeteer consume memoria y CPU; puede afectar la API.
- **Opciones:** mismo contenedor; contenedor `documents` separado; servicio externo.
- **Recomendación:** mismo contenedor en Fase 1 con límites de recursos; separar si se degrada la API.
- **Por defecto seguro:** límites de memoria y cola de generación para evitar picos.

### DP-30 — Productos serializados con variantes

- **Por qué:** ¿una bota talla 40 es variante con serial, o producto serializado? Afecta el modelo.
- **Opciones:** serializado sin variantes (unidad = producto); variante + serial (unidad referencia variante).
- **Recomendación:** permitir `product_units.variant_id` y tratar cada combinación como unidad trazable; definir qué productos lo requieren. **〔v1.1〕** La variante no se convierte en producto padre; la unidad puede referenciar producto + variante + serial.
- **Por defecto seguro:** variantes sin serial; serializados sin variantes.

### DP-31 — Almacén por defecto y multi-almacén por sucursal

- **Por qué:** agiliza ventas y recepciones; evita selección ambigua.
- **Opciones:** un almacén por sucursal; varios con uno por defecto; selección obligatoria siempre.
- **Recomendación:** varios almacenes con uno marcado por defecto por sucursal.
- **Por defecto seguro:** selección obligatoria; sin valor implícito.

### DP-32 — Conversión entre unidades de medida

- **Por qué:** comprar en cajas y vender en unidades requiere factor de conversión.
- **Opciones:** sin conversión (una UoM por producto); factor fijo por producto; tabla de conversiones.
- **Recomendación:** una UoM base por producto con factor opcional de compra; sin conversiones complejas en Fase 1.
- **Por defecto seguro:** sin conversión; cantidades en la UoM del producto.

### DP-33 — Correo transaccional y canales de notificación

- **Por qué:** §14 menciona enviar cotización al cliente; §20 notificaciones internas.
- **Opciones:** sin envío (solo PDF descargable); SMTP propio; proveedor transaccional.
- **Recomendación:** PDF descargable en Fase 1; SMTP configurable después; notificaciones internas en la app.
- **Por defecto seguro:** sin envío automático de correos.

### DP-34 — Ventana y límites de reasignación de vendedor

- **Por qué:** §8.1 permite reasignar; falta definir hasta cuándo y con qué efecto.
- **Opciones:** sin límite; dentro del mismo mes; antes de liquidar comisión; con aprobación de gerencia.
- **Recomendación:** permitir con aprobación y motivo; si la comisión ya se pagó, generar ajuste (BR-036).
- **Por defecto seguro:** reasignación solo con permiso y motivo; sin límite temporal hasta definición.

### DP-35 — Visibilidad de auditoría para roles no auditores

- **Por qué:** la auditoría puede contener datos sensibles.
- **Opciones:** solo auditor/administrador; gerencia con vista resumida; cada usuario ve su propio historial.
- **Recomendación:** auditor y administrador completos; gerencia resumida; usuario solo sus acciones.
- **Por defecto seguro:** acceso completo solo a `AUDITOR` y `SUPER_ADMIN`.

### DP-36 — Nivel de aprobación para anular ventas

- **Por qué:** la anulación afecta inventario, pagos y comisiones.
- **Opciones:** el mismo vendedor; responsable de sucursal; gerencia; doble aprobación.
- **Recomendación:** responsable de sucursal o superior, con motivo obligatorio y auditoría.
- **Por defecto seguro:** permiso `sales.sale.cancel` restringido a responsables y superiores.

### DP-37 — Modelo de entrega y entregas parciales 〔v1.1〕

- **Por qué:** §4.1 exige separar venta, pago y entrega. Confirmar una venta no puede descontar stock ni asumir entrega.
- **Opciones:**
  - A. Una entrega por venta, total o parcial.
  - B. Múltiples entregas parciales con remitos independientes (recomendada).
  - C. Salida inmediata al confirmar venta (descartada: stock ficticio).
- **Recomendación:** B; `sale_deliveries` con líneas y estados `DRAFT`/`CONFIRMED`/`CANCELLED`; la salida ocurre al confirmar cada entrega. Venta de mostrador: entrega creada y confirmada en el mismo flujo, como registro separado.
- **Por defecto seguro:** la venta confirmada no mueve stock; sin entrega no hay salida; no se entrega más de lo vendido.
- **Impacto:** ventas, inventario, documentos, reportes, comisiones (base devengada).

### DP-38 — Representación de tránsito 〔v1.1〕

- **Por qué:** una unidad en tránsito debe tener ubicación lógica inequívoca y no estar disponible en origen ni destino.
- **Opciones:**
  - A. Ubicación de sistema `TRANSIT` y movimientos origen→tránsito→destino (recomendada).
  - B. Estado `IN_TRANSIT` sin ubicación, con saldo fuera de almacenes (menos auditable).
- **Recomendación:** A; una ubicación `TRANSIT` por empresa, `is_system=true`, `allow_operations=false`; el total físico se conserva y `quantity_in_transit` se deriva.
- **Por defecto seguro:** sin ubicación `TRANSIT`, no se permite enviar transferencias.
- **Impacto:** almacenes, transferencias, saldos, reportes.

### DP-39 — Política de devoluciones y reingreso 〔v1.1〕

- **Por qué:** no se puede reincorporar stock sin recepción física; anulación y devolución son procesos distintos.
- **Opciones:**
  - A. Devolución con recepción + inspección + disposición por línea (recomendada).
  - B. Reingreso automático al aprobar la devolución (descartado).
  - C. Sin devoluciones: solo notas comerciales (insuficiente).
- **Recomendación:** A; disposiciones `RESTOCK`, `REPAIR`, `DAMAGED`, `SCRAP`; solo `RESTOCK` vuelve a `AVAILABLE`; devolución a proveedor como salida confirmada.
- **Por defecto seguro:** devoluciones deshabilitadas hasta aprobar la política; anulación después de entrega bloqueada.
- **Impacto:** ventas, compras, inventario, documentos, comisiones.

### DP-40 — Tipos y periodicidad de liquidación de comisiones 〔v1.1〕

- **Por qué:** §4.3 prohíbe asumir una liquidación única mensual o una única comisión por línea.
- **Opciones:** periodicidad semanal, quincenal, mensual, por proyecto; liquidaciones `REGULAR`, `EXTRAORDINARY`, `ADJUSTMENT`.
- **Recomendación:** parametrizar periodo y tipo; UNIQUE(`seller_id`, `period_start`, `period_end`, `settlement_type`); permitir varios conceptos por línea.
- **Por defecto seguro:** sin liquidaciones hasta que existan reglas y periodos aprobados.
- **Impacto:** comisiones, finanzas, reportes.

### DP-41 — Alcance de fabricación en el piloto 〔v1.1〕

- **Por qué:** §17 exige aprobar el modelo; implementar fabricación completa puede retrasar el piloto.
- **Opciones:**
  - A. Sin fabricación en el piloto; productos fabricados se cargan como inventario inicial.
  - B. Fabricación mínima: BOM, orden, consumo y entrada (recomendada si se venden productos propios).
  - C. Fabricación completa con costeo, mermas y reproceso.
- **Recomendación:** B para el piloto; C en fase posterior con DP-09 resuelto.
- **Por defecto seguro:** sin módulo de fabricación; no se inventan costos ni recetas.
- **Impacto:** catálogo, inventario, costos, roadmap.

### DP-42 — Vigencia histórica de participaciones 〔v1.1〕

- **Por qué:** §7 exige conservar la historia de cambios societarios; un campo mutable la pierde.
- **Opciones:** historial con `valid_from`/`valid_to` (recomendada); campo único con auditoría; snapshot anual.
- **Recomendación:** historial con vigencia, sin solapamiento por socio, suma 100 % validada por fecha efectiva, aprobación y respaldo documental.
- **Por defecto seguro:** sin socios ni porcentajes hasta carga autorizada.
- **Impacto:** socios, capital, reportes, dashboard.

### DP-43 — Retención de claves de idempotencia 〔v1.1〕

- **Por qué:** §6.1 exige idempotencia real; las claves no pueden crecer indefinidamente.
- **Opciones:** 24 h, 48 h (recomendada), 7 días; purga por job.
- **Recomendación:** 48 h configurable; conservar la respuesta mientras la clave esté vigente; auditar reutilizaciones con contenido distinto.
- **Por defecto seguro:** 48 h; purga diaria; nunca se reutiliza una clave con otro contenido.
- **Impacto:** backend, base de datos, operación.

### DP-44 — Política de sesiones concurrentes 〔v1.1〕

- **Por qué:** §8 exige definir el comportamiento ante múltiples sesiones.
- **Opciones:** sesión única; límite configurable (recomendada, 5 por defecto); sin límite.
- **Recomendación:** límite configurable, revocar la más antigua, visor de sesiones activas y cierre remoto.
- **Por defecto seguro:** 5 sesiones activas por usuario; al exceder, se revoca la más antigua con auditoría.
- **Impacto:** auth, seguridad, soporte.

### DP-45 — Consistencia coordinada de backups 〔v1.1〕

- **Por qué:** un dump de BD y un `rsync` de archivos en momentos distintos pueden ser incoherentes.
- **Opciones:**
  - A. Ventana de mantenimiento breve con escrituras detenidas (recomendada).
  - B. Dump + sincronización con manifest y reconciliación posterior, aceptando delta.
  - C. Snapshot del sistema de archivos y de la BD (requiere soporte del proveedor).
- **Recomendación:** A para backups diarios; B como respaldo; manifest con checksums y verificación de restauración.
- **Por defecto seguro:** no se declara un backup válido sin restauración y verificación de archivos.
- **Impacto:** infraestructura, operación, RPO/RTO.

### DP-46 — Segregación de funciones y aprobaciones independientes 〔v1.1〕

- **Por qué:** §8 exige evitar que un usuario cree y apruebe la misma operación sensible.
- **Opciones:** creador ≠ aprobador siempre; por umbral de monto; solo para operaciones críticas (recomendada); sin restricción.
- **Recomendación:** creador ≠ aprobador en compras, ajustes, devoluciones, liquidaciones y capital; umbrales por monto configurables; excepción con permiso `force_approve` y auditoría.
- **Por defecto seguro:** aprobación independiente activa en operaciones críticas; sin umbrales inventados.
- **Impacto:** permisos, compras, inventario, comisiones, capital, auditoría.

---

## Formato para registrar la decisión

Toda aprobación se registra en [decision-log.md](../decisions/decision-log.md) con:

| Campo | Contenido |
|---|---|
| ID | DP-xx |
| Fecha | ISO |
| Aprobado por | Nombre y rol |
| Decisión | Opción elegida |
| Justificación | Motivo empresarial |
| Impacto | Módulos, migraciones, reportes afectados |
| Vigencia | Desde/hasta o indefinida |

El registro central es la fuente canónica del estado (`PENDIENTE`, `APROBADA`, `RECHAZADA`, `DIFERIDA`).
