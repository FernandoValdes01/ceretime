# Evidencia de seguridad del Sprint 3 (TI2-180)

Registro de [TI2-180](https://linear.app/ceretime/issue/TI2-180): comprobar cifrado, sesiones, secretos y dependencias; restaurar un respaldo cifrado en un entorno aislado; y ejercitar un incidente con datos ficticios. Lo pendiente, fallido o bloqueado figura como parte faltante; no se declaran garantías de rendimiento ni de recuperación que no se hayan medido.

Estado: pasos 1 a 8 ejecutados y aviso al contacto designado confirmado; falta la comprobación de otra persona de TI2.

## Decisiones previas

- **Volumen de prueba:** el dataset ficticio del deployment de desarrollo propio (`operations/fictitiousData:load`, ver `docs/dataset-ficticio.md`), tal como queda tras la carga. No se usa producción ni datos reales.
- **Contacto designado del ensayo:** la persona responsable del deployment de producción en TI2, que aceptó el rol el 30/11/2026. Su correo no se escribe en el repositorio.

## Plan

<!-- cspell:ignore HSTS Sectigo GOCSPX AKIA prcw seroval -->

1. **Cifrado en tránsito:** comprobar HTTPS y HSTS de la Web y del backend de producción, y que la Web no llame a orígenes sin TLS.
2. **Cifrado en almacenamiento y respaldos:** registrar qué cifra Convex y Kubero y qué no; el zip de `bunx convex export` no viene cifrado, así que se cifra antes de guardarlo.
3. **Sesiones:** duración, expiración, cierre de sesión y cookies de Better Auth (`Secure`, `HttpOnly`, `SameSite`).
4. **Secretos:** que no haya secretos versionados, que `.env*` esté ignorado y que la CI no los imprima.
5. **Dependencias:** `bun audit` (o equivalente) sobre el `bun.lock` actual, con los hallazgos clasificados.
6. **Restauración en un entorno aislado:** exportar el deployment de desarrollo, cifrar el zip, descifrarlo e importarlo en un backend Convex local y desechable; medir tiempos y verificar conteos por tabla, relaciones y que las guardias de permisos siguen negando.
7. **Ensayo de incidente:** detectar, contener, recuperar, registrar y avisar al contacto designado, sobre datos ficticios y sin avisos a la Agencia ni a titulares.
8. **Procedimiento:** `docs/procedimiento-incidentes.md`, con evaluación de riesgo y comunicaciones a responsable, Agencia y titulares cuando correspondan.

## Resultados

Fecha: 30/11/2026. Código: `main` en `d96b61b4`. Producción: Web en `https://ceretime.inf.uct.cl` y Convex en `https://ceretime-convex.inf.uct.cl` (API) y `https://ceretime-convex-site.inf.uct.cl` (acciones HTTP y Better Auth).

### 1. Cifrado en tránsito

Comprobado con `curl -sI` y `openssl s_client` desde fuera del clúster.

| Comprobación | Web | API de Convex | Sitio de Convex |
| --- | --- | --- | --- |
| HTTP redirige a HTTPS | Sí, `301` | Sí, `301` | Sí, `301` |
| HSTS | `max-age=31536000; includeSubDomains` | Igual | Igual |
| Versión de TLS aceptada | 1.2 (`ECDHE-RSA-AES128-GCM-SHA256`); 1.3 no se negocia | 1.2; 1.3 no se negocia | Mismo ingreso |
| Certificado | `*.inf.uct.cl` de Sectigo, vigente hasta el 19/02/2027 | Mismo | Mismo |

La Web envía además `Content-Security-Policy` con `connect-src` limitado a orígenes `https:` y `wss:` (ningún `http:` ni `ws:`), `frame-ancestors 'none'`, `X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff` y `Referrer-Policy: strict-origin-when-cross-origin`.

Observaciones: TLS 1.3 no está habilitado en el ingreso de la universidad; TLS 1.2 con ECDHE y AES-GCM sigue siendo aceptable. No se probó si el ingreso acepta TLS 1.0 o 1.1, porque el OpenSSL local no permite negociarlos. Ambos puntos dependen de quien administra el clúster, no de TI2.

### 2. Cifrado en almacenamiento y respaldos

| Dato | Dónde vive | Cifrado | Cómo se comprobó |
| --- | --- | --- | --- |
| Base de datos de Convex | SQLite en el volumen `convex-data` (`csi-cephfs-sc`) montado en `/convex/data` | Desconocido: depende de cómo la universidad configuró Ceph; TI2 no tiene acceso al clúster | `docs/operaciones/convex-kubero.md` |
| Tokens OAuth (incluido el refresh token de Calendar) | Componente de Better Auth | Sí, `account.encryptOAuthTokens: true` | `convex/auth.ts` |
| Respaldo de `bunx convex export` | Zip local de quien lo descarga | No viene cifrado | Se cifra antes de guardarlo (paso 6) |

### 3. Sesiones

- **Duración:** `convex/auth.ts` no fija `session`, así que rigen los valores de Better Auth 1.6.31: la sesión vence a los 7 días y se renueva una vez al día mientras se use. El JWT que consume Convex dura 15 minutos (`@convex-dev/better-auth`).
- **Cookies:** el backend emite `__Secure-better-auth.convex_jwt` con `HttpOnly`, `Secure` y `SameSite=Lax`.
- **Token en el navegador:** con el plugin `crossDomain`, la Web guarda la sesión en `localStorage` (en `sessionStorage` con el acceso de prueba). Ese almacenamiento es legible desde JavaScript; lo mitiga la CSP con `script-src 'self'`, que impide ejecutar scripts inyectados o de otros orígenes.
- **CORS:** una petición a `/api/auth/get-session` con `Origin: https://evil.example` no recibe `Access-Control-Allow-Origin`; los orígenes aceptados salen de `resolveTrustedOrigins` (`SITE_URL`, el sitio de Convex y `ceretime://`).
- **Cuentas:** solo `@alu.uct.cl` y `@uct.cl` crean usuario o sesión; el rechazo ocurre en el backend (`databaseHooks`).

### 4. Secretos

- `.gitignore` excluye `.env` y `.env.*`, salvo `.env.example`. Los archivos versionados de ese tipo son solo `.env.example`, `apps/web/.env.example` y `apps/mobile/.env.example`.
- Ni el árbol actual ni el historial de todas las ramas contienen claves con formato de Google OAuth (`GOCSPX-`), GitHub (`ghp_`), AWS (`AKIA`), Google API (`AIza`), Slack, Resend u OpenAI, claves de administrador de Convex (`ceretime-prod|` seguido de hexadecimal, y las de despliegue `prod:`, `dev:` y `preview:`), ni bloques `PRIVATE KEY` (`git grep` y `git log --all -G`).
- La CI toma los secretos de GitHub Actions (`CONVEX_SELF_HOSTED_ADMIN_KEY`, `KUBERO_TOKEN`, `VERCEL_TOKEN`, `DISCORD_BOT_TOKEN`) sin imprimirlos. El único flujo con `pull_request_target` (avisos a Discord) solo hace checkout de `.github/discord` desde `main`, con `contents: read`, y no ejecuta código de la PR.

Los tres `.env.example` solo traen nombres de variables y los modos de demostración de Mobile, sin secretos. Lo comprobó quien revisó la PR, porque la configuración local del agente impide leerlos.

### 5. Dependencias

`bun audit` (Bun 1.4.0) sobre el `bun.lock` actual informa 65 avisos en 18 paquetes: 2 críticos, 27 altos, 26 moderados y 10 bajos. Clasificados según lo que llega a producción:

| Paquete | Gravedad | Llega a producción | Evaluación |
| --- | --- | --- | --- |
| `better-auth` 1.6.31 | Crítico y alto | Sí, backend | Los tres avisos exigen plugins que CereTime no habilita: Magic Link (GHSA-965c-763c-88jm), OAuth Proxy (GHSA-r4xp-prcw-77qf) y `deviceAuthorization` (GHSA-q84f-53jg-9ppm). Ninguno aparece en `convex/`, `apps/web/src` ni `apps/mobile`. No explotable hoy; actualizar a 1.7.7 en una PR aparte |
| `zod` 4.6.3 | Alto | Sí, dentro de Better Auth | Agotamiento de memoria con colecciones enormes; se corrige dentro del rango con `bun audit fix` |
| `seroval` 1.6.7 | Alto | Sí, en la Web (TanStack Router) | Los avisos afectan la lectura de los datos que el servidor envía ya convertidos a texto, que se usa en SSR; la Web es una SPA sin SSR. No verificado a fondo; actualizar dentro del rango |
| `vite` 8.3.0 | Alto | No, solo servidor de desarrollo y build | Actualizar a 8.3.3 o superior |
| `undici`, `@vitest/mocker` | Alto y moderado | No, solo pruebas (`jsdom`, Vitest) | Actualizar dentro del rango |
| `shell-quote` | Crítico | No, `concurrently` y herramientas de React Native | Actualizar dentro del rango |
| `node-forge`, `image-size`, `uuid`, `decode-uri-component` | Alto y moderado | No, CLI de Expo | Dependen de Expo; actualizar con Expo |
| `source-map-js`, `brace-expansion`, `glob`, `minimatch`, `postcss-selector-parser`, adaptadores de Better Auth | Alto a bajo | No, herramientas de build | Actualizar dentro del rango |

Ninguno de los avisos que llegan a producción es explotable con la configuración actual según sus propias condiciones, pero conviene actualizar `better-auth`, `zod` y `seroval`. Decisión del 30/11/2026: `better-auth` se mantiene en 1.6.31 hasta después de la presentación, para no arriesgar el inicio de sesión. La actualización queda pendiente para una PR aparte, porque cambia dependencias compartidas por Web y Mobile y debe pasar la CI por separado.

### 6. Restauración de un respaldo cifrado en un entorno aislado

Ensayo del 30/11/2026 sobre el deployment de desarrollo propio de Convex Cloud, con el dataset ficticio y las cuentas institucionales del equipo que iniciaron sesión en él. Producción no se tocó.

**Entorno aislado:** copia de `convex/` y `package.json` en una carpeta temporal fuera del repositorio, con las mismas versiones que el repositorio (`convex` 1.45.0, `better-auth` 1.6.31, `@convex-dev/better-auth` 0.12.5), y un deployment local anónimo (`CONVEX_AGENT_MODE=anonymous bunx convex dev`) en `127.0.0.1:3210`, sin cuenta de Convex ni conexión con la nube. Se descartó al terminar.

| Paso | Comando | Tiempo | Resultado |
| --- | --- | --- | --- |
| Respaldo | `bunx convex export --path respaldo.zip` | No medido | Zip de 41 KB con 176 documentos en 24 tablas con datos (incluidas 4 del componente de Better Auth) |
| Cifrado | `openssl enc -aes-256-cbc -pbkdf2 -iter 600000 -salt` con una clave aleatoria de 48 bytes en un archivo | < 1 s | El archivo cifrado empieza con `Salted__` y no se puede abrir como zip; el zip en claro se borró después de cifrar |
| Entorno | `bun install` y `bunx convex dev` en la copia | 33 s de instalación y 23 s del primer arranque, con la descarga del binario | El primer `push` falló (ver errores) |
| Descifrado | `openssl enc -d` con la misma clave | < 1 s | El `sha256` coincide con el del zip original; con otra clave, `openssl` responde `bad decrypt` |
| Importación | `bunx convex import --replace-all --yes` | 2,5 s | `Added 176 documents`, incluidas las tablas del componente |

**Verificación:**

- **Datos:** se exportó el deployment restaurado y se comparó con el respaldo documento por documento, con `_id` y `_creationTime`. Las 24 tablas con datos son idénticas.
- **Relaciones:** los 264 campos que guardan identificadores de otros documentos (`studentId`, `accompanimentId`, `userId`, `requestId` y similares) apuntan a documentos que existen en la copia restaurada. No hay referencias rotas.
- **Permisos:** con `bunx convex run --identity` sobre identidades del dataset ficticio:

| Consulta | Sin identidad | Estudiante titular | Otro estudiante |
| --- | --- | --- | --- |
| `presentation/requests:getRequest` | `unauthorized` | Devuelve el detalle | `unauthorized` |
| `presentation/accompaniments:getAccompaniment` | `unauthorized` | Devuelve el detalle | `unauthorized` |

**Errores y hallazgos:**

- El primer `push` al deployment local falló con `MissingEnvironmentVariables`: el backend exige `BETTER_AUTH_SECRET`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` y `SITE_URL`. En el ensayo se cargaron valores ficticios. En una recuperación real hay que reponer los valores verdaderos, que no viajan en el respaldo.
- El respaldo incluye las sesiones (20) y las cuentas (6) del componente de Better Auth. Los tokens OAuth van cifrados con `BETTER_AUTH_SECRET`: si se restaura con otro secreto, las sesiones y los tokens de Calendar dejan de servir y cada persona debe volver a iniciar sesión y vincular Calendar. Por eso `BETTER_AUTH_SECRET` debe respaldarse aparte, en un gestor de secretos, y nunca junto al zip.
- Como trae sesiones vigentes, el zip es tan sensible como la base y debe guardarse siempre cifrado, con la clave en un lugar distinto.
- La copia del repositorio no se pudo instalar tal cual: hubo que quitar `workspaces` y los parches de Mobile del `package.json` de la copia. No afecta a producción, que se construye con `docker/convex`.
- No se midió una restauración con el volumen de producción ni sobre Kubero; los tiempos solo valen para este volumen.

### 7. Ensayo de incidente

Ensayo del 30/11/2026 sobre la misma copia restaurada y aislada, siguiendo [el procedimiento](../procedimiento-incidentes.md). Todas las cuentas son del dataset ficticio.

**Escenario:** un Profesional ficticio avisa que el equipo de una Practicante ficticia se extravió con la sesión abierta. La Practicante tiene una asignación activa sobre un acompañamiento.

| Hora (UTC) | Paso | Acción | Resultado |
| --- | --- | --- | --- |
| 16:48:45 | Detectar | Con la identidad de la Practicante se lee el acompañamiento asignado | Devuelve el detalle: la exposición es real mientras la asignación siga activa |
| 16:48:45 | Recuperar (preparación) | `bunx convex export` del estado previo | Estado guardado antes de contener |
| 16:48:46 | Contener | El Profesional autorizado llama a `revokeAccompanimentAccess` sobre la Practicante | Responde `1`: una asignación retirada |
| 16:48:47 | Comprobar | La Practicante vuelve a leer el acompañamiento | `unauthorized` |
| 16:48:47 | Comprobar | El Profesional lee el mismo acompañamiento | Devuelve el detalle: la contención no le quita acceso a quien sí debe tenerlo |
| 16:48:48 | Contener | Se repite el retiro | No escribe nada: la operación es idempotente |
| 16:48:49 | Recuperar | Se compara el estado previo con el posterior, documento por documento | El único cambio es la asignación: `status` de `active` a `revoked`, con `revokedBy` y `revokedAt`. Ningún otro dato se alteró, así que no hizo falta restaurar |
| 16:49:19 | Contener (alternativa) | El Administrador ficticio intenta `revokeAccount` sobre la Practicante | `unauthorized`: la cuenta de un Practicante no se revoca por esa vía |

La contención tomó un segundo desde la detección. El tiempo de un incidente real depende de cuánto tarde el aviso en llegar al Profesional o al contacto designado, y eso no se midió.

**Registrar:** el sistema guardó quién retiró el acceso y cuándo en la propia asignación. El registro del incidente es esta tabla; no contiene datos personales, solo pasos y resultados.

**Avisar al contacto designado:** el 30/11/2026 el responsable de TI2-180 envió a la persona responsable del deployment de producción un mensaje marcado como ensayo, con el escenario, lo hecho y el enlace al procedimiento. La persona confirmó la recepción y aceptó el rol de contacto designado. No se enviaron avisos a la Agencia ni a titulares: la issue lo excluye y el procedimiento deja esa decisión a la UCT.

**Hallazgos del ensayo:**

- La copia restaurada es anterior a TI2-176, que se integró a `main` después del ensayo. Desde TI2-176 la bitácora registra los accesos que abre la Web y las lecturas de notas internas, pero una llamada directa a `getAccompaniment` por la API sigue sin dejar registro: no se puede saber todo lo que consultó una sesión comprometida que se use fuera de la Web.
- No hay una vía para cerrar las sesiones de una cuenta concreta. Retirar la asignación corta el acceso al dato, pero la sesión sigue abierta.
- La cuenta de un Practicante no se puede revocar con `revokeAccount`; la contención depende de que el Profesional retire cada asignación.

### 8. Procedimiento

[`docs/procedimiento-incidentes.md`](../procedimiento-incidentes.md) define roles, los pasos de detectar, contener, recuperar, registrar, evaluar el riesgo y avisar, las vías de contención que ya existen y las comunicaciones al responsable del tratamiento, a la Agencia y a los titulares, con lo que queda pendiente de la UCT.

## Aprobaciones pendientes

Fuera del alcance de TI2-180 y a cargo de la UCT: responsables, canales, evaluación de riesgo, comunicaciones y tiempos de respuesta ante incidentes (`docs/producto/ley-21719.md`).
