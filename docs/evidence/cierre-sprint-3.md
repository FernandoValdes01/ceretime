# Evidencia de cierre del Sprint 3 (TI2-179)

Registro de [TI2-179](https://linear.app/ceretime/issue/TI2-179): demostrar el proceso completo, desde la solicitud hasta el cierre y la consulta del historial, en una misma versión y con datos ficticios. Cada criterio indica tarea, entrega, versión, pasos y resultado. Lo pendiente, fallido o bloqueado figura como parte faltante: una simulación o una credencial pendiente no cuenta como terminada.

Fecha de corte: 28/11/2026. Versión final: la cabecera de la PR de TI2-179, que integra `main` en `a0f66279` con `4edc23ce`; después de ese merge la rama solo cambia documentación y la prueba de TI2-179.

## Versión y entorno

<!-- cspell:ignore lulloa -->

- **Versión final:** la cabecera de la rama `lulloa/ti2-179-desplegar-la-web-con-datos-ficticios-y`, con `main` en `a0f66279` integrado en `4edc23ce`. Sobre ella corren las pruebas automáticas; producción sirve `a0f66279`, el mismo código de la aplicación.
- **Versión del recorrido en desarrollo:** `572fa661`, que integra `main` en `4acf1da5` (TI2-155, #212). Es anterior a TI2-171, TI2-172 y TI2-168; sobre la versión final solo se repitió el Estudiante en producción (ver «Partes faltantes»).
- **Pruebas automáticas:** `convex-test` con identidades simuladas; no usan un deployment.
- **Recorrido en la interfaz:** deployment de desarrollo propio de Convex con `TEST_SEEDS_ENABLED=true` y la Web local. La carga de `operations/fictitiousData:load` se rechaza en producción, por diseño.
- **Cuentas que pueden iniciar sesión:** solo `@alu.uct.cl` y `@uct.cl` (`hd` en `convex/infrastructure/auth/google_providers.ts`). Las cuentas del dataset usan el emisor inventado `dataset-ficticio` y no pueden iniciar sesión.
- **Producción:** Web en `https://ceretime.inf.uct.cl` y Convex propio en el Kubero de la universidad, sin semillas. Lo comprobado está en «Producción».

## Criterios

| Criterio | Tarea | Entrega | Versión | Resultado |
| --- | --- | --- | --- | --- |
| Proceso completo con los cuatro roles en una misma secuencia | TI2-179 | S4 | `1cfbe37b` y `572fa661` | Cumplido en pruebas automáticas y en el recorrido, con el Estudiante en la interfaz y los demás roles por la API pública |
| Permisos entre usuarios | TI2-179 sobre TI2-86, TI2-127 y TI2-140 | S4 | `1cfbe37b` | Cumplido en pruebas automáticas |
| Revocación del practicante | TI2-179 sobre TI2-127 y TI2-140 | S4 | `1cfbe37b` y `572fa661` | Cumplido en pruebas automáticas y en el recorrido |
| Reservas simultáneas | TI2-179 sobre TI2-84, TI2-96 y TI2-120 | S4 | Versión final | Cumplido en pruebas automáticas como reservas sucesivas del mismo cupo: la segunda se rechaza con `conflict`. La concurrencia real en un deployment no se probó (ver «Partes faltantes») |
| Estados y cierre sin reapertura | TI2-179 sobre TI2-152 | S4 | `1cfbe37b` y `572fa661` | Cumplido en pruebas automáticas y en el recorrido |
| Plazos de justificación | TI2-119 y TI2-147 | S4 | `572fa661` | Cumplido en pruebas existentes |
| Reintentos y recuperación de avisos y Calendar | TI2-159, TI2-160 y TI2-162 | S4 | `572fa661` | Cumplido en pruebas existentes con dobles y en el recorrido: el correo real se recuperó tras `not_configured` (ver «Correo real») |
| Contratos completos para Web y Mobile | TI2-179 | S4 | `1a96cdff` | Cumplido. El hallazgo del formato de error de acompañamientos lo resuelve TI4-84 (#219) |
| Correo real | TI2-179 sobre TI2-159 | S4 | `572fa661` | Cumplido en el deployment de desarrollo, con un remitente de prueba (ver «Correo real») |
| Push real | TI2-179 sobre TI2-160 | S4 | `4f7a3e8b` | Envío cumplido en el deployment de desarrollo. La pantalla para activarlo llegó después con TI2-172 (ver «Push real») |
| Google Calendar y `.ics` reales | TI2-179 sobre TI2-122, TI2-161 y TI2-162 | S4 | `572fa661` | Cumplido en el recorrido: vínculo, evento creado al reservar y `.ics` descargado |
| Validación funcional por CERETI | CERETI | — | — | Pendiente. Fecha y responsable sin registrar |
| Validación del lenguaje por CERETI | CERETI | — | — | Pendiente. Fecha y responsable sin registrar |

## Proceso completo en pruebas automáticas

**Pasos.** `convex/tests/acceptance.test.ts`, prueba «TI2-179: el proceso completo funciona junto con los cuatro roles». Recorre la API pública en una sola secuencia, con el reloj fijado en el lunes 2027-01-04 de la agenda:

1. El Administrador se crea con `ensureBootstrapAdmin`. El Profesional y el Practicante se crean pendientes con `createTestUser`.
2. El Profesional pendiente no puede habilitar al Practicante. El Administrador habilita al Profesional (`enabledBy` del Administrador) y el Profesional habilita al Practicante (`enabledBy` del Profesional).
3. El Estudiante entra por `ensureMyProfile` y crea la solicitud. El Practicante no puede tomarla; el Profesional la toma y la acepta, y se abre el acompañamiento.
4. Antes de la asignación el Practicante queda denegado; después ve la vista `minimized`.
5. El Administrador registra una sala que cubre la necesidad de acceso y el Profesional publica su bloque en ella. La búsqueda ofrece el cupo y, de dos reservas del Estudiante para ese cupo, una se cumple y la otra se rechaza con `conflict`, así que queda una sola atención. `convex-test` ejecuta las mutations en serie: esto prueba la regla de exclusión, no dos transacciones solapadas.
6. El Practicante no puede registrar la atención; el Profesional la registra como realizada y guarda el seguimiento con una nota interna.
7. El Profesional lee la vista `professional` con la nota, el Estudiante la vista `shared` y el Practicante la vista `minimized`, ambas sin la nota. El Administrador no accede al acompañamiento.
8. Al revocar al Practicante, pierde el acceso al seguimiento y al acompañamiento desde la llamada siguiente.
9. Al cerrar, el acompañamiento no se reactiva (`conflict`) ni admite reservas. El Estudiante sigue viendo el estado cerrado y su historial, sin la nota interna.

**Resultado.** Sobre la versión final, `bun run test:convex`: 100 archivos y 1757 pruebas OK; `bun run test:web`: 44 archivos y 734 pruebas OK; `bun run --cwd apps/web build`: OK. `tsc` de `convex/tsconfig.json` y `convex/tsconfig.tests.json`: 0 errores. `bun run lint` y `bun run format:check`: OK.

## Recorrido en la interfaz

**Entorno.** Deployment de desarrollo propio con las funciones de `572fa661` (`bunx convex dev --once`) y la Web local (`bun run --cwd apps/web dev`). El Estudiante es una cuenta institucional real que solo carga datos ficticios. El Profesional, el Practicante y el Administrador son las cuentas del dataset (`dataset-ficticio|profesional-1`, `practicante-1` y `administrador-1`): no pueden iniciar sesión, así que sus pasos se ejecutan con `bunx convex run <función pública> --identity`, contra la misma API pública que usa la Web.

**Atención probada.** La del viernes 27/11/2026 de 21:45 a 22:45 en la Sala F-179 (acompañamiento con código `CER-TG1N-80JK`). Otros eventos que aparezcan en las capturas del calendario no forman parte del recorrido.

| Paso | Rol y vía | Resultado |
| --- | --- | --- |
| 1 | Operador, `ensureBootstrapAdmin` | Administrador creado una sola vez en el deployment |
| 2 | Estudiante, interfaz | Google Calendar conectado con el permiso `calendar.events`; la sección «Atenciones» confirma la conexión |
| 3 | Estudiante, interfaz | Solicitud enviada con «Sala físicamente accesible», modalidad presencial; queda «Recibida» |
| 4 | Profesional, `takeRequest` y `acceptRequest` | Solicitud en revisión y luego aceptada; se abre el acompañamiento |
| 5 | Administrador, `createSpace` | Sala F-179 con la condición «Sala físicamente accesible» |
| 6 | Profesional, `assignAccompanimentAccess` | Practicante asignado. Su lectura con `getAccompaniment` es `minimized`: solo objetivo y estado, sin necesidades ni datos del Estudiante |
| 7 | Profesional, `publishBlock` | Bloque del viernes de 21:45 a 22:45, presencial en la Sala F-179 |
| 8 | Estudiante, interfaz | Reserva del cupo. La atención queda «Programada · Presencial · Agregada a Google Calendar» sin acción manual (`calendarSyncStatus: synced`) |
| 9 | Estudiante, Google Calendar | El evento aparece a las 21:45 con el título genérico «Atención programada» y sin ubicación |
| 10 | Estudiante, interfaz | `.ics` descargado y abierto correctamente |
| 11 | Profesional, `recordAppointmentAttendance` y `saveFollowUpRecord` a las 21:26 | Rechazados con `conflict` sin escribir: la atención todavía no empezaba y no admite seguimiento |
| 12 | Profesional, los mismos comandos a las 21:46 | Atención «Realizada» y seguimiento guardado con un acuerdo, una tarea del Estudiante, próximos pasos y una nota interna |
| 13 | Profesional y Practicante, `getFollowUpRecord` | El Profesional recibe la vista `professional` con la nota interna; el Practicante, la vista `minimized` con acuerdos, tareas y próximos pasos, sin la nota |
| 14 | Estudiante, interfaz | El historial muestra «Atención del viernes, 27 de noviembre de 2026 · Realizada» con acuerdos, tareas y próximos pasos. La nota interna no está en la página ni en el HTML |
| 15 | Profesional, `revokeAccompanimentAccess` | Practicante revocado. Desde la llamada siguiente, `getAccompaniment` y `getFollowUpRecord` lo deniegan |
| 16 | Profesional, `closeAccompaniment` y `reactivateAccompaniment` | Acompañamiento cerrado; reactivarlo responde `conflict` |
| 17 | Estudiante, interfaz | Estado «Cerrado» con aviso de solo lectura, atenciones sin acciones de calendario, historial visible y sin el formulario de necesidades |
| 18 | Cron de reintentos, tras cargar las credenciales a las 23:22 | Las cuatro entregas para el Estudiante, que llevaban 7 intentos con `not_configured`, pasan a `sent` en el intento 8 (23:29 y 23:34) sin que nadie repita la acción |
| 19 | Cron de reintentos | La entrega para la cuenta ficticia del Profesional queda en `failed` con `invalid_destination` y sin más reintentos: su correo no está en `EMAIL_ALLOWED_RECIPIENTS` |
| 20 | Estudiante, Chrome | Navegador suscrito a push desde la consola con las funciones de la Web; `pushSubscriptions` guarda una suscripción del Estudiante con endpoint de `fcm.googleapis.com` |
| 21 | Estudiante, interfaz | Una solicitud ficticia nueva genera el aviso «solicitud recibida»: sus entregas `push` y `email` quedan en `sent` al primer intento, a la misma hora. La notificación aparece en Windows y el correo llega al buzón institucional |

**Capturas.** Calendar conectado, solicitud enviada, atención agregada a Google Calendar, evento en Google Calendar, seguimiento del Estudiante sin la nota interna, acompañamiento cerrado y correos genéricos recibidos. Están en el cuerpo de la PR de TI2-179.

## Correo real

**Configuración.** En el deployment de desarrollo se cargaron `GMAIL_SENDER_ADDRESS`, `GMAIL_SENDER_REFRESH_TOKEN` y `EMAIL_ALLOWED_RECIPIENTS` según `docs/operaciones/correo-institucional.md`. El token con alcance `gmail.send` se generó en OAuth 2.0 Playground con el cliente OAuth del proyecto de Google Cloud de CERETIME y lo cargó su titular, sin pasar por el repositorio ni por el chat. `EMAIL_ALLOWED_RECIPIENTS` contiene solo el buzón institucional del Estudiante del recorrido.

**Excepción de desarrollo.** La guía pide un remitente institucional. En este deployment el remitente es una cuenta Gmail personal del responsable de TI2-179, agregada como usuario de prueba en el proyecto de Google Cloud por quien lo administra, porque la cuenta institucional no pudo autorizar `gmail.send`. El código no restringe el dominio del remitente (`convex/infrastructure/notifications/gmail_sender.ts`). Producción no cambia y sigue con el remitente que define TI2-159. Mientras la aplicación de Google siga en modo de prueba, el token vence a los 7 días.

**Resultado.** Pasos 18 y 19 del recorrido. En el buzón del Estudiante llegaron los cuatro correos, todos con el asunto «Tienes una actualización pendiente» y el cuerpo «Revisa las novedades en la aplicación.», sin mencionar a CERETI, la solicitud, la sala ni las necesidades. Los avisos generados mientras faltaba la configuración no se perdieron: el cron los envió en cuanto existieron las credenciales.

## Push real

**Configuración.** En el deployment de desarrollo se cargaron `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY` y `VAPID_SUBJECT` con un par P-256 nuevo, generado como indica `docs/operaciones/notificaciones-push.md`. La clave privada pasó directo a `bunx convex env set` sin mostrarse en la terminal ni guardarse en archivos. Producción no cambia.

**Suscripción.** El 27/11/2026 ninguna pantalla de la Web activaba push, así que el navegador se suscribió desde la consola de Chrome con las mismas funciones que trae la Web: `subscribeBrowserPush` de `apps/web/src/infrastructure/notifications/web-push.ts` y la mutación pública `activatePushSubscription`. El navegador integrado de la herramienta de desarrollo tiene las notificaciones bloqueadas y no sirve para esta prueba.

**Resultado.** Pasos 20 y 21 del recorrido. El aviso salió por push y por correo al primer intento y el Estudiante vio la notificación del sistema. Su texto lo define `toExternalNotification`, el mismo que usa el correo, sin mencionar a CERETI ni el recurso.

**Pantalla.** Después del recorrido, TI2-172 (#214) agregó la activación de push en `/estudiante/avisos` y `/profesional/avisos`, con las mismas funciones. En producción la pantalla responde que push no está disponible, porque ese deployment no tiene `VAPID_*` (ver «Producción»).

## Producción

Comprobado el 28/11/2026 sobre `main` en `a0f66279`, con la cuenta institucional del responsable como Estudiante y datos ficticios.

| Comprobación | Resultado |
| --- | --- |
| Despliegue | Desde #213 (TI2-171) fallaba la construcción de la imagen Web, porque `privacy-notice.ts` importa `docs/privacidad-aviso.md` y el Dockerfile no lo copiaba; «Deploy to Kubero» quedaba omitido mientras Convex sí se desplegaba. Corregido en `a0f66279`: la imagen se construye y Kubero publica la Web al día |
| Cabeceras de `ceretime.inf.uct.cl` | CSP cuyo `connect-src` admite el Convex de Kubero y todavía los dominios de Convex Cloud (`*.convex.cloud` y `*.convex.site`), `Strict-Transport-Security`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff` y `Referrer-Policy` |
| Backend | `/version` del Convex de Kubero responde 200 y el bundle apunta a `ceretime-convex.inf.uct.cl` |
| Inicio de sesión | La cuenta institucional entra al Portal del Estudiante |
| Solicitud | Una solicitud ficticia queda registrada y genera el aviso «Se recibió una solicitud», pendiente en `/estudiante/avisos` |
| Push | La pantalla responde «Los avisos push no están disponibles por ahora»: el deployment no tiene `VAPID_*` y el aviso sigue en la bandeja |
| Google Calendar | Conectado desde la misma pantalla |

**Captura.** Bandeja de avisos del Estudiante en producción, en el cuerpo de la PR de TI2-179.

## Cobertura existente por tema

| Tema | Dónde |
| --- | --- |
| Permisos y vistas por rol | `authorization.test.ts`, `authorizationIntern.test.ts`, `role_permissions.test.ts`, `practitionerMinimization.test.ts` |
| Revocación | `internAccess.test.ts`, `internManagement.test.ts`, `appointmentChangesApi.test.ts`, «TI2-120 API: revocar la asignación…» en `acceptance.test.ts` |
| Reservas simultáneas | Pruebas TI2-84, TI2-96 y TI2-120 de `acceptance.test.ts` |
| Estados del acompañamiento | `accompanimentStatusApi.test.ts` |
| Plazos de justificación | `appointmentChangesApi.test.ts`, `justificationExpiration.test.ts` |
| Reintentos de avisos | `emailNotificationDelivery.test.ts`, `pushNotificationDelivery.test.ts` |
| Calendar | `calendarApi.test.ts`, `calendarLinkApi.test.ts`, `calendarSyncApi.test.ts` |
| Dataset ficticio | `fictitiousData.test.ts` |

## Revisión de contratos

**Pasos.** Se cruzaron las 86 funciones públicas de `convex/presentation/` con `docs/contratos-sprint-1.md`, `docs/contratos-sprint-3/`, `docs/integraciones/` y `docs/operaciones/`, y se compararon los argumentos de cada validador con las tablas.

**Resultado.**

- Ningún argumento falta. Los que no figuran en la fila de su tabla se explican en el mismo documento: la forma completa de las solicitudes, los campos de `publishBlock` y de creación de salas, y `additionalProfessionalIds` en `agenda.md`.
- Corregido en `7ca00f01`: la suscripción push propia (`getOwnPushStatus`, `activatePushSubscription` y `deactivatePushSubscription`) no estaba en ningún contrato; ahora está en `avisos.md`.
- Corregido en `1a96cdff`: `contratos-sprint-1.md` decía que el vencimiento de las justificaciones no usa cron; desde TI2-147 un barrido cada hora cierra las inasistencias sin entrega con el plazo vencido.
- Sin cambios: el `.ics` y Calendar por atención están en `integraciones/google-calendar.md`, con indicaciones para Mobile.
- Corregido en TI4-84 (#219): en la versión del recorrido, las consultas de `presentation/accompaniments` rechazaban con el texto «No autorizado» en vez del objeto `{ code, message }` que solicitudes adoptó en TI2-181. Al Practicante revocado, `getAccompaniment` respondía `No autorizado` y `getFollowUpRecord`, `{"code":"unauthorized","message":"No autorizado"}`. Desde TI4-84 las consultas de acompañamientos y `listSpaces` responden `{ code: "unauthorized", message }`, y la prueba del proceso completo ya no acepta la forma de texto.

## Partes faltantes

- **Recorrido en la interfaz con los cuatro roles.** Hay una sola cuenta institucional; el Estudiante recorre la interfaz y los demás roles operan por la API pública con `--identity`. Ver las pantallas del Profesional, el Practicante y el Administrador requiere cuentas que puedan iniciar sesión.
- **Producción con los cuatro roles.** En producción solo se recorrió el Estudiante. Faltan el primer Administrador (el primer ingreso crea un perfil y `ensureBootstrapAdmin` lo rechaza), cuentas del Profesional y del Practicante que puedan iniciar sesión, y las variables `GMAIL_*` y `VAPID_*` para el correo y push reales.
- **Reservas concurrentes en un deployment.** Las pruebas ejecutan las reservas en serie. Que dos transacciones solapadas dejen una sola atención solo se observa en un deployment de prueba con datos ficticios, y no se hizo.
- **Recorrido sobre la versión final.** El recorrido en desarrollo fue sobre `572fa661`; sobre la versión final corren las pruebas automáticas y en producción solo se repitió el Estudiante.
- **Validaciones de CERETI.** Sin fecha ni responsable.
- **Dependencias.** TI2-178 (WCAG) y TI2-174 (conservación) bloquean esta tarea y no están integradas; «todo funciona junto en la misma versión» se vuelve a comprobar cuando lo estén.
