# Informe técnico de auditoría del backend

## EUMAQUIMIN ERP --- Fase 1

**Tipo de documento:** Informe de auditoría técnica y seguridad\
**Alcance:** Backend NestJS, Prisma y PostgreSQL\
**Fecha de elaboración:** 26 de noviembre de 2026\
**Estado:** Auditoría estática e incremental; no se han aplicado
correcciones\
**Entorno de trabajo:** Windows / PowerShell\
**Proyecto:** EUMAQUIMIN ERP

------------------------------------------------------------------------

## 1. Resumen ejecutivo

Se realizó una revisión incremental del backend de EUMAQUIMIN ERP
correspondiente a la Fase 1. El análisis abarcó arquitectura de
aplicación, autenticación, autorización, sesiones, cookies, validación
de entradas, auditoría, idempotencia, manejo de errores, logging,
migraciones PostgreSQL y configuración de producción.

La base técnica presenta decisiones favorables: NestJS con TypeScript
estricto, Prisma, PostgreSQL, validación global de DTO, Helmet, CORS con
lista de orígenes, cookies `HttpOnly` para tokens de autenticación,
refresh tokens almacenados mediante hash, guards globales y
restricciones SQL adicionales para auditoría.

Sin embargo, se identificaron riesgos que deben resolverse antes de
considerar el backend apto para un despliegue productivo. Los más
relevantes son:

1.  La validación de variables de entorno no impide varias combinaciones
    inseguras en producción.
2.  La documentación Swagger puede habilitarse sin una restricción de
    acceso visible en su configuración.
3.  La política de algoritmo JWT no está fijada explícitamente en la
    firma y verificación.
4.  Las pruebas E2E comparten configuración de entorno con pruebas
    unitarias y contienen una operación `TRUNCATE ... CASCADE` que
    podría borrar datos si se conecta a una base equivocada.
5.  La auditoría de eventos puede fallar sin impedir que continúe la
    operación de negocio.
6.  El mecanismo de idempotencia presenta riesgos de concurrencia,
    expiración y almacenamiento/reproducción de respuestas.
7.  La validación de errores, logging y datos sensibles necesita
    endurecimiento.

**Conclusión:** no se recomienda desplegar el backend en producción
hasta atender los hallazgos críticos y altos, verificar los controles de
destino de base de datos y completar las decisiones de arquitectura
pendientes. Esta conclusión no implica que la arquitectura deba
rehacerse; los riesgos detectados son principalmente de endurecimiento,
integridad y operación.

------------------------------------------------------------------------

## 2. Objetivo

Evaluar la implementación actual del backend de EUMAQUIMIN ERP Fase 1
para:

-   Identificar vulnerabilidades y riesgos de seguridad.
-   Verificar la coherencia entre la arquitectura documentada y el
    código revisado.
-   Revisar los controles de autenticación, autorización, sesiones y
    auditoría.
-   Evaluar la seguridad de la configuración de producción.
-   Identificar riesgos de integridad de datos y concurrencia.
-   Establecer un orden de corrección antes de incorporar módulos de
    negocio o desplegar.

------------------------------------------------------------------------

## 3. Alcance y metodología

### 3.1 Componentes revisados

-   Configuración general de NestJS.
-   `app.module.ts`, `app.factory.ts` y `main.ts`.
-   Validación de variables de entorno.
-   Configuración Swagger.
-   Servicio de cookies de autenticación.
-   JWT y guards.
-   Módulos de usuarios, autenticación, sesiones y permisos.
-   Módulo de auditoría y redacción de datos financieros.
-   Interceptor y servicio de idempotencia.
-   DTO de autenticación, auditoría y paginación.
-   Filtro global de excepciones y logger.
-   `schema.prisma` y migración inicial PostgreSQL.
-   Configuración Jest y pruebas E2E.
-   Scripts de Prisma y seed.

### 3.2 Método

La auditoría se realizó mediante inspección estática de archivos y
revisión de resultados de comandos ejecutados por el usuario en
PowerShell. Se revisaron configuraciones, código fuente, scripts y
estado de migraciones.

No se realizaron pruebas de penetración, escaneo dinámico, pruebas de
carga ni revisión de un despliegue productivo real. Por ello, los
hallazgos describen condiciones observadas en el código o riesgos que
requieren validación adicional.

### 3.3 Restricciones y medidas de seguridad durante la auditoría

Durante esta revisión:

-   No se modificó código fuente.
-   No se ejecutaron migraciones.
-   No se ejecutó el seed.
-   No se ejecutó la purga de idempotencia.
-   No se ejecutaron pruebas E2E.
-   No se realizaron escrituras ni operaciones destructivas sobre
    PostgreSQL.
-   No se solicitaron ni reprodujeron contraseñas o secretos.

Estas restricciones deben mantenerse hasta aprobar el plan de corrección
y verificar las salvaguardas de base de datos.

------------------------------------------------------------------------

## 4. Estado técnico verificado

### 4.1 Validaciones ejecutadas

  -----------------------------------------------------------------------
  Verificación                        Resultado observado
  ----------------------------------- -----------------------------------
  `npm run prisma:validate`           Correcto; esquema Prisma válido.

  `npm run prisma:generate`           Correcto; Prisma Client generado.

  `npm run typecheck`                 Correcto.

  `npm run build`                     Correcto.

  `npm run lint`                      Correcto, con 3 advertencias en
                                      `prisma/seed.ts` relacionadas con
                                      `console`.

  `npm test -- --runInBand`           3 suites y 14 pruebas unitarias
                                      aprobadas.

  `npx prisma migrate status`         Conexión correcta; migración
                                      `0001_init` pendiente de aplicar.

  Servicio PostgreSQL local           Servicio `postgresql-x64-15`
                                      activo.

  Puerto E2E esperado `55432`         No accesible en la comprobación
                                      realizada.
  -----------------------------------------------------------------------

Las tres suites unitarias revisadas fueron:

-   `permissions.guard.spec.ts`
-   `password-policy.service.spec.ts`
-   `financial-redaction.util.spec.ts`

Se observó una advertencia de deprecación de `ts-jest` relacionada con
`isolatedModules`. También existe configuración de seed en
`package.json` que está deprecada y deberá migrarse a `prisma.config.ts`
antes de Prisma 7.

### 4.2 Estado de migraciones

El comando `npx prisma migrate status` confirmó:

-   Una migración detectada.
-   `0001_init` pendiente de aplicación.
-   No se aplicó ninguna migración durante la auditoría.

La base local identificada fue `eumaquimin_dev`, con conexión a
`127.0.0.1:5432`. La base de pruebas esperada por la configuración E2E
utiliza `127.0.0.1:55432/eumaquimin_test`, pero el puerto no respondió a
la prueba de conectividad realizada.

**No ejecutar `prisma migrate dev`, `prisma migrate deploy`, seed ni
pruebas E2E hasta verificar de forma independiente el destino de la base
de pruebas y aprobar el procedimiento.**

------------------------------------------------------------------------

## 5. Hallazgos de auditoría

### 5.1 Seguridad de configuración y despliegue

  ----------------------------------------------------------------------------------------------------------------------------------------------------
  ID             Hallazgo                             Severidad      Evidencia / condición observada                         Recomendación
  -------------- ------------------------------------ -------------- ------------------------------------------------------- -------------------------
  CFG-01         El validador no impide               Alta           `env.validation.ts` valida booleano, pero no aplica una Rechazar el arranque
                 `COOKIE_SECURE=false` en producción.                regla condicional según `NODE_ENV`.                     productivo si
                                                                                                                             `COOKIE_SECURE` no es
                                                                                                                             `true`.

  CFG-02         Swagger puede habilitarse en         Alta           `setupSwagger()` se invoca cuando                       Deshabilitar por defecto
                 producción.                                         `SWAGGER_ENABLED=true`; no se observó prohibición       y exigir
                                                                     productiva ni autenticación en `/api/docs`.             protección/autorización
                                                                                                                             explícita si se necesita.

  CFG-03         Se puede permitir                    Alta           No existe regla condicional que lo prohíba.             Exigir `false` en
                 `ALLOW_MISSING_ORIGIN=true` en                                                                              producción y validar el
                 producción.                                                                                                 comportamiento con los
                                                                                                                             clientes autorizados.

  CFG-04         Se puede habilitar                   Crítica        El validador no impide esa combinación. El servicio de  Rechazar el arranque en
                 `AUTH_DEV_RETURN_RESET_TOKEN=true`                  recuperación tiene una condición adicional de entorno,  producción si el valor es
                 en producción.                                      pero el control debe ser inequívoco.                    `true`; mantener doble
                                                                                                                             protección en el
                                                                                                                             servicio.

  CFG-05         Fortaleza del secreto JWT            Alta           `JWT_SECRET` exige 32 caracteres, pero no comprueba     Validar secreto generado
                 insuficientemente validada.                         entropía ni valores de ejemplo/conocidos.               criptográficamente,
                                                                                                                             rechazar placeholders y
                                                                                                                             documentar rotación
                                                                                                                             segura.

  CFG-06         Conversiones permisivas de variables Media          `toBoolean()` convierte cualquier valor distinto de     Aceptar únicamente
                 booleanas.                                          `"true"` en `false`, incluso errores tipográficos.      valores explícitos `true`
                                                                                                                             o `false`; rechazar
                                                                                                                             cualquier otro.

  CFG-07         Conversión permisiva de enteros.     Media          `Number.parseInt()` puede aceptar valores como `300abc` Validar formato entero
                                                                     o truncar `15.9`.                                       completo antes de
                                                                                                                             convertir.

  CFG-08         `DATABASE_URL` solo se valida como   Alta           No se comprueba formato de URL ni protocolo PostgreSQL. Validar esquema, host,
                 cadena.                                                                                                     puerto y base de datos;
                                                                                                                             evitar imprimir
                                                                                                                             credenciales en errores.

  CFG-09         Validación insuficiente de URL,      Media          `APP_URL`, `JWT_ISSUER` y `JWT_AUDIENCE` se validan     Añadir validaciones de
                 issuer y audience.                                  como cadenas sin comprobar formato o contenido no       URL y cadenas no vacías,
                                                                     vacío.                                                  con reglas específicas
                                                                                                                             por entorno.

  CFG-10         Límites máximos incompletos para TTL Media          Algunos valores tienen mínimo, pero no máximo.          Definir rangos operativos
                 y parámetros.                                                                                               máximos para TTL,
                                                                                                                             bloqueo, rate limits y
                                                                                                                             expiraciones.

  CFG-11         Swagger describe endpoints y         Alta           `SwaggerModule.setup('api/docs', ...)` no incorpora     Mantenerlo apagado en
                 esquemas sin protección visible.                    autenticación o restricción propia.                     producción o protegerlo
                                                                                                                             mediante mecanismo
                                                                                                                             aprobado.

  CFG-12         Confianza en proxy depende de una    Alta           `trust proxy` se establece en `1` si                    Confirmar topología Nginx
                 configuración de un salto.           condicionada   `TRUST_PROXY=true`.                                     → NestJS, bloquear acceso
                                                                                                                             directo al backend y
                                                                                                                             comprobar la
                                                                                                                             interpretación de
                                                                                                                             `X-Forwarded-For`.

  CFG-13         Fallo de bootstrap imprime el objeto Media          `main.ts` utiliza                                       Usar salida controlada y
                 de error directamente.                              `console.error('No se pudo iniciar la API:', error)`.   sanitizada; no exponer
                                                                                                                             configuración, URLs o
                                                                                                                             secretos en logs.

  CFG-14         Precedencia de archivos de entorno   Media          `ConfigModule` carga `.env.local` y `.env`; también     Documentar precedencia y
                 requiere control operacional.                       pueden existir variables heredadas del proceso.         verificar configuración
                                                                                                                             efectiva sin mostrar
                                                                                                                             secretos.
  ----------------------------------------------------------------------------------------------------------------------------------------------------

**Nota sobre valores actuales:** se comprobó que las seis variables
`NODE_ENV`, `COOKIE_SECURE`, `SWAGGER_ENABLED`, `ALLOW_MISSING_ORIGIN`,
`AUTH_DEV_RETURN_RESET_TOKEN` y `TRUST_PROXY` están declaradas en
`.env`. No se mostraron sus valores efectivos; por tanto, no se afirma
que actualmente estén configuradas de forma insegura.

### 5.2 JWT y autenticación

  -------------------------------------------------------------------------------------------
  ID             Hallazgo         Severidad      Evidencia / condición     Recomendación
                                                 observada
  -------------- ---------------- -------------- ------------------------- ------------------
  AUTH-01        Algoritmo JWT no Alta           `signAsync()` define      Formalizar DP-26 y
                 fijado                          secreto, expiración,      establecer
                 explícitamente                  issuer y audience, pero   explícitamente el
                 al firmar.                      no `algorithm`.           algoritmo
                                                                           aprobado.

  AUTH-02        Verificación JWT Alta           `verifyAsync()` valida    Definir allowlist
                 sin allowlist                   secreto, issuer y         estricta idéntica
                 explícita de                    audience, pero no         a la política de
                 algoritmos.                     `algorithms`.             firma.

  AUTH-03        La decisión      Alta / bloqueo Documentación recomienda  Aprobar
                 DP-26 sigue      de decisión    HS256 para monolito y     formalmente DP-26
                 pendiente de                    migrar a RS256 si se      antes de cerrar
                 aprobación                      extraen servicios;        AUTH-01 y AUTH-02.
                 formal.                         roadmap mantiene DP-26
                                                 como gate.

  AUTH-04        No se observó    Media          El flujo rota sesión y    Evaluar registro
                 evento de                       devuelve nuevos tokens    de evento sin
                 auditoría para                  sin registrar éxito.      almacenar tokens
                 refresh exitoso.                                          ni secretos.

  AUTH-05        Algunas ramas de Media          Se revoca sesión/familia  Definir eventos
                 expiración o                    sin evento explícito en   mínimos para
                 usuario inactivo                todas las ramas           expiración,
                 no registran                    revisadas.                revocación y
                 auditoría                                                 usuario inactivo.
                 visible.

  AUTH-06        Posible carrera  Alta           La lectura de token no    Actualizar token
                 al consumir                     usado ocurre antes de la  con condición
                 token de                        transacción; debe         `usedAt IS NULL`
                 recuperación.                   garantizarse consumo      dentro de la
                                                 condicional atómico.      transacción y
                                                                           comprobar filas
                                                                           afectadas, o
                                                                           aplicar bloqueo
                                                                           equivalente.

  AUTH-07        Registro de      Alta           Cambio de contraseña,     Definir política
                 auditoría ocurre                reset y revocaciones      de consistencia y
                 después de                      pueden completarse antes  registrar eventos
                 algunas                         del registro;             críticos de forma
                 operaciones                     `AuditService.record()`   transaccional
                 críticas.                       absorbe fallos.           cuando
                                                                           corresponda.

  AUTH-08        Fallos de        Alta           `AuditService.record()`   Determinar qué
                 auditoría se     condicionada   captura y registra error, eventos son
                 absorben.                       pero no propaga fallo.    obligatorios y
                                                                           cómo garantizar su
                                                                           persistencia sin
                                                                           romper
                                                                           indebidamente la
                                                                           operación.
  -------------------------------------------------------------------------------------------

### 5.3 Cookies de autenticación

La implementación de `AuthCookieService` presenta una estructura
centralizada y coherente.

  -----------------------------------------------------------------------
  ID                      Comprobación            Resultado
  ----------------------- ----------------------- -----------------------
  COOKIE-01               Access token con        Correcto
                          `HttpOnly: true`.

  COOKIE-02               Refresh token con       Correcto
                          `HttpOnly: true`.

  COOKIE-03               Cookie CSRF con         Correcto si el diseño
                          `HttpOnly: false` para  del frontend requiere
                          doble envío.            lectura

  COOKIE-04               `Secure` centralizado   Correcto en código;
                          para las tres cookies.  depende de
                                                  configuración

  COOKIE-05               `SameSite` diferenciado Correcto; validar
                          (`lax` / `strict`).     compatibilidad de
                                                  flujos

  COOKIE-06               Ruta de refresh         Correcto
                          limitada a
                          `/api/v1/auth`.

  COOKIE-07               `clearCookie()`         Correcto
                          conserva opciones de
                          dominio y ruta.

  COOKIE-08               Duración de cookie      Decisión de diseño;
                          access usa TTL de       revisar necesidad
                          refresh.
  -----------------------------------------------------------------------

La cookie de access permanece en el navegador durante el TTL de refresh,
aunque el JWT tenga una expiración menor. Esto no extiende la validez
criptográfica del JWT, pero se recomienda documentar la decisión y
valorar alinear la duración de la cookie con el access token.

### 5.4 Guards, permisos y control de acceso

  ------------------------------------------------------------------------------------------------
  ID             Hallazgo                   Severidad      Evidencia / condición  Recomendación
                                                           observada
  -------------- -------------------------- -------------- ---------------------- ----------------
  ACL-01         Guards globales están      Informativo    Throttler, Origin,     Mantener orden
                 registrados en orden       positivo       JWT, CSRF,             documentado y
                 definido.                                 Permissions,           pruebas de
                                                           BranchScope y          integración.
                                                           SegregationOfDuties.

  ACL-02         No se encontraron usos de  Media /        Decorador y guard      Exigir su uso en
                 `@BranchScope` en          pendiente      existen, pero no se    endpoints de
                 controladores actuales.    funcional      encontraron rutas que  negocio con
                                                           lo activen.            alcance por
                                                                                  sucursal.

  ACL-03         No se encontraron usos de  Media /        Guard implementado,    Aplicar en
                 `@RequireDifferentUser`.   pendiente      sin endpoints actuales flujos de
                                            funcional      que lo activen.        aprobación
                                                                                  cuando se
                                                                                  incorporen.

  ACL-04         Guard de segregación       Alta           El guard devuelve      Asegurar que
                 permite continuar si       condicionada   permitido en ausencia  endpoints
                 faltan usuario o campo de                 de datos necesarios.   protegidos
                 aprobador.                                                       exijan
                                                                                  autenticación y
                                                                                  DTO/campo de
                                                                                  aprobador
                                                                                  obligatorio.

  ACL-05         Excepción de               Media          `forceApprove`, motivo Auditar motivo y
                 autoaprobación requiere                   y permiso/superadmin.  actor; probar
                 condiciones especiales.                                          todas las
                                                                                  combinaciones.

  ACL-06         Acceso financiero depende  Media          `hasFinancialAccess`   Usar permiso
                 de sufijo de permiso.                     se calcula con         explícito o
                                                           permisos que terminan  catálogo
                                                           en `.view_financial`.  controlado;
                                                                                  centralizar
                                                                                  cálculo.

  ACL-07         Cálculo de acceso          Baja           Se observa lógica en   Centralizar para
                 financiero duplicado.                     guard y                evitar
                                                           `UsersService`.        divergencia.

  ACL-08         Sin endpoints actuales de  Informativo    `UsersModule` no       No ampliar
                 administración de                         contiene               alcance de Fase
                 roles/permisos.                           controller/servicios   1 sin requisito
                                                           de gestión.            aprobado.
  ------------------------------------------------------------------------------------------------

### 5.5 Usuarios, roles y seed

  --------------------------------------------------------------------------------------
  ID             Hallazgo           Severidad      Evidencia /        Recomendación
                                                   condición
                                                   observada
  -------------- ------------------ -------------- ------------------ ------------------
  USER-01        Seed puede asignar Alta           Upsert de rol para Exigir proceso
                 rol SUPER_ADMIN a                 usuario encontrado explícito y
                 usuario existente                 por email, sin     controlado para
                 con email                         verificación       elevación de
                 coincidente.                      adicional de       privilegios.
                                                   identidad.

  USER-02        Seed reemplaza     Alta           `deleteMany`       Documentar
                 relaciones de                     seguido de         comportamiento
                 permisos del rol.                 `createMany` para  autoritativo y
                                                   role-permission.   evitar
                                                                      sobrescribir
                                                                      asignaciones
                                                                      manuales
                                                                      inesperadamente.

  USER-03        Seed no valida de  Media          Usuario existente  Comprobar estado y
                 forma visible                     por email puede    política de
                 estado                            ser reutilizado.   recuperación antes
                 activo/eliminado                                     de asignar rol.
                 del usuario
                 existente.

  USER-04        Seed no está       Media          Varias operaciones Hacer idempotencia
                 envuelto en una                   se ejecutan en     y atomicidad
                 transacción                       pasos separados.   explícitas, con
                 global.                                              manejo de fallos
                                                                      parciales.

  USER-05        Incremento de      Baja / media   Actualización      Evaluar condición
                 intentos fallidos                 atómica por `id`;  adicional de
                 filtra por ID, no                 no se observa      estado.
                 por estado.                       filtro de usuario
                                                   activo/no
                                                   eliminado.

  USER-06        Seed no debe       Restricción    Script puede       No ejecutar hasta
                 ejecutarse durante operacional    modificar          aprobar plan y
                 auditoría.                        usuarios, roles y  revisar destino.
                                                   permisos.
  --------------------------------------------------------------------------------------

### 5.6 Auditoría y protección de datos

  -----------------------------------------------------------------------------------------------------------------------
  ID             Hallazgo         Severidad      Evidencia / condición observada           Recomendación
  -------------- ---------------- -------------- ----------------------------------------- ------------------------------
  AUD-01         El registro de   Alta           `record()` captura excepciones y no las   Clasificar eventos
                 auditoría puede  condicionada   propaga.                                  obligatorios y definir
                 fallar sin                                                                persistencia confiable.
                 detener la
                 operación.

  AUD-02         No se observó    Alta           Redacción financiera se aplica al         Diseñar sanitización de
                 sanitización                    construir la vista, no necesariamente al  secretos/tokens/credenciales
                 general antes de                guardar.                                  antes de persistir; preservar
                 almacenar                                                                 datos auditables legítimos.
                 `beforeData` /
                 `afterData`.

  AUD-03         La redacción     Media          `toView()` aplica redacción condicional.  Verificar permisos y que todos
                 financiera se                                                             los canales de lectura usen la
                 aplica al                                                                 misma política.
                 consultar.

  AUD-04         Lista fija de    Media          Claves conocidas como `amount`,           Mantener catálogo de campos
                 campos                          `balance`, `cost`, `profit`, `total`,     sensibles por dominio y
                 financieros                     etc.                                      pruebas de regresión.
                 puede ser
                 incompleta.

  AUD-05         No se observó    Alta           La utilidad revisada se centra en campos  Crear política explícita para
                 redacción                       financieros.                              passwords, hashes, tokens,
                 general de                                                                claves, datos bancarios y PII.
                 secretos y datos
                 personales.

  AUD-06         La               Media          Uso de `Object.entries` sobre objetos.    Probar comportamiento con
                 reconstrucción                                                            `Date`, Prisma Decimal y tipos
                 recursiva puede                                                           especiales; preservar tipos o
                 alterar tipos                                                             serializar explícitamente.
                 especiales.

  AUD-07         Paginación       Media          DTO tiene `Min(1)` pero no máximo.        Establecer máximo de página o
                 permite `page`                                                            limitar `skip` y coste de
                 sin máximo.                                                               consulta.

  AUD-08         Filtros de fecha Media          DTO valida formato ISO, no orden ni       Validar orden y rango máximo.
                 no validan                      intervalo máximo.
                 `from <= to`.

  AUD-09         Identificador de Baja / media   No se observó `ParseUUIDPipe` en ruta     Añadir validación de formato y
                 auditoría no                    revisada.                                 respuesta consistente.
                 muestra
                 validación UUID
                 explícita en
                 controller.

  AUD-10         Trigger protege  Alta           Migración crea triggers row-level para    Evaluar protección TRUNCATE y
                 UPDATE y DELETE, condicionada   UPDATE/DELETE; no trigger de TRUNCATE.    adaptar limpieza de pruebas
                 pero no                                                                   sin debilitar controles.
                 TRUNCATE.

  AUD-11         Prueba E2E       Crítica        `TRUNCATE ... RESTART IDENTITY CASCADE`   No ejecutar hasta blindar
                 trunca           operacional    dentro de `beforeAll`.                    destino y usar base exclusiva
                 `audit_logs`.                                                             de pruebas.

  AUD-12         Datos de actor,  Media          `toView()` redacciona                     Definir acceso, retención y
                 IP, User-Agent y                `beforeData`/`afterData`, no              exposición de metadatos
                 trace ID                        necesariamente esos metadatos.            personales.
                 permanecen
                 visibles en
                 vistas
                 revisadas.
  -----------------------------------------------------------------------------------------------------------------------

### 5.7 Idempotencia

  ---------------------------------------------------------------------------------------
  ID             Hallazgo             Severidad      Evidencia /       Recomendación
                                                     condición
                                                     observada
  -------------- -------------------- -------------- ----------------- ------------------
  IDEM-01        Interceptor global,  Media /        Infraestructura   Aplicar
                 pero no se           pendiente      registrada, sin   explícitamente a
                 encontraron usos del funcional      endpoints         operaciones
                 decorador                           activados.        mutables que
                 `@Idempotent`.                                        requieran
                                                                       idempotencia.

  IDEM-02        Una clave expirada   Alta           Reserva           Diseñar
                 puede ser reclamada                 condicional       lease/ownership y
                 mientras ejecución                  permite reiniciar recuperación
                 anterior sigue                      estado por        segura de
                 activa.                             expiración.       reservas.

  IDEM-03        No existe token de   Alta           `complete` /      Añadir
                 propiedad de                        `fail` actualizan identificador de
                 ejecución visible.                  por ID de         ejecución y
                                                     registro.         condicionar
                                                                       finalización a
                                                                       propietario
                                                                       vigente.

  IDEM-04        Ejecución antigua    Alta           Falta de          Aplicar control de
                 podría sobrescribir                 ownership/lease   concurrencia
                 estado de reserva                   en actualización. optimista o token
                 nueva.                                                de propiedad.

  IDEM-05        Se almacena          Alta           `responseBody`    Definir qué
                 respuesta completa   condicionada   persistido sin    respuestas pueden
                 para replay.                        filtrado general  almacenarse;
                                                     visible.          excluir secretos y
                                                                       datos sensibles.

  IDEM-06        Replay no restaura   Media          Se conserva       Documentar
                 todos los headers                   body/status; no   contrato de replay
                 originales.                         se observó        y persistir solo
                                                     persistencia de   headers permitidos
                                                     headers.          necesarios.

  IDEM-07        La clave puede       Media          Se incluye clave  Enmascarar o
                 aparecer en                         en metadatos de   hashear la clave.
                 auditoría.                          evento.

  IDEM-08        Respuestas de error  Media          Estados failed    Definir política
                 se almacenan y                      pueden devolver   de errores
                 reproducen.                         payload           reintentables y
                                                     almacenado.       evitar persistir
                                                                       detalles internos.

  IDEM-09        Fallo al completar   Alta           Si `complete`     Diseñar
                 puede ocurrir                       falla,            consistencia entre
                 después de éxito de                 interceptor puede transacción de
                 negocio.                            marcar operación  negocio e
                                                     como failed pese  idempotencia, o
                                                     al efecto de      mecanismo de
                                                     negocio.          reconciliación.

  IDEM-10        Purga elimina        Media          Servicio de purga Evitar borrar
                 registros expirados                 elimina claves    reservas activas
                 independientemente                  expiradas.        no recuperadas;
                 del estado.                                           aplicar política
                                                                       de
                                                                       retención/lease.

  IDEM-11        Error al marcar      Media          Manejo de error   Preservar
                 failed podría                       secundario en     excepción original
                 ocultar error                       interceptor       y registrar fallo
                 original.                           requiere          secundario sin
                                                     robustecerse.     sustituirla.
  ---------------------------------------------------------------------------------------

### 5.8 Sesiones

  ---------------------------------------------------------------------------------------
  ID             Hallazgo               Severidad      Evidencia /      Recomendación
                                                       condición
                                                       observada
  -------------- ---------------------- -------------- ---------------- -----------------
  SES-01         Creación concurrente   Media          Verificación y   Serializar por
                 podría superar máximo                 creación pueden  usuario o usar
                 de sesiones.                          competir entre   mecanismo atómico
                                                       transacciones.   de límite.

  SES-02         Rotación usa           Positivo       Si no actualiza  Mantener y cubrir
                 transacción y verifica                exactamente una  con pruebas
                 actualización de                      fila, lanza      concurrentes.
                 sesión anterior.                      error y
                                                       revierte.

  SES-03         Purga elimina sesiones Media          Política de      Definir retención
                 expiradas/revocadas.                  retención no     para
                                                       confirmada.      investigaciones
                                                                        de seguridad y
                                                                        cumplimiento.

  SES-04         Razón de revocación y  Baja / media   No se confirmó   Revisar modelo y
                 `lastUsedAt` requieren                persistencia     eventos asociados
                 revisión.                             consistente en   antes de cerrar.
                                                       todos los
                                                       flujos.
  ---------------------------------------------------------------------------------------

### 5.9 DTO y validación de entradas

  ----------------------------------------------------------------------------------------
  ID             Hallazgo        Severidad      Evidencia / condición     Recomendación
                                                observada
  -------------- --------------- -------------- ------------------------- ----------------
  DTO-01         Paginación      Media          `@Min(1)` sin `@Max`.     Establecer
                 `page` no tiene                                          límites de
                 máximo.                                                  coste.

  DTO-02         Campo `sort`    Media          Máximo de longitud, sin   Usar
                 acepta cadena                  allowlist visible.        enum/allowlist
                 arbitraria.                                              por endpoint
                                                                          antes de
                                                                          construir
                                                                          ordenamientos.

  DTO-03         Intervalo de    Media          `from` y `to` son fechas  Rechazar
                 fechas no                      válidas por separado.     `from > to` y
                 valida orden.                                            limitar
                                                                          intervalo.

  DTO-04         Búsqueda y      Baja           Campos existen en DTO     Eliminar campos
                 ordenamiento                   compartido pero no se     no soportados o
                 pueden no estar                usan en controller        implementarlos
                 implementados                  revisado.                 con reglas
                 en auditoría.                                            seguras.

  DTO-05         Validación      Positivo       `whitelist`,              Mantener.
                 global estricta                `forbidNonWhitelisted`,
                 está                           `transform`; no hay
                 configurada.                   conversión implícita.
  ----------------------------------------------------------------------------------------

### 5.10 Errores y logging

  ---------------------------------------------------------------------------------------------------
  ID             Hallazgo             Severidad      Evidencia / condición  Recomendación
                                                     observada
  -------------- -------------------- -------------- ---------------------- -------------------------
  LOG-01         Logger Pino          Positivo       Authorization,         Mantener.
                 estructurado con                    cookies, password,
                 redacción de varias                 tokens y otras rutas.
                 claves sensibles.

  LOG-02         Lista de redacción   Alta           No se observaron rutas Ampliar redacción y
                 no cubre todas las                  exhaustivas para       probar con payloads
                 variantes sensibles.                `passwordHash`,        representativos.
                                                     `secret`, `apiKey`,
                                                     `clientSecret`,
                                                     `resetToken`, etc.

  LOG-03         Trace ID se valida y Positivo       Regex de longitud y    Mantener.
                 propaga en                          caracteres; UUID si
                 respuesta.                          inválido.

  LOG-04         Cliente puede        Baja           Se acepta              Considerar límites de
                 proponer trace ID                   `X-Request-Id` si      confianza y evitar usarlo
                 válido.                             cumple regex.          como
                                                                            identidad/autorización.

  ERR-01         Mensajes             Positivo       Filtro devuelve error  Mantener.
                 desconocidos se                     genérico para
                 ocultan en                          excepciones
                 producción.                         desconocidas.

  ERR-02         Errores Prisma       Positivo       P2002, P2003, P2025,   Mantener revisando
                 conocidos tienen                    P2000.                 detalles expuestos.
                 mapeo específico.

  ERR-03         Detalles Prisma      Media          `target` o             Sanitizar antes de
                 pueden revelar                      `field_name` incluidos responder al cliente.
                 nombres internos.                   en detalles.

  ERR-04         `AppError.details`   Alta           Estructura permite     Definir esquema público
                 se devuelve sin                     detalles internos en   de errores y filtrar
                 sanitización                        producción.            detalles.
                 general.

  ERR-05         Excepciones HTTP     Media          `HttpException` puede  Normalizar mensajes y
                 pueden incluir                      transportar contenido  detalles públicos.
                 respuesta original.                 arbitrario.

  ERR-06         Se registra          Media          Filtro registra objeto Confirmar redacción de
                 excepción completa.                 de error.              propiedades anidadas y
                                                                            mensajes con datos
                                                                            sensibles.

  ERR-07         URL original puede   Media          Logging usa            Registrar path sin query
                 contener query                      `originalUrl`/`url`.   o aplicar filtrado de
                 string sensible.                                           parámetros.

  ERR-08         Errores almacenados  Alta           Payload completo se    Reutilizar esquema
                 por idempotencia     condicionada   almacena.              público sanitizado.
                 pueden incluir
                 detalles.
  ---------------------------------------------------------------------------------------------------

### 5.11 Base de datos y migraciones

  ----------------------------------------------------------------------------------------------------------
  ID             Hallazgo            Severidad       Evidencia / condición observada    Recomendación
  -------------- ------------------- --------------- ---------------------------------- --------------------
  DB-01          Migración crea      Positivo        Migración `0001_init`.             Mantener revisión de
                 tablas, enums, PK,                                                     SQL generado.
                 FK e índices
                 principales.

  DB-02          Email normalizado a Positivo        `users_email_lowercase_check`.     Mantener.
                 minúsculas mediante
                 CHECK.

  DB-03          Expiración de       Positivo        `idempotency_keys_expiry_check`.   Mantener.
                 idempotencia
                 posterior a
                 creación.

  DB-04          Auditoría protegida Positivo        Función y triggers `BEFORE UPDATE` Mantener y probar.
                 contra UPDATE y                     / `BEFORE DELETE`.
                 DELETE.

  DB-05          No existe           Alta            No se observó trigger de truncate. Evaluar privilegios
                 protección de       condicionada                                       y protección
                 TRUNCATE para                                                          adicional.
                 auditoría.

  DB-06          No se observó CHECK Baja            Campo numérico sin restricción     Añadir si el
                 para intentos                       identificada.                      invariante lo
                 fallidos no                                                            requiere.
                 negativos.

  DB-07          No se observaron    Media           Restricciones adicionales no       Definir invariantes
                 checks de                           presentes.                         y añadir
                 coherencia de                                                          restricciones
                 expiración/estado                                                      justificadas.
                 de sesiones.

  DB-08          No se observó       Media           Servicio invalida tokens previos,  Evaluar necesidad de
                 unicidad para un                    pero no hay constraint             protección
                 único reset token                   identificado.                      concurrente a nivel
                 activo por usuario.                                                    de BD.

  DB-09          Restricciones y     Media           Parte de las reglas existe solo en Documentar y
                 triggers SQL no                     SQL.                               verificar que
                 están representados                                                    futuras migraciones
                 íntegramente en                                                        preserven esos
                 Prisma schema.                                                         objetos.

  DB-10          Migración inicial   Bloqueo         `migrate status` muestra           Aplicar solo después
                 sigue pendiente.    operativo       `0001_init` pendiente.             de aprobar cambios y
                                                                                        plan de
                                                                                        respaldo/rollback.

  DB-11          Configuración de    Baja /          Prisma advierte sobre              Migrar a
                 seed en             mantenimiento   configuración antigua.             `prisma.config.ts`
                 `package.json` está                                                    antes de Prisma 7.
                 deprecada.
  ----------------------------------------------------------------------------------------------------------

------------------------------------------------------------------------

## 6. Riesgos críticos de operación de pruebas

### 6.1 Riesgo E2E sobre base equivocada

La configuración E2E comparte `test/setup-env.ts` con Jest unitario. En
dicho archivo, `DATABASE_URL` se define usando `??`, lo que permite
heredar un valor externo si ya existe.

La prueba `auth.e2e-spec.ts` ejecuta en `beforeAll`:

``` sql
TRUNCATE TABLE
  "audit_logs",
  "idempotency_keys",
  "sessions",
  "password_reset_tokens",
  "user_branch_access",
  "role_permissions",
  "branches",
  "permissions",
  "roles",
  "users"
RESTART IDENTITY CASCADE;
```

Esta operación es destructiva. Si la URL apunta por error a una base de
desarrollo o producción, puede borrar datos.

### 6.2 Controles obligatorios antes de E2E

No ejecutar pruebas E2E hasta que se cumplan todos estos puntos:

1.  Separar setup unitario y E2E.
2.  Forzar URL de base de pruebas sin heredar una URL arbitraria.
3.  Validar protocolo, host, puerto y nombre exacto de base.
4.  Rechazar cualquier base que no sea explícitamente de pruebas.
5.  Confirmar que el servicio PostgreSQL de pruebas está disponible en
    el puerto esperado.
6.  Confirmar que la base de pruebas es exclusiva y no contiene
    información real.
7.  Revisar la estrategia de limpieza y sus dependencias `CASCADE`.
8.  Mantener respaldos y no ejecutar pruebas destructivas contra bases
    ajenas.

**Estado:** bloqueado. No se ejecutaron pruebas E2E durante esta
auditoría.

------------------------------------------------------------------------

## 7. Decisiones de arquitectura pendientes

### 7.1 DP-26 --- algoritmo JWT

La documentación revisada recomienda HS256 para el monolito y migrar a
RS256 si se extraen servicios. Sin embargo, DP-26 permanece como
decisión pendiente/gate de aprobación.

Acciones:

-   Aprobar formalmente el algoritmo.
-   Registrar la decisión en el decision log.
-   Configurar algoritmo explícito en firma y verificación.
-   Definir política de rotación de secretos.
-   Agregar pruebas que rechacen algoritmos no permitidos.

### 7.2 Archivo de decisiones

El roadmap referencia `docs/decisions/decision-log.md`, pero durante la
revisión se observó que el directorio `docs/decisions` y ese archivo no
estaban presentes en la estructura consultada. Debe corregirse la
referencia o crear el artefacto aprobado cuando se autorice
documentación.

### 7.3 Credenciales en archivo plaintext

Se identificó una referencia a `importanteDatos.txt` en la raíz del
proyecto que contiene credenciales. Debe considerarse expuesta y no
utilizarse para producción. Antes de usar credenciales reales:

-   Rotar las credenciales.
-   Retirar el archivo del repositorio y del historial cuando
    corresponda.
-   Utilizar secretos gestionados fuera del código.
-   Verificar permisos y acceso al archivo.
-   No incluir secretos en informes, logs ni capturas.

------------------------------------------------------------------------

## 8. Plan de corrección recomendado

Se recomienda corregir en el siguiente orden. No ejecutar todos los
cambios de una sola vez; cada bloque debe revisarse, implementarse y
validarse por separado.

### Prioridad 0 --- Bloqueos antes de producción o pruebas destructivas

  ----------------------------------------------------------------------------
  Orden             Actividad         Archivos / componentes Criterio de
                                      principales            aceptación
  ----------------- ----------------- ---------------------- -----------------
  P0-01             Endurecer reglas  `env.validation.ts`    Arranque
                    condicionales de                         rechazado con
                    entorno                                  combinaciones
                    productivo.                              inseguras.

  P0-02             Fijar algoritmo   `token.service.ts`,    Firma y
                    JWT aprobado.     `jwt-auth.guard.ts`,   verificación usan
                                      `app.module.ts`,       allowlist
                                      documentación DP-26    explícita y
                                                             pruebas
                                                             negativas.

  P0-03             Aislar pruebas    `test/setup-env.ts`,   No puede apuntar
                    E2E.              Jest configs,          a una base que no
                                      `auth.e2e-spec.ts`     sea de pruebas.

  P0-04             Proteger Swagger  `app.factory.ts`,      Deshabilitado por
                    en producción.    `swagger.config.ts`,   defecto o acceso
                                      `env.validation.ts`    protegido con
                                                             autorización
                                                             aprobada.

  P0-05             Resolver secretos `.env`, archivos de    Credenciales
                    y credenciales    credenciales,          rotadas; no
                    expuestas.        repositorio            quedan secretos
                                                             válidos en
                                                             repositorio.
  ----------------------------------------------------------------------------

### Prioridad 1 --- Integridad y seguridad de operaciones

  -----------------------------------------------------------------------------------------
  Orden             Actividad          Componentes                      Criterio de
                                                                        aceptación
  ----------------- ------------------ -------------------------------- -------------------
  P1-01             Corregir carrera   `AuthService`                    Solo una solicitud
                    de reset token.                                     puede consumir un
                                                                        token.

  P1-02             Diseñar            `AuditService`, `AuthService`    Eventos críticos no
                    persistencia de                                     desaparecen
                    auditoría para                                      silenciosamente.
                    eventos críticos.

  P1-03             Sanitizar          `AuditService`,                  No se
                    auditoría y        `financial-redaction.util.ts`,   almacenan/exponen
                    errores.           filtro de errores                secretos; redacción
                                                                        probada.

  P1-04             Fortalecer         `IdempotencyService`,            Una ejecución
                    idempotencia con   interceptor, schema/migración    antigua no puede
                    ownership/lease.                                    sobrescribir una
                                                                        nueva.

  P1-05             Controlar          Interceptor/servicio             Solo payloads
                    respuestas                                          permitidos y
                    almacenadas por                                     sanitizados se
                    idempotencia.                                       reproducen.

  P1-06             Definir límites de `SessionsService`                Pruebas
                    sesión                                              concurrentes
                    concurrente.                                        demuestran
                                                                        cumplimiento del
                                                                        máximo.
  -----------------------------------------------------------------------------------------

### Prioridad 2 --- Robustez y calidad

  ----------------------------------------------------------------------------------
  Orden             Actividad             Componentes             Criterio de
                                                                  aceptación
  ----------------- --------------------- ----------------------- ------------------
  P2-01             Booleanos y enteros   `env.validation.ts`     Valores mal
                    estrictos.                                    formados impiden
                                                                  arranque.

  P2-02             Validar URLs y        `env.validation.ts`     URLs y valores
                    parámetros de                                 vacíos/inválidos
                    entorno.                                      rechazados.

  P2-03             Limitar paginación y  DTOs y servicios        Consultas con
                    filtros.                                      rangos excesivos
                                                                  rechazadas.

  P2-04             Allowlist de          DTOs/controladores      No se acepta sort
                    ordenamientos.                                arbitrario.

  P2-05             Redacción de logging  Logger y                Sin secretos en
                    y errores.            `AllExceptionsFilter`   respuestas ni
                                                                  logs.

  P2-06             Política de retención Servicios y             Retención definida
                    de                    documentación           y aprobada.
                    auditoría/sesiones.

  P2-07             Restricciones SQL     Migraciones y schema    Invariantes
                    adicionales           Prisma                  críticos
                    justificadas.                                 protegidos en BD.

  P2-08             Actualizar            `package.json`,         Sin configuración
                    configuración de      `prisma.config.ts`,     deprecada
                    Prisma/Jest.          Jest                    relevante.
  ----------------------------------------------------------------------------------

------------------------------------------------------------------------

## 9. Criterios de aceptación para autorizar producción

El backend no debería considerarse listo para producción hasta cumplir,
como mínimo:

-   [ ] DP-26 aprobado y algoritmo JWT explícito en firma/verificación.
-   [ ] `JWT_SECRET` fuerte, aleatorio, externo al repositorio y con
    rotación definida.
-   [ ] `COOKIE_SECURE=true` obligatorio en producción.
-   [ ] `SWAGGER_ENABLED=false` por defecto en producción o Swagger
    protegido.
-   [ ] `ALLOW_MISSING_ORIGIN=false` obligatorio en producción.
-   [ ] `AUTH_DEV_RETURN_RESET_TOKEN=false` obligatorio en producción.
-   [ ] CORS contiene únicamente orígenes productivos autorizados.
-   [ ] Nginx es el proxy confiable previsto y el backend no está
    expuesto directamente.
-   [ ] Las cookies se prueban bajo HTTPS real.
-   [ ] Se valida que errores y logs no expongan secretos ni datos
    sensibles.
-   [ ] Se resuelve la carrera de consumo de reset tokens.
-   [ ] Se define la garantía de persistencia de auditoría para eventos
    críticos.
-   [ ] Se corrigen los riesgos de concurrencia del mecanismo de
    idempotencia.
-   [ ] Se implementa aislamiento verificable de la base E2E.
-   [ ] Se confirma respaldo y recuperación conforme a RPO/RTO
    documentados.
-   [ ] Se revisan y rotan credenciales que hayan estado en archivos
    plaintext.
-   [ ] Migraciones SQL, restricciones y triggers son revisados antes de
    aplicar.
-   [ ] Build, typecheck, lint y pruebas unitarias vuelven a aprobar
    después de los cambios.
-   [ ] E2E se ejecuta únicamente contra base de pruebas exclusiva y
    verificada.

------------------------------------------------------------------------

## 10. Restricciones para la siguiente etapa

Hasta aprobar formalmente el plan:

-   No ejecutar `prisma migrate dev`.
-   No ejecutar `prisma migrate deploy`.
-   No ejecutar `prisma db seed` ni `prisma:seed`.
-   No ejecutar `idempotency:purge`.
-   No ejecutar pruebas E2E.
-   No ejecutar `TRUNCATE`, `DELETE`, `DROP` ni limpiezas manuales.
-   No cambiar credenciales productivas sin un procedimiento de rotación
    aprobado.
-   No modificar varios archivos en un mismo paso sin revisar cada
    cambio.

La corrección debe hacerse de manera incremental: un objetivo, un
archivo o conjunto mínimo de archivos relacionados, revisión del diff y
validación no destructiva.

------------------------------------------------------------------------

## 11. Limitaciones de la auditoría

Este informe se basa en los archivos y resultados compartidos durante la
revisión. No se inspeccionó un VPS productivo, reglas de firewall,
configuración real de Nginx, certificados TLS, secretos del entorno de
despliegue, proveedor SMTP, almacenamiento MinIO ni políticas reales de
backup.

Tampoco se ejecutaron pruebas dinámicas, pruebas de carga, análisis de
dependencias vulnerables ni pruebas de penetración.

Los hallazgos condicionados deben confirmarse en el entorno y con los
módulos correspondientes antes de clasificarlos como vulnerabilidades
explotables. Los valores de las variables de `.env` se ocultaron durante
la inspección, por lo que este informe no afirma que los valores
actuales sean inseguros.

------------------------------------------------------------------------

## 12. Conclusión

El backend de EUMAQUIMIN ERP Fase 1 cuenta con una base técnica
funcional y una arquitectura coherente para continuar su desarrollo como
monolito modular. Las validaciones de compilación, tipado y pruebas
unitarias ejecutadas fueron satisfactorias.

No obstante, la auditoría detectó riesgos relevantes en configuración de
producción, política JWT, aislamiento E2E, auditoría de eventos
críticos, idempotencia y tratamiento de información sensible.

**Dictamen técnico:** continuar con la corrección controlada de los
hallazgos antes de autorizar despliegue productivo. Mantener bloqueadas
las operaciones destructivas y las pruebas E2E hasta implementar y
verificar sus salvaguardas.

La siguiente actividad recomendada es iniciar por **P0-01:
endurecimiento de `env.validation.ts`**, sin tocar la base de datos.
Cada cambio debe contar con revisión del diff y pruebas específicas
antes de avanzar al siguiente archivo.

------------------------------------------------------------------------

**Fin del informe**
