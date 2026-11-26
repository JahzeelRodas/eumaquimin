# Riesgos del Proyecto

**EUMAQUIMIN ERP — Arquitectura v1.2 — Fase 0 (Revisión definitiva)**
**Fecha de revisión:** 2026-11-24
**Escala:** Probabilidad (P) y Impacto (I) = Alta / Media / Baja. **Severidad** = combinación.
**Responsable:** se asigna al inicio de cada fase.

---

## 1. Resumen ejecutivo

| Categoría | Total | Impacto alto | Críticos (P alta + I alto) |
|---|---|---|---|
| Seguridad | 7 | 6 | R-SEC-01 |
| Datos e integridad | 13 | 12 | — |
| Técnicos | 8 | 3 | — |
| Funcionales / negocio | 6 | 5 | R-NEG-01 |
| Operativos / infraestructura | 7 | 7 | — |
| Proyecto | 4 | 3 | R-PRY-01, R-PRY-04 |

**Total: 45 riesgos.** Los riesgos de impacto alto requieren mitigación antes de la fase indicada; los críticos bloquean el avance mientras estén abiertos.

---

## 2. Seguridad

| ID | Riesgo | P | I | Mitigación | Fase |
|---|---|---|---|---|---|
| R-SEC-01 | Credenciales reales del VPS, correo y dominio almacenadas en texto plano en `importanteDatos.txt` en la raíz del proyecto. Riesgo de filtración si el repositorio se comparte o versiona. | Alta | Alta | Rotar todas las credenciales antes de la Fase 1; mover secretos a gestor/`.env` fuera del repo; añadir a `.gitignore`; purgar del historial si ya se versionó; no reproducir credenciales en documentación ni tickets. **Estado v1.2: ABIERTO.** El directorio no es Git y no se hallaron copias en `docs/`, pero el archivo sigue en disco y no hay constancia de rotación. | 0 → 1 (inmediato) |
| R-SEC-02 | Usuario sin permiso accede a costos, márgenes, capital o comisiones. | Media | Alta | Permiso transversal `view_financial`; filtrado de campos en backend; pruebas negativas por rol; auditoría de consultas sensibles. | 1 |
| R-SEC-03 | Robo de sesión por XSS o token expuesto. | Media | Alta | Cookies `httpOnly` + CSP estricta + prohibición de `dangerouslySetInnerHTML` con datos de usuario; rotación y detección de reuso de refresh. | 1 |
| R-SEC-04 | Upload de archivo malicioso o ejecución desde el directorio de archivos. | Media | Alta | Validación MIME real, extensión, tamaño; nombres aleatorios; descarga forzada; directorio fuera del webroot; evaluación de ClamAV (DP-28). | 1 |
| R-SEC-05 | Fuerza bruta o credential stuffing sobre el login. | Alta | Media | Rate limiting por IP y cuenta, bloqueo progresivo, mensajes genéricos, monitoreo de intentos fallidos. | 1 |
| R-SEC-06 | **〔v1.1〕** El rol auditor o una consulta de auditoría expone importes, costos o capital sin `view_financial`. | Media | Alta | Redacción de campos financieros en `before_data`/`after_data` y exportaciones; auditor sin `Fi` por defecto; pruebas negativas; revisión de documentos generados. | 1 |
| R-SEC-07 | **〔v1.1〕** Un usuario crea y aprueba la misma operación sensible (compra, ajuste, devolución, liquidación, capital), habilitando fraude. | Media | Alta | `@RequireDifferentUser()` y validación de dominio; umbrales por monto (DP-46); excepción auditada con `force_approve`; reporte de aprobaciones atípicas. | 1 → 6 |

---

## 3. Datos e integridad

| ID | Riesgo | P | I | Mitigación | Fase |
|---|---|---|---|---|---|
| R-DAT-01 | Saldo de inventario inconsistente con el kardex por escrituras no transaccionales o concurrencia. | Media | Alta | Toda escritura vía `InventoryService`; ledger + saldo en la misma transacción; locks ordenados; constraints; job de reconciliación con alerta. | 3 |
| R-DAT-02 | Duplicados de productos, SKU o códigos durante la importación de ~1.000 productos. | Alta | Media | Vista previa obligatoria, detección de duplicados, informe de errores, importación por lotes, UNIQUE en BD, sin sobrescritura automática (DP-25). | 3 |
| R-DAT-03 | Sobrevender la última unidad por dos confirmaciones/entregas simultáneas. | Media | Alta | Idempotencia + bloqueo de saldo/unidad + CHECK de no negativo + pruebas de concurrencia. | 5 |
| R-DAT-04 | Documento histórico alterado porque se regenera con datos actuales. | Media | Alta | Snapshot JSON y snapshots de línea; el documento generado se almacena y no se recalcula. | 4–5 |
| R-DAT-05 | Pérdida de historia por borrado físico de ventas, movimientos o auditoría. | Baja | Alta | Prohibición de borrado en entidades transaccionales; triggers de inmutabilidad; permisos restringidos; auditoría. | 1 → 3 |
| R-DAT-06 | **〔v1.1〕** Doble descuento de reservas: disponibilidad serializada calculada como `on_hand − reserved` además de unidades `AVAILABLE`. | Media | Alta | Una sola fuente de verdad por modalidad; disponibilidad serializada = conteo `AVAILABLE`; pruebas del caso 8 + 2 = 8; revisión de consultas y reportes. | 3 → 5 |
| R-DAT-07 | **〔v1.1〕** Movimiento de inventario o venta duplicado por reintento del cliente o timeout de red. | Media | Alta | Entidad central `idempotency_keys` con `request_hash`; UNIQUE por usuario/operación; replay de respuesta; pruebas de reintento. | 1 → 6 |
| R-DAT-08 | **〔v1.1〕** Reversión aplicada dos veces o en la misma dirección que el movimiento original. | Media | Alta | UNIQUE de `reversal_of_movement_id`; CHECK/trigger de dirección opuesta; prohibición de revertir un reverso; pruebas. | 3 |
| R-DAT-09 | **〔v1.1〕** Devolución que reingresa stock sin recepción física o sin inspección, creando stock ficticio. | Media | Alta | Devolución con estados `RECEIVED`→`INSPECTED`→`CLOSED`; solo `RESTOCK` vuelve a `AVAILABLE`; anulación posterior a entrega bloqueada; pruebas. | 5 |
| R-DAT-10 | **〔v1.1〕** Transferencia parcialmente recibida cerrada de forma incorrecta, duplicando o perdiendo unidades. | Media | Alta | Cierre con diferencias por línea; `quantity_damaged`/`quantity_written_off`; movimientos desde `TRANSIT`; CHECK de suma ≤ enviado; conciliación. | 3 |
| R-DAT-11 | **〔v1.1〕** Comisión duplicada por múltiples reglas, reasignación o recálculo. | Media | Alta | UNIQUE parcial por línea/regla/vendedor; conceptos explícitos; comisiones definitivas en Fase 6; ajustes en lugar de edición; pruebas de concurrencia con liquidación. | 6 |
| R-DAT-12 | **〔v1.2〕** Una reserva serializada vencida mantiene la unidad bloqueada si el job de expiración no ejecutó, y una nueva reserva choca con el índice único. | Media | Alta | Disponibilidad con estado efectivo; resolución de vencidas en la misma transacción; reloj `now()` de PostgreSQL; job solo de mantenimiento; prueba del caso vencida + nueva reserva. | 3 |
| R-DAT-13 | **〔v1.2〕** Tránsito ambiguo o doble conteo: unidades disponibles en origen y destino, o cierre de transferencia con unidades sin disposición. | Media | Alta | Ubicación de sistema `TRANSIT`; movimientos origen→tránsito→destino; `pending = 0` al cerrar; dañado/baja explícitos; trazabilidad por línea; reversión conjunta. | 3 |

---

## 4. Técnicos

| ID | Riesgo | P | I | Mitigación | Fase |
|---|---|---|---|---|---|
| R-TEC-01 | Deadlocks y fallos de serialización en operaciones concurrentes de inventario/ventas. | Media | Alta | Orden de bloqueo por `id`; reintentos con backoff; transacciones cortas; pruebas de concurrencia; monitoreo de errores `40P01`/`40001`. | 3–5 |
| R-TEC-02 | Acoplamiento entre módulos que impida la extracción futura. | Media | Media | Fachadas públicas, prohibición de importar repositorios ajenos, revisión de dependencias en PR, eventos de dominio. | 1 → 8 |
| R-TEC-03 | Reportes y dashboard lentos con gran volumen. | Media | Media | Índices por patrón de consulta, agregaciones en SQL, paginación server-side, límites de rango y `statement_timeout`. | 7 |
| R-TEC-04 | Chromium para PDF consume memoria y degrada la API. | Media | Media | Límites de recursos, cola de generación, evaluación de servicio separado (DP-29). | 1 |
| R-TEC-05 | Deriva entre el contrato OpenAPI y el frontend. | Media | Baja | Tipos derivados del contrato, validación en CI, pruebas E2E. | 1 → 8 |
| R-TEC-06 | **〔v1.1〕** Idempotencia insuficiente: columnas sueltas que no cubren todas las operaciones críticas ni detectan contenido distinto. | Media | Alta | Entidad central, interceptor, `request_hash`, UNIQUE, replay y pruebas de reintento/concurrencia. | 1 → 6 |
| R-TEC-07 | **〔v1.2〕** `sequence_number` duplicado o desordenado por concurrencia o por `max()+1` sin bloqueo. | Media | Alta | `UPDATE last_sequence ... RETURNING` bajo lock del saldo; UNIQUE por producto/variante/ubicación/secuencia; prueba de dos movimientos concurrentes. | 3 |
| R-TEC-08 | **〔v1.2〕** Deriva entre el esquema Prisma y las constraints reales (`NULLS NOT DISTINCT`, índices parciales, triggers) por no usar SQL personalizado. | Media | Media | Migraciones SQL versionadas; CI desde base limpia; `migrate diff`; pruebas de constraints; prohibido `db push` en staging/producción. | 1 → 3 |

---

## 5. Funcionales y de negocio

| ID | Riesgo | P | I | Mitigación | Fase |
|---|---|---|---|---|---|
| R-NEG-01 | Reglas clave (comisiones, descuentos, crédito, impuestos) no definidas a tiempo y bloquean desarrollo. | Alta | Alta | Lista priorizada de DP; comportamiento por defecto seguro; desarrollo de lo no dependiente; reuniones de definición antes de cada fase. | 1 → 6 |
| R-NEG-02 | Comisiones calculadas sobre una base distinta a la esperada por la empresa. | Media | Alta | Base configurable, snapshot de regla y base, revisión con finanzas antes de generar pagos. | 5–6 |
| R-NEG-03 | Reasignación de vendedor usada para manipular comisiones. | Media | Alta | Motivo obligatorio, permiso restringido, historial inmutable, auditoría y reporte de reasignaciones. | 5 |
| R-NEG-04 | Expectativa de facturación fiscal no incluida en el alcance. | Media | Alta | Aclarar alcance (DP-03); documentar que el sistema no emite factura fiscal certificada en esta etapa. | 0 |
| R-NEG-05 | Datos maestros incompletos (categorías, marcas, unidades) que impiden operar. | Media | Media | Plan de carga inicial, catálogos mínimos acordados, validaciones de importación. | 2–3 |
| R-NEG-06 | **〔v1.1〕** Fabricación sin trazabilidad de materiales, WIP, merma o reproceso, con costos inventados. | Media | Alta | BOM versionada, orden con almacenes, movimientos con `manufacturing_order_id`, merma explícita; costeo pendiente (DP-09); alcance de piloto (DP-41). | 6 |

---

## 6. Operativos e infraestructura

| ID | Riesgo | P | I | Mitigación | Fase |
|---|---|---|---|---|---|
| R-OPS-01 | Backup que nunca se prueba y falla al restaurar. | Media | Alta | Verificación de restauración programada; acta de prueba; alerta si falla; retención externa. | 1 → 8 |
| R-OPS-02 | VPS único: caída de hardware deja el sistema inoperativo. | Media | Alta | Aceptar RNF-04 (99,0 % best-effort); backups externos; runbook de recuperación; evaluar redundancia futura. No se promete HA. | 8 |
| R-OPS-03 | Disco lleno por archivos, backups o auditoría. | Media | Alta | Alertas al 80 %, retención configurable, compresión, particionado de auditoría, monitoreo. | 8 |
| R-OPS-04 | Certificado TLS vencido por fallo de renovación. | Baja | Alta | Renovación automática + monitoreo de expiración + alerta a 15 días. | 1 → 8 |
| R-OPS-05 | Acceso SSH comprometido por configuración débil. | Media | Alta | Solo clave, root deshabilitado, firewall, fail2ban, puerto restringido, rotación de credenciales (R-SEC-01). | 1 |
| R-OPS-06 | **〔v1.1〕** Backup de base de datos y archivos tomados en momentos distintos: referencias a archivos inexistentes o viceversa. | Media | Alta | Ventana de mantenimiento breve; manifest con checksums; verificación de `stored_files` tras restaurar; reconciliación documentada (DP-45). | 8 |
| R-OPS-07 | **〔v1.2〕** Desplegar en un VPS existente sin inspeccionar servicios, puertos o datos, interrumpiendo otros sistemas. | Media | Alta | Inspección previa obligatoria; plan de cambios presentado; autorización expresa; backup previo; no tocar servicios ajenos. | 1 → 8 |

---

## 7. Proyecto y proceso

| ID | Riesgo | P | I | Mitigación | Fase |
|---|---|---|---|---|---|
| R-PRY-01 | Intentar construir todo el sistema de una vez y retrasar la entrega de valor. | Alta | Alta | Fases con entregables verificables y criterios de aceptación; no iniciar una fase sin cerrar la anterior. | Todas |
| R-PRY-02 | Módulos marcados como terminados sin pruebas reales. | Media | Alta | Definition of Done; quality gates; pruebas de los 18 flujos; prohibición de datos simulados en producción. | Todas |
| R-PRY-03 | Cambios de alcance sin control que rompen el modelo de datos ya migrado. | Media | Media | Registro de decisiones; migraciones expand–contract; revisión de impacto antes de aceptar cambios. | Todas |
| R-PRY-04 | **〔v1.2〕** Iniciar Fase 1 sin aprobar las seis DP del gate, sin rotar credenciales o sin confirmación del stack. | Alta | Alta | Gate documentado y verificado; decisión BLOQUEADO en el informe v1.2; no se escribe código hasta aprobación explícita. | 0 → 1 |

---

## 8. Matriz de calor (resumen)

| Impacto ↓ / Probabilidad → | Baja | Media | Alta |
|---|---|---|---|
| **Alta** | R-DAT-05, R-OPS-04 | R-SEC-02, R-SEC-03, R-SEC-04, R-SEC-06, R-SEC-07, R-DAT-01, R-DAT-03, R-DAT-04, R-DAT-06, R-DAT-07, R-DAT-08, R-DAT-09, R-DAT-10, R-DAT-11, R-DAT-12, R-DAT-13, R-TEC-01, R-TEC-06, R-TEC-07, R-NEG-02, R-NEG-03, R-NEG-04, R-NEG-06, R-OPS-01, R-OPS-02, R-OPS-03, R-OPS-05, R-OPS-06, R-OPS-07, R-PRY-02 | **R-SEC-01, R-NEG-01, R-PRY-01, R-PRY-04** |
| **Media** | — | R-TEC-02, R-TEC-03, R-TEC-04, R-TEC-08, R-NEG-05, R-PRY-03 | R-DAT-02, R-SEC-05 |
| **Baja** | R-TEC-05 | — | — |

**Atención inmediata:** R-SEC-01 (credenciales expuestas), R-NEG-01 (decisiones de negocio pendientes) y R-PRY-04 (inicio de Fase 1 sin gate).
**Atención antes de Fase 3/5:** R-DAT-06, R-DAT-07, R-DAT-08, R-DAT-09, R-DAT-10, R-DAT-12, R-DAT-13, R-TEC-07, R-SEC-06, R-SEC-07.

---

## 9. Riesgos aceptados conscientemente

| Riesgo | Condición de aceptación |
|---|---|
| Sin alta disponibilidad (VPS único) | Aceptado si la empresa tolera hasta 8 h de interrupción (RTO, DP-22); disponibilidad 99,0 % best-effort |
| Sin MFA en Fase 1 | Aceptado con contraseñas fuertes, bloqueo y auditoría; revisar en Fase 8 (DP-27) |
| Sin valoración oficial de inventario | Aceptado hasta DP-08; reportes marcados como informativos |
| Sin facturación electrónica | Aceptado hasta DP-03; documentos comerciales internos |
| Devoluciones deshabilitadas hasta DP-39 | Aceptado; anulación posterior a entrega bloqueada |
| Sin fabricación en el piloto si DP-41 elige A | Aceptado; productos fabricados se cargan como inventario inicial |

---

## 10. Seguimiento

- Revisión de riesgos al cierre de cada fase.
- Un riesgo crítico abierto bloquea el paso a la siguiente fase.
- Los riesgos nuevos se registran aquí con ID correlativo y responsable.
