# APK de integración Android del sprint 3

<!-- cspell:words apksigner rogueone -->

La revisión de TI4-74 es `717563689b1a2d93be9c3a1955026c5830314ec9`. Está disponible localmente en `refs/ceretime/builds/ti4-74-preview`. El perfil `preview` de EAS usa distribución interna y genera un APK para el paquete `cl.rmv.ceretime`. Este APK es de integración.

## Descarga adicional

El [APK firmado de integración con producción](https://drive.google.com/file/d/1diZXSnXGrcqHROanLgD-XN-eCR2siz-j/view?usp=drivesdk) se distribuye dentro de un ZIP con acceso para cuentas `@alu.uct.cl`. Corresponde a la revisión `ecacd1f891985ca84729f370ca7ffb5b55383e83` de la rama separada e incluye cupos, reservas y agenda. Su SHA-256 es `0749a04b8fa2ba04803195033bf5610b2b034a2dc9c58a2a09ecc801044ff511`. La instalación descrita en este informe corresponde a `71756368`. El recorrido autenticado sigue pendiente.

## Configuración pública

| Variable                      | Valor del entorno `preview`             |
| ----------------------------- | --------------------------------------- |
| `EXPO_PUBLIC_CONVEX_URL`      | `https://friendly-ant-473.convex.cloud` |
| `EXPO_PUBLIC_CONVEX_SITE_URL` | `https://friendly-ant-473.convex.site`  |

La primera URL conecta con la API y la segunda activa el ingreso institucional. EAS usa la firma Android existente del proyecto. La agenda del Profesional y los horarios del Estudiante conservan los datos de demostración en esta revisión. Su integración pertenece a otro cambio de Mobile.

## Instalar y comprobar

1. Descarga `ceretime-ti4-74-preview.apk` y ábrelo en Android. Si el sistema solicita permiso para instalar aplicaciones desde esa fuente, habilita el permiso para el instalador que estés usando. También puedes conectar el dispositivo y ejecutar `adb install ceretime-ti4-74-preview.apk`.
2. Abre CERETI y elige el ingreso institucional con una cuenta de prueba habilitada. Registra el dispositivo, la versión de Android, el rol y el resultado del retorno desde Google sin incluir datos de la cuenta.
3. Con el rol Practicante, abre un acompañamiento asignado y comprueba que se ven el objetivo y el estado. Verifica que un acompañamiento ajeno no abra y que una cuenta sin asignaciones vea el estado vacío.
4. Con el detalle abierto, revoca la asignación desde una cuenta Profesional autorizada en el entorno de prueba. Al volver a primer plano o tras la siguiente comprobación periódica, el detalle debe desaparecer y quedar denegado. Vuelve al listado y comprueba que el acompañamiento ya no aparece.

Para volver a compilar esa revisión, ejecuta `eas build --platform android --profile preview --local --output ceretime-ti4-74-preview.apk` desde `apps/mobile`, con las dos variables públicas anteriores en el entorno local.

## Verificación de código

- `bun run lint`, `bun run format:check` y `bun run --cwd apps/mobile typecheck` aprobados.
- Convex. 1.865 pruebas aprobadas. Incluyen asignación vigente, proyección minimizada, acceso a un acompañamiento ajeno y revocación.
- Mobile. Las 477 pruebas de `bun run --cwd apps/mobile test` pasaron fuera del entorno restringido. Los ocho fallos de estilos que aparecieron en el entorno restringido también se reprodujeron en la base. Las pruebas específicas comprobaron la lectura de varias páginas y la proyección, lista vacía, denegación, revocación con el mismo detalle abierto y vuelta a primer plano.
- `diagramas_rogueone`. Se contrastaron **Componentes** (Mobile consume la API Convex compartida), **Caso de uso** (RF-39, consulta minimizada y sin escritura) y **MER detalle** (acceso por practicante y acompañamiento, con vigencia y revocación). La integración usa la identidad y las comprobaciones de vigencia del servidor.

El MER detalle separa `ACCESOS_PRACTICANTE` de `ASIGNACIONES_PROFESIONALES` y requiere registrar quién concede el acceso y cuándo. El esquema vigente usa la tabla compartida `accompanimentAssignments`, discrimina por rol y admite campos de concesión opcionales para filas antiguas. TI2 debe resolver la separación y la trazabilidad obligatoria del esquema frente al MER. Mobile consume las consultas públicas de vigencia.

## Verificación en Android

- **APK.** EAS compiló localmente el perfil `preview`. La firma pasó `apksigner verify`. Android registra el paquete `cl.rmv.ceretime`, versión `1.0.0` y código de versión `1`.
- **SHA-256.** `ec9ec9b02da5c55f32dc9fb9a75d7e601e6f33028342b97d4a68e325c7a127a0`.
- **Instalación limpia.** El 29 de noviembre de 2026, `adb install` pasó en el emulador temporal Medium Phone con Android 17 y API 37. El APK arrancó y mostró las opciones `@alu.uct.cl` y `@uct.cl`.
- **Ingreso bloqueado.** Al elegir `@alu.uct.cl` el APK mostró «No pudimos iniciar sesión con tu cuenta institucional. Inténtalo de nuevo». El entorno configurado en EAS respondió `404` a `POST /api/auth/sign-in/oauth2` para `google-alu` y `google-uct`. La API de Convex también informó que `presentation/session:getSessionWithRole` no está publicada en ese entorno.
- **Pendiente.** Usar un backend de integración con los contratos actuales y Google institucional habilitado. Repetir el ingreso, los recorridos autenticados y la revocación con cuentas de prueba en un teléfono Android.

Expo Doctor registró copias duplicadas de módulos y diferencias en versiones de parche del SDK. EAS completó la compilación y el APK arrancó en el emulador.
