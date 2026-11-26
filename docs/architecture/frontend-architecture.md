# Arquitectura Frontend — Next.js

**EUMAQUIMIN ERP — Arquitectura v1.2 — Fase 0 (Revisión definitiva)**
**Fecha de revisión:** 2026-11-24
**Stack:** Next.js (App Router) · React · TypeScript · Tailwind CSS · shadcn/ui · Radix UI · Lucide React · TanStack Table · React Hook Form · Zod · Recharts · @zxing/browser (cámara)

---

## 1. Principios

1. **Server Components por defecto**; Client Components solo con interactividad real (§3).
2. **El backend es la autoridad.** La UI muestra y facilita; nunca decide stock, totales, permisos ni comisiones.
3. **Consistencia visual** mediante tokens de diseño y componentes reutilizables (§4).
4. **Tema claro/oscuro/automático** sin destellos y sin recargas (§4.2).
5. **Tablet-first en ventas**, escritorio-first en administración.
6. **Sin estados muertos:** toda vista tiene carga, vacío, error y sin permiso.

---

## 2. Estructura de carpetas

```
frontend/
  src/
    app/
      layout.tsx
      globals.css
      (auth)/
        login/page.tsx
        forgot-password/page.tsx
        reset-password/page.tsx
      (dashboard)/
        layout.tsx
        dashboard/page.tsx
        socios/page.tsx
        sucursales/page.tsx
        almacenes/page.tsx
        usuarios/page.tsx
        roles/page.tsx
        clientes/page.tsx
        proveedores/page.tsx
        vendedores/page.tsx
        productos/
          page.tsx
          nuevo/page.tsx
          [id]/page.tsx
        inventario/
          page.tsx
          kardex/page.tsx
          ajustes/page.tsx
          conteos/page.tsx
        transferencias/
        compras/
          page.tsx
          ordenes/[id]/page.tsx
          recepciones/page.tsx
        cotizaciones/
        ventas/
          page.tsx
          nueva/page.tsx
          [id]/page.tsx
          [id]/entregas/page.tsx
        entregas/
          page.tsx
          [id]/page.tsx
        devoluciones/
          page.tsx
          [id]/page.tsx
        comisiones/
        fabricacion/
        reportes/
        auditoria/
        configuracion/
      api/
        auth/[...action]/route.ts     # proxy de cookies / refresh
    components/
      ui/                             # shadcn/ui adaptado a tokens
      layout/                         # sidebar, topbar, breadcrumbs, shell
      shared/                         # empty-state, error-state, skeleton, confirm-dialog
      forms/                          # form-field, money-input, quantity-input, date-picker
      tables/                         # data-table, pagination, column-header, filters
      charts/                         # wrappers Recharts con tokens de tema
      scanner/                        # barcode-input (HID), camera-scanner, scan-feedback
      scope/                          # branch-selector, warehouse-selector
    features/
      auth/
      products/
      inventory/
      purchases/
      quotations/
      sales/
      commissions/
      customers/
      suppliers/
      partners/
      reports/
    lib/
      api-client.ts                   # fetch tipado, reenvío de cookies, errores
      permissions.ts                  # helpers de gating UI
      format.ts                       # moneda, fechas, números
      utils.ts
    services/                         # una función por endpoint, tipada
    types/                            # tipos generados/derivados del contrato
    schemas/                          # esquemas Zod por formulario
    hooks/                            # use-permissions, use-debounce, use-media-query
    styles/
      tokens.css                      # variables CSS corporativas
```

---

## 3. Server vs Client Components

| Caso | Tipo | Motivo |
|---|---|---|
| Listados, detalle, dashboard, reportes | Server Component | Datos en servidor, menos JS, SEO no relevante pero sí rendimiento |
| Formularios, tablas con filtros interactivos, modales, escáner | Client Component | Interactividad |
| Layout y navegación | Server + islas cliente | Tema, sidebar colapsable y notificaciones son cliente |
| Impresión / vista previa de documentos | Server + iframe/PDF | Datos consistentes con backend |

Regla: un Client Component no debe importar módulos de servidor ni secretos; los datos llegan por props o endpoints.

---

## 4. Acceso a datos 〔v1.1〕

### 4.1 Navegador

- El navegador **nunca** usa nombres de contenedores (`backend`, `frontend`, `postgres`) ni URLs internas de Docker. Todas las llamadas van a rutas relativas `/api/v1/...` publicadas por Nginx en el mismo origen.
- Ventaja: sin CORS en el navegador, cookies `httpOnly`/`SameSite` en el mismo sitio y ninguna fuga de topología interna al bundle del cliente.
- `lib/api-client.ts` centraliza: base relativa `/api`, credenciales incluidas, `Idempotency-Key`, manejo de errores con `code`, `traceId` y reintentos solo en lecturas.

### 4.2 Server Components

- Los Server Components llaman al backend por la **red interna** usando `API_INTERNAL_URL` (variable de servidor, nunca `NEXT_PUBLIC_*`).
- **〔v1.1〕** Para actuar en nombre del usuario, el Server Component reenvía la cookie de la solicitud entrante al backend (`cookies()` de `next/headers`). No se guardan tokens en el cliente ni en `localStorage`.
- Si el backend responde 401 por access token vencido, el refresco se resuelve en un **Route Handler** (`/api/auth/refresh`) que rota la cookie; el Server Component no intenta refrescar por sí mismo.
- Los datos financieros se solicitan solo con el permiso del usuario; el backend redacta o deniega.

### 4.3 Mutaciones

- Las mutaciones de negocio usan `fetch` al backend a través de Nginx, manteniendo un único contrato REST y una única ruta de autorización. No se usan Server Actions para operaciones críticas.
- **Propuesta sujeta a aprobación (DP-23):** TanStack Query para caché de cliente en pantallas de alta interacción (POS de ventas). Alternativa sin dependencia extra: estado local + revalidación manual. No se adopta por defecto.

### 4.4 Fases visibles

- Fase 5: ventas, entregas y devoluciones. La UI distingue claramente **confirmada / entregada / pagada** y no muestra “entregada” al confirmar la venta.
- Comisiones: en Fase 5 solo se muestran datos informativos/snapshots; la pantalla de cálculo y liquidación se habilita en Fase 6.

---

## 5. Design system y theming

### 5.1 Tokens

`styles/tokens.css` define variables semánticas (`--background`, `--foreground`, `--card`, `--primary`, `--accent`, `--border`, `--ring`, etc.) mapeadas a los colores corporativos:

| Token semántico | Claro | Oscuro |
|---|---|---|
| `--background` | `#F4F6F9` | `#101A28` |
| `--card` | `#FFFFFF` | `#182638` |
| `--muted` | `#EDF1F5` | `#203247` |
| `--foreground` | `#243247` | `#E8EDF4` |
| `--muted-foreground` | `#69788A` | `#A8B5C5` |
| `--border` | `#DCE3EA` | `#304256` |
| `--primary` | `#17365D` | `#234B78` |
| `--primary-foreground` | `#FFFFFF` | `#E8EDF4` |
| `--accent` (dorado) | `#C5A04A` | `#D9BD78` |
| `--success` (verde limón) | `#788F35` | `#91A83B` |
| `--warning` | `#B07A1E` | `#D6A64A` |
| `--destructive` | `#A33A32` | `#D06A60` |
| `--info` | `#2F6690` | `#6FA3C8` |
| `--ring` | `#37658F` | `#607D99` |

Reglas de uso (§4.3):
- Azul dominante en navegación, encabezados y acciones primarias.
- Dorado solo como acento (separadores, badges, énfasis), nunca en grandes superficies.
- Verde limón únicamente para indicadores positivos y elementos seleccionados.
- `warning`, `destructive` e `info` completan los estados semánticos; no se usan colores crudos de Tailwind (`bg-red-500`) en componentes.
- Prohibidos neón, glow, gradientes intensos y saturación excesiva.

### 5.2 Tema

- `next-themes` con `attribute="class"`, `defaultTheme="system"`, `enableSystem`.
- Preferencia persistida por usuario: al iniciar sesión se sincroniza con `user.themePreference`; `system` sigue al SO.
- Script inline en `<head>` para aplicar la clase antes del primer paint (evita FOUC).
- Todos los componentes usan tokens; prohibido `bg-white`, `text-black` fijos.
- Gráficos Recharts leen colores desde variables CSS para adaptarse al tema.
- Verificación en pruebas de ambos temas para: sidebar, topbar, tablas, formularios, modales, dropdowns, calendarios, gráficos, toasts, tooltips, skeletons, estados vacíos y documentos.

### 5.3 Componentes base obligatorios (§4.4)

Botón, input, textarea, select, checkbox, radio, switch, formulario y campo con error, modal/dialog, alert-dialog de confirmación, tabla de datos, tarjeta, filtros, paginación, selector de fecha y rango, menú/dropdown, toast, skeleton, estado vacío, estado de error, badge de estado, selector de sucursal, selector de almacén, selector de producto con escaneo, input monetario, input de cantidad con UoM, breadcrumbs, tabs, tooltip, avatar.

---

## 6. Layout principal (§4.5)

```
┌─────────────────────────────────────────────────────────────┐
│ Topbar: sucursal activa · buscador global · notificaciones   │
│         · tema · perfil                                      │
├──────────┬──────────────────────────────────────────────────┤
│ Sidebar  │ Breadcrumbs / Título / Descripción / Acciones     │
│ (módulos)│ Indicadores (cards)                               │
│ colapsable│ Contenido (tabla / formulario / detalle)         │
└──────────┴──────────────────────────────────────────────────┘
```

- Sidebar con logo, nombre del sistema, grupos de módulos, iconos Lucide, indicador de módulo activo, colapsable y persistente.
- Menú filtrado por permisos del usuario (no se muestran módulos sin acceso).
- Topbar: sucursal activa con selector limitado a sucursales autorizadas; buscador global (productos, clientes, ventas, códigos); notificaciones; selector de tema; perfil.
- Breadcrumbs derivados de la ruta; título y descripción por página; acciones primarias alineadas a la derecha.

---

## 7. Tablas y formularios

### 7.1 Tablas (TanStack Table)

- Paginación, orden y filtros **server-side**; la URL refleja el estado (`?page=&sort=&q=`), compartible y recargable.
- Columnas configurables y ocultables; persistencia por usuario (localStorage) cuando aporte valor.
- Selección múltiple solo en acciones masivas justificadas.
- Acciones por fila en menú, con permisos.
- Exportación (PDF/Excel) delegada al backend con los mismos filtros.
- Densidad compacta para escritorio, cómoda para tablet.

### 7.2 Formularios (React Hook Form + Zod)

- Un esquema Zod por formulario, espejo de las reglas del backend (no sustituto).
- Validación al enviar y en blur; mensajes claros en español.
- Inputs monetarios con separador de miles y decimales según configuración; envío como string decimal al backend (evita errores de coma flotante).
- Inputs de cantidad respetan decimales de la unidad de medida.
- Prevención de doble envío con estado `isSubmitting` y `Idempotency-Key`.
- **〔v1.1〕** En ventas, la UI separa “Confirmar venta”, “Registrar entrega” y “Registrar pago”; nunca presenta una venta como entregada o pagada por el solo hecho de confirmarla.
- **〔v1.1〕** En devoluciones, la recepción física y la inspección son pasos explícitos; la disposición (`RESTOCK`, `REPAIR`, `DAMAGED`, `SCRAP`) se elige por línea.
- **〔v1.1〕** Los formularios de comisiones no se habilitan hasta Fase 6.
- Borradores locales solo para formularios largos (venta, cotización); nunca se considera persistido hasta confirmación del backend.
- Confirmaciones destructivas con `AlertDialog` y motivo obligatorio cuando la regla lo exige.

---

## 8. Escaneo de códigos (§11)

### 8.1 Lector HID (USB/Bluetooth)

Componente `BarcodeInput`:
- Mantiene el foco; captura ráfaga de caracteres y detecta fin por `Enter`/`Tab` configurable.
- Ignora lecturas duplicadas dentro de una ventana corta (p. ej. 300 ms).
- Limpia el campo tras resolver; permite escaneo continuo.
- Envía al endpoint `POST /api/v1/barcodes/resolve`.
- Feedback visual y sonoro opcional (éxito/error), accesible.

### 8.2 Cámara (@zxing/browser)

Componente `CameraScanner`:
- Requiere HTTPS (producción) y permiso de cámara.
- Selección de cámara cuando hay varias; fallback a entrada manual.
- Compatibilidad objetivo: Chrome/Edge/Safari actuales, Android e iOS; pruebas documentadas.
- Manejo de errores: permiso denegado, cámara ocupada, navegador sin soporte.

### 8.3 Integración

Reutilizable en: productos, compras, recepciones, ventas, cotizaciones, transferencias, conteos, ajustes, devoluciones y fabricación (§11.6).
- Escanear producto por cantidad incrementa cantidad.
- Escanear variante selecciona la variante exacta.
- Escanear unidad serializada la agrega una sola vez (bloqueo de duplicados en la línea).
- El escaneo **no** confirma ni descuenta; la validación es del backend al confirmar.

---

## 9. Permisos en UI

- `usePermissions()` consume `/api/v1/auth/me` con la lista efectiva de permisos y alcances.
- Ocultar acciones no permitidas y deshabilitar con tooltip explicativo cuando el usuario puede ver el módulo pero no la acción.
- La UI nunca es la autoridad: el backend rechaza igualmente (403).
- Rutas sin permiso → página 403 con navegación segura, no redirección silenciosa.

---

## 10. Estados y feedback

| Estado | Patrón |
|---|---|
| Carga inicial | Skeletons con la forma del contenido |
| Carga de acción | Botón con spinner y bloqueo |
| Vacío | Ilustración discreta + explicación + acción primaria si aplica |
| Error | Mensaje accionable + `traceId` copiable |
| Sin permiso | Explicación y contacto con administrador |
| Éxito | Toast breve + actualización de datos |
| Conflicto de concurrencia | Mensaje específico y opción de recargar datos |

---

## 11. Rendimiento y calidad

- Server Components evitan waterfalls; `Suspense` por sección.
- Imágenes con `next/image`; documentos y fotos servidos por endpoint autorizado, no por ruta pública.
- Code splitting por ruta; el escáner y gráficos se cargan dinámicamente.
- Sin librerías de UI adicionales (MUI, AntD, PrimeReact prohibidos, §4.4).
- Accesibilidad: roles ARIA de Radix, foco visible, navegación por teclado, contraste AA, textos alternativos.
- Responsive: escritorio → tablet → móvil; ventas optimizada para tablet táctil (§4.6).

---

## 12. Pruebas frontend

| Tipo | Herramienta propuesta | Alcance |
|---|---|---|
| Componentes | Vitest + Testing Library | Componentes base, formularios, tablas |
| Formularios | Vitest | Validaciones Zod, mensajes, doble envío |
| Temas | Vitest + Playwright | Claro/oscuro/automático en componentes clave |
| E2E | Playwright | 18 flujos del §27 en navegador |
| Accesibilidad | axe-core | Páginas principales |

---

## 13. Criterios de aceptación del frontend (transversal)

- [ ] Ninguna pantalla con fondo blanco fijo en modo oscuro.
- [ ] Cambio de tema sin recarga y sin destello inicial.
- [ ] Todas las tablas paginan y filtran en servidor.
- [ ] Todos los formularios validan y muestran errores del backend.
- [ ] Todas las acciones respetan permisos y el backend las revalida.
- [ ] Escáner HID y cámara funcionan en tablet y escritorio.
- [ ] Sin botones sin funcionalidad ni formularios sin validación (§30.17, §30.18).
- [ ] Estados de carga, vacío y error presentes en cada vista.
- [ ] **〔v1.1〕** Ningún nombre de host o URL interna de Docker aparece en el bundle del cliente.
- [ ] **〔v1.1〕** Los tokens no se almacenan en `localStorage`; las cookies son `httpOnly`.
- [ ] **〔v1.1〕** La UI distingue venta confirmada, entrega y pago; no induce a error de stock.
- [ ] **〔v1.1〕** Las devoluciones no muestran reingreso de stock antes de la recepción/inspección.
