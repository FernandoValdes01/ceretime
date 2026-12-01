# CERETIME Mobile

Base de navegación de [TI4-6](https://linear.app/ceretime/issue/TI4-6/estructura-mobile-navegacion-principal), construida sobre el proyecto Expo existente.

## Ejecutar

Desde la raíz del monorepo, con Bun 1.3.14 y Node 22.13 o superior:

```sh
bun install --frozen-lockfile
bun run mobile:start
```

Usa un dispositivo o emulador con un cliente de desarrollo compatible con Expo SDK 57. Para generar, abrir y validar el cliente local Android, con Android SDK instalado:

```sh
bun run mobile:android
```

Para validar la interfaz nativa, ejecuta `bun run mobile:android` y revisa la aplicación en el emulador Android `Medium_Phone`.

La navegación funciona sin backend ni inicio de sesión institucional. El envío simulado confirma por defecto y acepta una variable de entorno opcional para demostrar la recuperación ante errores. La pantalla de acceso permite elegir un rol simulado directamente. La sesión vive únicamente en memoria y se pierde al reiniciar o recargar el proceso de la aplicación. El icono de salida del encabezado cierra la sesión y vuelve al selector.

## Mapa de rutas

| URL                           | Acceso        | Resultado                                                                            |
| ----------------------------- | ------------- | ------------------------------------------------------------------------------------ |
| `/`                           | Público       | Redirige a `/login` o al inicio del rol activo.                                      |
| `/login`                      | Sin sesión    | Ingreso institucional (Google) o, sin Site URL, selector de roles ficticios.         |
| `/estudiante`                 | Estudiante    | Inicio con acceso a Nueva solicitud y Mis solicitudes.                               |
| `/estudiante/nueva-solicitud` | Estudiante    | Formulario, envío simulado y confirmación de TI4-8 y TI4-30.                         |
| `/estudiante/solicitudes`     | Estudiante    | Listado ficticio de solicitudes propias y estados de carga.                          |
| `/estudiante/solicitudes/:id` | Estudiante    | Detalle de una solicitud propia.                                                     |
| `/profesional`                | Profesional   | Agenda profesional con timeline, detalle de actividades y navegación inferior.       |
| `/practicante`                | Practicante   | Redirige según las asignaciones de la sesión.                                        |
| `/practicante/asignaciones`   | Practicante   | Listado de acompañamientos asignados, sólo lectura.                                  |
| `/practicante/sin-asignacion` | Practicante   | Acceso denegado cuando no existe una asignación válida. <!-- cspell:disable-line --> |
| `/administrador`              | Administrador | Inicio provisional de habilitación de cuentas.                                       |
| Cualquier ruta inexistente    | Público       | Página no encontrada con regreso al inicio.                                          |

Para comprobar los estados del listado del Practicante, selecciona un escenario ficticio antes de iniciar Expo. Usa `EXPO_PUBLIC_PRACTITIONER_ACCOMPANIMENT_MODE=empty` para la lista vacía, `error` para el error controlado y `EXPO_PUBLIC_PRACTITIONER_ACCOMPANIMENT_DELAY_MS=1200` para observar la carga. Las variables sólo cambian datos de prueba y no contienen secretos.

## Ingreso institucional

Con `EXPO_PUBLIC_CONVEX_URL` y `EXPO_PUBLIC_CONVEX_SITE_URL` en `.env.local`, `/login` ofrece las cuentas `@alu.uct.cl` y `@uct.cl` de Google Workspace en lugar de los roles ficticios. El navegador del sistema autentica y vuelve a la app por el esquema `ceretime`; el rol sale de `getSessionWithRole` y la cookie de sesión queda en el almacén seguro del dispositivo (`expo-secure-store`). Al abrir la app se vuelve a consultar al servidor: una sesión que ya no reconoce se descarta. Cerrar sesión borra la cookie y el token del dispositivo aunque el servidor no responda. Sin `EXPO_PUBLIC_CONVEX_SITE_URL` queda la demostración local. Las solicitudes, los acompañamientos, los horarios, las agendas y las cuentas administrativas consultan Convex. El Profesional puede coordinar una atención desde el acompañamiento y registrar asistencia y seguimiento desde su agenda. El Estudiante puede reservar, reagendar y cancelar desde Horarios. Estudiante y Practicante consultan el seguimiento compartido. En Android, Horarios permite guardar el archivo de calendario que devuelve el servidor. Para añadir la atención a Google Calendar, vincula primero la cuenta desde CERETI Web.

El backend debe publicar el plugin `expo()` de Better Auth y aceptar `ceretime://` como origen de confianza; sin eso el navegador no puede devolver la sesión a la app. Los módulos nativos nuevos (`expo-secure-store`, `expo-web-browser`) exigen reconstruir la app con `bun run mobile:android`.

```text
app/
├── _layout.tsx                 Proveedor de sesión y protección por sesión
├── index.tsx                   Redirección inicial
├── +not-found.tsx              Recuperación de direcciones inexistentes
├── (public)/
│   ├── _layout.tsx
│   └── login.tsx               Ingreso institucional o selector de rol
└── (protected)/
    ├── _layout.tsx             Protección por rol
    ├── estudiante/             _layout.tsx + index.tsx
    │   └── solicitudes/         index.tsx + [requestId].tsx
    ├── profesional/            _layout.tsx + tabs de inicio, agenda, estudiantes y perfil
    │   └── (agenda)/           index.tsx + [appointmentId].tsx
    ├── practicante/            rutas de asignaciones del practicante
    └── administrador/         _layout.tsx + index.tsx
```

Los grupos entre paréntesis no aparecen en la URL. `Stack.Protected` protege las rutas públicas y protegidas según exista una sesión. `RoleGuard` valida el rol dentro de cada sección y las guardas del practicante validan también sus asignaciones. Al eliminar la sesión, Expo Router retira las entradas protegidas del historial.

## Continuar el desarrollo

- Agrega las pantallas de cada rol dentro de su carpeta. El control del layout superior cubre las rutas nuevas de esa carpeta.
- Mantén componentes reutilizables y estado de navegación en `src/presentation/`, fuera de `app/`, para que Expo Router no los convierta en rutas.
- TI4-7 ya integra el selector y el proveedor de sesión simulados. El punto de composición inyecta el adapter y los perfiles de demostración; la autenticación institucional reemplazará el adapter en ese punto.
- Los identificadores de `roles.ts` son locales a la navegación. No definen contratos compartidos con el backend.
- Esta protección controla la navegación del cliente. La autorización real debe verificarse en el backend cuando se integre la API.

## Matriz de accesibilidad

La [matriz inicial WCAG 2.2 A/AA](./docs/accessibility/wcag-matrix.md) reúne las rutas actuales, los métodos Android, las versiones de evidencia y los pendientes por criterio. TI4-47 y TI4-48 conservan sus auditorías por issue; TI4-64 consolidará los resultados en esa misma matriz. Las capturas históricas y las pruebas parciales no acreditan conformidad global.

## Validación

```sh
bun run --cwd apps/mobile typecheck
bun run --cwd apps/mobile test
bun --cwd apps/mobile expo install --check
bun run --cwd apps/mobile export
```

Las pruebas cargan las rutas reales de `app/` con Expo Router. Cubren arranque, entrada y salida de los cuatro roles, eliminación del historial protegido, enlaces directos sin sesión, intentos de acceso entre roles y recuperación de rutas inexistentes.

La evidencia nativa se capturó con `expo run:android` desde Android Studio, en el emulador `Medium_Phone` (`emulator-5554`) con Metro activo. Incluye [error de login](../../docs/evidence/ti4-7-android-studio-login-error.png), [Practicante asignado](../../docs/evidence/ti4-7-android-studio-practicante-asignado.png) y [Practicante sin asignación](../../docs/evidence/ti4-7-android-studio-practicante-sin-asignacion.png).

### Ejecutar desde Android Studio

1. Abre la carpeta `apps/mobile/android` con **Open**; no abras `apps/mobile` ni la raíz del monorepo como proyecto Gradle.
2. En **File > Settings > Build, Execution, Deployment > Build Tools > Gradle**, selecciona un **Gradle JDK 17** y pulsa **Sync Project with Gradle Files**. JDK 25 puede fallar con `WARNING: A restricted method in java.lang.System has been called` durante la sincronización.
3. Inicia el emulador `Medium_Phone` desde **Device Manager** y espera a que aparezca como dispositivo conectado.
4. Desde la raíz del repositorio, inicia Metro en una terminal y déjalo abierto: `bun run --cwd apps/mobile start -- --dev-client --port 8081`.
5. En Android Studio selecciona la configuración `app`, el dispositivo `Medium_Phone` y pulsa **Run**. La aplicación instalada se llama `ceretime`.
6. Si aparece una pantalla roja o el aviso de que no encuentra el servidor de desarrollo, confirma que Metro sigue ejecutándose en el puerto 8081 y usa **Reload**. Para ejecutar todo desde terminal, `bun run mobile:android` compila, instala y abre el APK automáticamente.

Jest transforma las dependencias dentro de `.bun` y resuelve Expo desde el workspace para evitar instancias diferentes por variantes de peer dependencies. Se usa React Native Testing Library 13 porque el helper `renderRouter` de Expo Router 57 requiere su render síncrono. Un mock desactiva el WebSocket de herramientas de desarrollo de Expo; las rutas y la sesión se ejecutan sin mocks. Las pruebas aisladas de tipografía simulan `expo-font` para comprobar carga y fallo sin perder los valores del formulario.

`export` genera bundles de Android, iOS y web en `dist/`. No genera un APK ni reemplaza la ejecución en dispositivo. La construcción Preview con EAS se mantiene en `eas.json`.

### Recorrido en dispositivo o emulador

1. Abrir la aplicación y comprobar que aparece el selector de roles.
2. Entrar con cada rol, verificar su inicio y volver mediante «Cambiar de rol».
3. Entrar como practicante asignado y como practicante sin asignación, y comprobar las rutas `/practicante/asignaciones` y `/practicante/sin-asignacion`. <!-- cspell:disable-line -->
4. Usar Atrás después de salir y comprobar que no reaparece el contenido protegido.
5. Abrir un enlace `ceretime://estudiante` sin sesión y comprobar el regreso al acceso. Repetir con los demás roles.
6. Comprobar etiquetas con lector de pantalla, controles táctiles y texto ampliado sin recortes.
7. Adjuntar al PR capturas o video del recorrido, dispositivo, versión del sistema y commit probado.

La evidencia nativa y la revisión de otro integrante deben completarse antes de integrar y cerrar TI4-6.

## Formulario del estudiante: TI4-8

Desde el inicio del Estudiante, abrir **Nueva solicitud**. La pantalla permite describir la necesidad y el resultado esperado, seleccionar varios apoyos de acceso y agregar otro en texto libre, elegir modalidad y días de disponibilidad, indicar una franja horaria opcional y describir el medio accesible preferido para recibir información. **Enviar solicitud** comprueba los campos localmente y, cuando son válidos, inicia el flujo simulado de TI4-30. El borrador se pierde al salir.

Las fuentes son RF-04 y la sección Solicitudes de la especificación del prototipo. Los nombres de los campos se alinean con las proyecciones provisionales de TI4-5, consultadas en el PR #5. `request-form-state.ts` contiene exclusivamente valores editables de presentación, con horarios como texto y selecciones locales. El flujo de TI4-30 los mapea a un comando provisional antes de entregarlos al adaptador inyectado.

Decisiones provisionales de presentación: necesidad, resultado, modalidad, al
menos un día y medio de información requieren respuesta; los apoyos y la franja
horaria son opcionales. Si se completa una hora, se exigen ambas en formato
HH:MM y en orden creciente. No son reglas canónicas del backend. No se piden
RUT, diagnósticos, adjuntos, nombre ni correo: la sesión temporal sólo contiene
un rol y la identidad institucional se integrará posteriormente.

## Envío simulado: TI4-30

El formulario usa un puerto de aplicación independiente del lector de TI4-29. La app inyecta un adaptador de demostración que espera brevemente y devuelve un comprobante ficticio. El envío, el lector estudiantil y la revisión profesional comparten un escenario en memoria. Una solicitud nueva puede ponerse en revisión y aceptarse desde Profesional; el Estudiante consulta el mismo acompañamiento resultante. **Reiniciar demostración**, en el acceso, restablece el escenario completo y conserva las preferencias de accesibilidad. El [guion de demostración](docs/demostracion.md) describe el recorrido y sus límites. Los datos se conservan mientras el proceso de la aplicación está abierto; el adaptador no llama a Convex ni replica reglas del backend.

Durante el envío, los campos y las acciones quedan deshabilitados y una guarda inmediata impide iniciar una segunda promesa. Si el adaptador falla, los campos vuelven a quedar editables y **Reintentar envío** valida y envía los valores visibles del formulario. Cuando el adaptador responde, el formulario se reemplaza por una confirmación con una referencia de prueba.

El modo normal no necesita configuración. Para demostrar el error controlado, inicia Expo desde la raíz con el escenario `fail-once`:

```sh
EXPO_PUBLIC_STUDENT_REQUEST_DEMO_MODE=fail-once bun run mobile:start --clear
```

El primer intento falla y el reintento confirma la solicitud. La variable es pública y solo selecciona el comportamiento del adaptador ficticio; no contiene secretos. Expo inserta las variables `EXPO_PUBLIC_` en el bundle, por lo que debes recargar completamente la aplicación después de cambiarla. También puedes copiar `apps/mobile/.env.example` a `apps/mobile/.env.local`, seleccionar `success` o `fail-once` y ejecutar `bun run mobile:start --clear`.

La presentación toma como referencia **Inicio - Portal Estudiante (Móvil)** del [proyecto de Stitch](https://stitch.withgoogle.com/projects/9057834843157775417), pantalla `8eba1da09323417bac7d8f939c65ea79`. No hay una vista específica de Nueva solicitud: el flujo de estudiante adapta la tipografía Fira Sans, los colores y las superficies al formulario de TI4-8, sin incorporar agendas, perfiles ni datos de los mockups de otros roles.
Los tokens utilizados viven en `tailwind.config.js` y sólo se aplican al flujo del
estudiante. Se usa el primario `#00695b` del HTML mobile; los controles conservan
etiquetas de al menos 16 puntos, estados de foco y áreas táctiles de 52 puntos.
Fira Sans se incluye desde el paquete local; la fuente del sistema mantiene el
formulario utilizable mientras carga o si falla. Las referencias originales no
se incluyen en el repositorio.

El inicio y el formulario de estudiante usan Tailwind CSS 3 mediante NativeWind 4.
`global.css`, Babel y Metro configuran la conversión a estilos nativos; `inlineRem: 16`
conserva la escala de espaciado entre web y nativo. Los componentes usan `className`
y `contentContainerClassName`, incluidas las variantes de foco y pulsación. Sólo la
fuente cargada dinámicamente conserva `style`. Las pantallas provisionales de los
otros roles mantienen sus estilos anteriores. Tras cambiar la configuración, reinicia
Expo con `bun run --cwd apps/mobile start --clear`.

Jest compila las clases reales con Tailwind y las registra en NativeWind antes de
ejecutar las pruebas. Así también se pueden comprobar medidas y estados nativos.

Para verificar el formulario:

1. Entrar como Estudiante, abrir Nueva solicitud y revisar los campos vacíos.
2. Corregir los errores y comprobar que se conservan los valores ya ingresados.
3. Seleccionar y desmarcar varios apoyos y días; cambiar entre modalidades.
4. Probar una franja incompleta, una hora inválida y una franja invertida.
5. Con el modo `success`, completar los campos obligatorios, pulsar **Enviar solicitud** dos veces con rapidez y comprobar que la acción muestra **Enviando solicitud…**, queda deshabilitada y termina con la confirmación `SOL-DEMO-006` en un proceso nuevo. Abrir **Mis solicitudes** y comprobar que la referencia aparece en el listado y abre su detalle. Los envíos siguientes incrementan la referencia.
6. Reiniciar Expo con `EXPO_PUBLIC_STUDENT_REQUEST_DEMO_MODE=fail-once`, repetir el formulario y comprobar que el primer intento muestra el error sin borrar los campos. Pulsar **Reintentar envío** y comprobar la confirmación.
7. Volver al inicio, cambiar de rol y verificar que otros roles no abren la ruta.
8. En dispositivo, comprobar teclado, desplazamiento, etiquetas accesibles y texto ampliado. Adjuntar evidencia al PR identificando el commit probado.

Las pruebas `student-request.test.tsx` y `student-request-demo-mode.test.tsx` ejercitan las rutas reales, el contrato con tipos, el adaptador configurable y la prevención de doble envío. También deben seguir pasando las pruebas de navegación de TI4-6.

## Listado y detalle de solicitudes: TI4-19

Desde el inicio del Estudiante, abre **Mis solicitudes**. El listado muestra sus solicitudes y cada tarjeta abre el detalle correspondiente. El detalle presenta la referencia, las fechas, la necesidad, el resultado esperado, las necesidades de acceso, la modalidad y el medio preferido para recibir información. La representación accesible del estado pertenece a TI4-31 y el acompañamiento resultante a TI4-35.

La implementación obtiene una proyección ficticia mediante `StudentAreaReader`. Para comprobar la carga, el listado vacío, el error con reintento y el éxito, reinicia Expo con una de estas configuraciones:

```sh
EXPO_PUBLIC_STUDENT_AREA_DEMO_MODE=success EXPO_PUBLIC_STUDENT_AREA_DELAY_MS=1200 bun run mobile:start --clear
EXPO_PUBLIC_STUDENT_AREA_DEMO_MODE=empty bun run mobile:start --clear
EXPO_PUBLIC_STUDENT_AREA_DEMO_MODE=error bun run mobile:start --clear
```

Las variables sólo controlan datos ficticios y no contienen secretos. Después de cambiar una variable `EXPO_PUBLIC_`, recarga completamente la aplicación. Un identificador que no pertenezca a la proyección del estudiante muestra una recuperación controlada y no consulta datos de otro estudiante.

La evidencia nativa del recorrido se registra en [docs/evidence/ti4-19](./docs/evidence/ti4-19/README.md).

## Estado accesible de la solicitud: TI4-31

El detalle representa cada estado con una etiqueta en español y un símbolo propio. El símbolo no reemplaza al texto ni depende del color para distinguir el estado. TalkBack recibe el campo y el valor en un único anuncio, por ejemplo, `Estado de la solicitud: Aceptada`; el rótulo y el símbolo visibles no agregan focos separados.

La evidencia nativa se registra en [docs/evidence/ti4-31](./docs/evidence/ti4-31/README.md).

## Referencias

- [Instalación de Expo Router](https://docs.expo.dev/router/installation/).
- [Rutas protegidas](https://docs.expo.dev/router/advanced/protected/).
- [Referencia Expo SDK 57](https://docs.expo.dev/versions/v57.0.0/).
- [Variables de entorno en Expo](https://docs.expo.dev/guides/environment-variables/).
- [Protocolo de Git, GitHub y Linear](../../docs/tutoriales/git.pdf).
- [Guía técnica del proyecto](../../docs/tutoriales/tech.pdf).
