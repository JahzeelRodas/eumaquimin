# Roadmap del Proyecto

**EUMAQUIMIN ERP — Arquitectura v1.2 — Fase 0 (Revisión definitiva)**
**Fecha de revisión:** 2026-11-24
**Estado actual:** Fase 0 revisada a v1.2. **BLOQUEADA para Fase 1** hasta aprobar DP-01, DP-02, DP-19, DP-20, DP-22 y DP-26, y cerrar R-SEC-01.
**Base:** §29 del requerimiento y §10 de la revisión correctiva

---

## 1. Enfoque

Desarrollo incremental por fases con **entregables verificables**. Ninguna fase comienza sin:

1. Criterios de aceptación de la fase anterior cumplidos.
2. Decisiones pendientes que la bloquean aprobadas (ver [decision-log](../decisions/decision-log.md)).
3. Riesgos críticos abiertos mitigados.

No se desarrolla el sistema completo de una vez (§29). Cada fase termina en un estado desplegable en staging y, cuando aplique, en producción.

---

## 2. Supuestos de planificación

| Supuesto | Valor |
|---|---|
| Equipo | 1 desarrollador full-stack senior + 1 frontend (parcial) + QA (parcial) + revisión funcional del negocio |
| Dedicación | Tiempo completo del senior; parcial del resto |
| Duración estimada | 26–34 semanas (~6–8 meses) desde la aprobación |
| Entregas | Cada fase en staging; piloto en producción a partir de Fase 5 y cierre en Fase 8 |
| Buffer | 15 % por fase para imprevistos y cambios de alcance controlados |

Las estimaciones son **indicativas** y se recalibran al cierre de cada fase. **〔v1.1〕** No se usan fechas absolutas: el calendario se cuenta desde la aprobación de la Fase 0.

---

## 3. Visión general

```mermaid
gantt
    title Roadmap relativo (ejemplo si se aprueba el 2026-12-01)
    dateFormat  YYYY-MM-DD
    axisFormat  %m/%y
    section Fundación
    Fase 0 Arquitectura        :done, f0, 2026-11-24, 1w
    Fase 1 Fundación           :f1, 2026-12-01, 4w
    section Negocio base
    Fase 2 Estructura          :f2, after f1, 3w
    Fase 3 Productos e inv.    :f3, after f2, 5w
    section Comercial
    Fase 4 Compras             :f4, after f3, 4w
    Fase 5 Ventas/Entregas     :f5, after f4, 6w
    Fase 6 Comisiones/Fabric.  :f6, after f5, 4w
    section Cierre
    Fase 7 Reportes/Dashboard  :f7, after f6, 3w
    Fase 8 Pruebas/Producción  :f8, after f7, 4w
```

| Fase | Semanas (acumuladas) | Duración |
|---|---|---|
| 1 | 1–4 | 4 |
| 2 | 5–7 | 3 |
| 3 | 8–12 | 5 |
| 4 | 13–16 | 4 |
| 5 | 17–22 | 6 |
| 6 | 23–26 | 4 |
| 7 | 27–29 | 3 |
| 8 | 30–33 | 4 |

Total: **30–34 semanas** con el equipo supuesto. La Fase 5 crece de 5 a 6 semanas por entregas y devoluciones.

---

## 4. Fases

### Fase 0 — Análisis y arquitectura ✅

- **Duración:** 2 semanas (revisión documental v1.2 completada).
- **Entregable:** documentación en `docs/`, revisada a v1.2, con decision-log, matriz de pruebas y requerimientos consolidados.
- **Salida:** aprobación explícita del negocio y de las seis DP del gate. **Sin aprobación no inicia la Fase 1.** Estado actual: **BLOQUEADO**.

### Fase 1 — Fundación del sistema

- **Duración:** 3–4 semanas.
- **Objetivo:** esqueleto técnico seguro y desplegable, con autenticación, permisos, temas y layout.
- **Incluye:**
  - Repositorio, estructura backend/frontend, TypeScript estricto, lint y CI básica.
  - NestJS + Prisma + PostgreSQL + migración inicial de seguridad.
  - Next.js + Tailwind + shadcn/ui + tokens corporativos + tema claro/oscuro/automático.
  - Auth completo: login, refresh con rotación, logout, recuperación, bloqueo, `/auth/me`, límite de sesiones concurrentes.
  - RBAC con permisos y alcance por sucursal (semilla de roles) y separación de funciones.
  - Auditoría básica con redacción financiera.
  - **Idempotencia central** (`idempotency_keys`) e interceptor.
  - Layout principal: sidebar, topbar, breadcrumbs, selector de sucursal, perfil.
  - Docker Compose, Nginx, TLS, health checks, backups iniciales con manifest.
- **Depende de:** DP-01, DP-02, DP-19, DP-20, DP-22, DP-26 (gate de inicio). DP-43, DP-44 y DP-46 deben resolverse antes del cierre de Fase 1; sus valores por defecto seguros permiten avanzar.
- **Criterio de salida:** un usuario puede iniciar sesión, ver el layout según su rol, cambiar tema, y el stack se despliega en staging con TLS, idempotencia y backup verificado.

### Fase 2 — Estructura empresarial

- **Duración:** 2–3 semanas.
- **Incluye:** socios, **historial de participación con vigencia**, movimientos de capital, sucursales, almacenes (incluida ubicación `TRANSIT`), usuarios, roles ampliados, vendedores, clientes, proveedores, contactos, configuración de empresa.
- **Depende de:** DP-04, DP-16, DP-31, DP-42.
- **Criterio de salida:** datos maestros operables con permisos por sucursal; capital por socio calculado correctamente; historia de participación sin solapamientos; CRUD auditado.

### Fase 3 — Productos e inventario

- **Duración:** 4–5 semanas. **Fase de mayor riesgo técnico.**
- **Incluye:** categorías, marcas, unidades de medida, productos (3 modalidades), variantes, unidades serializadas (con `variant_id` opcional), códigos de barras, resolución de escaneo, etiquetas, saldos, kardex con secuencia, ajustes, conteos, transferencias con `TRANSIT`, reservas con expiración efectiva, importación inicial.
- **Depende de:** DP-08, DP-10, DP-12, DP-18, DP-25, DP-30, DP-32, DP-38.
- **Criterio de salida:** importar ~1.000 productos con stock inicial, escanear y resolver códigos, ver kardex correcto, transferir entre almacenes con tránsito inequívoco, disponibilidad sin doble descuento y no permitir stock negativo bajo concurrencia.

### Fase 4 — Compras y recepciones

- **Duración:** 3–4 semanas.
- **Incluye:** solicitudes, órdenes, aprobaciones independientes, recepciones totales/parciales, ingreso de inventario, seriales en recepción, devoluciones a proveedor, documentos PDF.
- **Depende de:** DP-13, DP-03 (impuestos si aplica), DP-46.
- **Criterio de salida:** orden no mueve stock; recepción confirmada sí; recepción parcial y serializada correctas; idempotencia y aprobación independiente probadas.

### Fase 5 — Cotizaciones, ventas, entregas y devoluciones

- **Duración:** 5–6 semanas.
- **Incluye:** cotizaciones y PDF, conversión a venta, venta directa optimizada para tablet, escaneo, validación de disponibilidad y seriales, **entregas totales/parciales con salida de inventario**, pagos, **devoluciones de cliente con recepción e inspección**, anulación antes de entrega, reasignación de vendedor, documentos comerciales. **No genera comisiones definitivas; deja los snapshots para Fase 6.**
- **Depende de:** DP-05 (modelo de datos), DP-07, DP-11, DP-14, DP-34, DP-36, DP-37, DP-39.
- **Criterio de salida:** flujo completo cotización → venta confirmada → entrega → pago → documento; venta confirmada no mueve stock; entrega sí; devolución no reingresa stock sin recepción/inspección; sin sobreventa en pruebas concurrentes; reasignación con historial.

### Fase 6 — Comisiones y fabricación

- **Duración:** 3–4 semanas.
- **Incluye:** conceptos y reglas de comisión, generación, aprobación, liquidaciones por tipo/periodo, pagos, ajustes; fabricación mínima aprobada: BOM versionada, órdenes, consumo de materiales, WIP, merma y producto terminado.
- **Depende de:** DP-05, DP-06, DP-09, DP-40, DP-41.
- **Criterio de salida:** comisión calculada con snapshot de regla y base; varios conceptos por línea sin duplicados; liquidación por tipo/periodo; ajuste tras reasignación; fabricación genera entradas y salidas trazables.
- **〔v1.1〕** Si DP-41 elige A (sin fabricación en piloto), esta parte se difiere a Fase 8 o posterior y la fase se acorta ~1 semana.

### Fase 7 — Reportes y dashboard

- **Duración:** 2–3 semanas.
- **Incluye:** dashboard ejecutivo con permisos, reportes comerciales, de inventario, compras, vendedores, comisiones, socios; exportación PDF/Excel; filtros server-side.
- **Depende de:** datos reales de fases anteriores; DP-35.
- **Criterio de salida:** indicadores correctos y consistentes con la base; datos financieros ocultos sin permiso; exportaciones válidas; auditor sin acceso financiero implícito.

### Fase 8 — Pruebas, seguridad y producción

- **Duración:** 3–4 semanas.
- **Incluye:** pruebas integrales de los 18 flujos, seguridad, rendimiento, concurrencia, optimización, backups verificados con consistencia BD+archivos, despliegue definitivo, documentación operativa y capacitación.
- **Depende de:** todas las anteriores; DP-45.
- **Criterio de salida:** sistema en producción, restauración probada, usuarios capacitados, runbook entregado.

---

## 5. Hitos

| Hito | Fase | Evidencia |
|---|---|---|
| H1 — Arquitectura aprobada | 0 | Documentación v1.2 revisada, seis DP del gate firmadas y R-SEC-01 cerrado |
| H2 — Sistema seguro desplegado en staging | 1 | Login, roles, temas, idempotencia, TLS, backup |
| H3 — Maestros operativos | 2 | Socios, participación histórica, sucursales, almacenes, terceros |
| H4 — Inventario confiable | 3 | Importación, kardex, escaneo, transferencias con tránsito |
| H5 — Compras operativas | 4 | Recepción parcial y serializada, devolución a proveedor |
| H6 — Ventas, entregas y devoluciones | 5 | Flujo comercial completo con hechos separados |
| H7 — Comisiones y fabricación | 6 | Liquidación por tipo/periodo y órdenes trazables |
| H8 — Visibilidad gerencial | 7 | Dashboard y reportes |
| H9 — Producción | 8 | Go-live con backup verificado |

---

## 6. Ruta crítica

```mermaid
flowchart LR
    F0[Fase 0] --> F1[Fase 1]
    F1 --> F2[Fase 2]
    F2 --> F3[Fase 3]
    F3 --> F4[Fase 4]
    F4 --> F5[Fase 5]
    F5 --> F6[Fase 6]
    F6 --> F7[Fase 7]
    F7 --> F8[Fase 8]
    D1[DP-01/02/19/20/22/26<br/>gate de inicio] -.-> F1
    D1b[DP-43/44/46<br/>antes de cerrar F1] -.-> F1
    D2[DP-04/16/31/42] -.-> F2
    D3[DP-08/10/12/18/25/30/32/38] -.-> F3
    D4[DP-13/03/46] -.-> F4
    D5[DP-05/07/11/14/34/36/37/39] -.-> F5
    D6[DP-05/06/09/40/41] -.-> F6
    D8[DP-45] -.-> F8
```

**Cuellos de botella:**
- Fase 3 concentra la complejidad del modelo; requiere decisiones de inventario aprobadas antes de empezar.
- Fase 5 depende de Fases 3 y 4; un retraso en inventario arrastra ventas, entregas y devoluciones.
- DP-05 y DP-06 deben estar antes de Fase 6; su impacto de modelo se define en Fase 5.
- DP-37 y DP-39 deben resolverse antes de Fase 5; sin ellas no se implementan entregas ni devoluciones.

---

## 7. Estrategia de entrega

| Entorno | Uso | Frecuencia |
|---|---|---|
| Desarrollo | Implementación diaria | Continuo |
| Staging | Validación de fase y UAT | Al cierre de cada fase |
| Producción | Operación real | Piloto desde Fase 5 y definitivo en Fase 8 |

- Cada fase termina con demo funcional y acta de aceptación.
- Los cambios posteriores al cierre de fase entran por backlog priorizado, no por reapertura informal.
- Migraciones siempre probadas en staging con copia de datos.

### 7.1 Criterios de piloto 〔v1.1〕

Antes de operar en producción con datos reales:

1. Decisiones bloqueantes aprobadas y registradas en el decision-log.
2. Datos maestros y stock inicial cargados y conciliados.
3. Flujos críticos probados: venta → entrega → pago; compra → recepción; transferencia con tránsito; devolución con inspección; ajuste; liquidación (si aplica).
4. Seguridad verificada: permisos, alcance, auditoría, sesiones, CSRF, rate limiting.
5. Backups con restauración verificada y consistencia BD+archivos.
6. Usuarios capacitados y manual operativo entregado.
7. Contingencia definida: operación paralela o registro manual durante la transición.
8. Aceptación formal del negocio por escrito.

---

## 8. Riesgos del calendario

| Riesgo | Efecto | Acción |
|---|---|---|
| Decisiones de negocio tardías | Bloqueo de fases 2–6 | Sesiones de definición al inicio de cada fase; comportamiento por defecto seguro |
| Alcance creciente | Retraso acumulado | Control de cambios formal; fases cerradas |
| Complejidad de inventario | Retraso en Fase 3 | Prototipo técnico temprano de concurrencia, kardex y disponibilidad |
| Entregas/devoluciones subestimadas | Retraso en Fase 5 | Reservar 6 semanas y probar flujos parciales desde el inicio |
| Dependencia de una sola persona | Riesgo de continuidad | Documentación y revisiones cruzadas |
| Datos maestros incompletos | Retraso en importación | Plan de carga con el negocio antes de Fase 3 |
| Fabricación completa en piloto | Retraso y costos inventados | DP-41: iniciar con alcance mínimo o diferir |

---

## 9. Próximo paso

**Detener y esperar aprobación de la Fase 0.** Estado v1.2: **BLOQUEADO**. El detalle está en [fase-0-cierre-definitivo-v1.2.md](../review/fase-0-cierre-definitivo-v1.2.md). Tras la aprobación:

1. Resolver y firmar DP-01, DP-02, DP-19, DP-20, DP-22 y DP-26 en el [decision-log](../decisions/decision-log.md) (gate de Fase 1).
2. Rotar credenciales y sanear el equipo/repositorio (R-SEC-01), con confirmación del propietario.
3. Resolver DP-43, DP-44 y DP-46 antes del cierre de Fase 1 (pueden avanzar con los valores por defecto seguros).
4. Iniciar Fase 1 con el backlog de [implementation-phases.md](implementation-phases.md).
