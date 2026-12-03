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

La app abre el ingreso institucional y se conecta a Convex UCT de forma predeterminada.

## Mapa de rutas

| URL                           | Acceso        | Resultado                                                                            |
| ----------------------------- | ------------- | ------------------------------------------------------------------------------------ |
| `/`                           | Público       | Redirige a `/login` o al inicio del rol activo.                                      |
| `/login`                      | Sin sesión    | Ingreso institucional con Google Workspace.                                          |
| `/estudiante`                 | Estudiante    | Inicio con acceso a Nueva solicitud y Mis solicitudes.                               |
| `/estudiante/nueva-solicitud` | Estudiante    | Formulario, envío y confirmación de la solicitud.                                    |
| `/estudiante/solicitudes`     | Estudiante    | Listado de solicitudes propias y estados de carga.                                   |
| `/estudiante/solicitudes/:id` | Estudiante    | Detalle de una solicitud propia.                                                     |
| `/profesional`                | Profesional   | Agenda profesional con timeline, detalle de actividades y navegación inferior.       |
| `/practicante`                | Practicante   | Redirige según las asignaciones de la sesión.                                        |
| `/practicante/asignaciones`   | Practicante   | Listado de acompañamientos asignados, sólo lectura.                                  |
| `/practicante/sin-asignacion` | Practicante   | Acceso denegado cuando no existe una asignación válida. <!-- cspell:disable-line --> |
| `/administrador`              | Administrador | Inicio provisional de habilitación de cuentas.                                       |
| Cualquier ruta inexistente    | Público       | Página no encontrada con regreso al inicio.                                          |

## Ingreso institucional

`/login` acepta cuentas `@alu.uct.cl` y `@uct.cl` de Google Workspace. Configura las dos URLs públicas del mismo entorno de Convex en `apps/mobile/.env.local` siguiendo `.env.example`. Para un APK institucional, define explícitamente las URLs de producción en el entorno de compilación. El navegador del sistema autentica y vuelve a la app por el esquema `ceretime`; el rol sale de `getSessionWithRole` y la cookie de sesión queda en el almacén seguro del dispositivo (`expo-secure-store`). Al abrir la app se vuelve a consultar al servidor: una sesión que ya no reconoce se descarta. Cerrar sesión borra la cookie y el token del dispositivo aunque el servidor no responda. Las solicitudes, los acompañamientos, los horarios, las agendas y las cuentas administrativas consultan Convex. El Profesional puede coordinar una atención desde el acompañamiento y registrar asistencia y seguimiento desde su agenda. El Estudiante puede reservar, reagendar y cancelar desde Horarios. Estudiante y Practicante consultan el seguimiento compartido. En Android, Horarios permite guardar el archivo de calendario que devuelve el servidor. Para añadir la atención a Google Calendar, vincula primero la cuenta desde CERETI Web.

El backend debe publicar el plugin `expo()` de Better Auth y aceptar `ceretime://` como origen de confianza; sin eso el navegador no puede devolver la sesión a la app. Los módulos nativos nuevos (`expo-secure-store`, `expo-web-browser`) exigen reconstruir la app con `bun run mobile:android`.

```text
app/
├── _layout.tsx                 Proveedor de sesión y protección por sesión
├── index.tsx                   Redirección inicial
├── +not-found.tsx              Recuperación de direcciones inexistentes
├── (public)/
│   ├── _layout.tsx
│   └── login.tsx               Ingreso institucional
└── (protected)/
    ├── _layout.tsx             Stack de las rutas con sesión
    ├── preferencias.tsx        Preferencias de accesibilidad, común a todos los roles
    ├── avisos.tsx              Bandeja de Estudiante, Profesional y Practicante
    ├── estudiante/             _layout.tsx (RoleGuard) + inicio y nueva solicitud
    │   ├── solicitudes/        _layout.tsx (StudentAreaProvider) + listado y detalle
    │   └── horarios/           _layout.tsx (StudentAreaProvider) + index.tsx
    ├── profesional/            _layout.tsx (RoleGuard y providers) + inicio y estudiantes
    │   ├── (agenda)/           index.tsx + [appointmentId].tsx
    │   └── acompanamientos/    listado y detalle
    ├── practicante/            _layout.tsx (RoleGuard) + index.tsx (redirección)
    │   ├── asignaciones/       _layout.tsx (con asignaciones) + listado y detalle
    │   └── sin-asignacion/     _layout.tsx (sin asignaciones) + index.tsx
    └── administrador/          _layout.tsx (RoleGuard y provider) + inicio y usuarios
```

Los grupos entre paréntesis no aparecen en la URL. `Stack.Protected` protege las rutas públicas y protegidas según exista una sesión. El `_layout` de cada rol aplica `RoleGuard` una sola vez, junto con los providers de todo el rol; los `_layout` anidados solo agregan lo que esa área necesita, como los datos del Estudiante o la validación de asignaciones del Practicante. Las demás rutas de `app/` solo reexportan su pantalla de `src/presentation`, que lee sus propios parámetros y no conoce las guardas. Al eliminar la sesión, Expo Router retira las entradas protegidas del historial.

## Continuar el desarrollo

- Agrega las pantallas de cada rol dentro de su carpeta. El control del layout superior cubre las rutas nuevas de esa carpeta.
- Mantén componentes reutilizables y estado de navegación en `src/presentation/`, fuera de `app/`, para que Expo Router no los convierta en rutas.
- El punto de composición inyecta la sesión institucional y los adaptadores de Convex. Las pruebas de navegación inyectan sesiones y respuestas controladas.
- Los identificadores de `roles.ts` son locales a la navegación. No definen contratos compartidos con el backend.
- El acceso de prueba de [la evaluación](../../docs/operaciones/acceso-de-prueba.md) también funciona en Mobile. Después del ingreso con Google, a quien figura en `DEMO_ALLOWED_EMAILS` se le muestra «Acceso de prueba»: cada botón reemplaza su sesión por la cuenta ficticia de un rol y «Seguir con mi cuenta» abre su portal. Para volver a elegir, cierra sesión y entra otra vez con tu cuenta.
- Esta protección controla la navegación del cliente. Convex autoriza cada operación.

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

1. Abrir la aplicación y comprobar que ofrece el ingreso institucional.
2. Entrar con la cuenta institucional autorizada, elegir cada rol en «Acceso de prueba», verificar su inicio y volver mediante «Cerrar sesión».
3. Entrar como practicante asignado y como practicante sin asignación, y comprobar las rutas `/practicante/asignaciones` y `/practicante/sin-asignacion`. <!-- cspell:disable-line -->
4. Usar Atrás después de salir y comprobar que no reaparece el contenido protegido.
5. Abrir un enlace `ceretime://estudiante` sin sesión y comprobar el regreso al acceso. Repetir con los demás roles.
6. Comprobar etiquetas con lector de pantalla, controles táctiles y texto ampliado sin recortes.
7. Adjuntar al PR capturas o video del recorrido, dispositivo, versión del sistema y commit probado.

La evidencia nativa y la revisión de otro integrante deben completarse antes de integrar y cerrar TI4-6.

## Formulario del estudiante: TI4-8

Desde el inicio del Estudiante, abrir **Nueva solicitud**. La pantalla permite describir la necesidad y el resultado esperado, seleccionar varios apoyos de acceso y agregar otro en texto libre, elegir modalidad y días de disponibilidad, indicar una franja horaria opcional y describir el medio accesible preferido para recibir información. **Enviar solicitud** comprueba los campos localmente y, cuando son válidos, envía la solicitud a Convex. El borrador se pierde al salir.

Las fuentes son RF-04 y la sección Solicitudes de la especificación del prototipo. Los nombres de los campos se alinean con las proyecciones provisionales de TI4-5, consultadas en el PR #5. `request-form-state.ts` contiene exclusivamente valores editables de presentación, con horarios como texto y selecciones locales. El flujo de TI4-30 los mapea a un comando provisional antes de entregarlos al adaptador inyectado.

Decisiones provisionales de presentación: necesidad, resultado, modalidad, al
menos un día y medio de información requieren respuesta; los apoyos y la franja
horaria son opcionales. Si se completa una hora, se exigen ambas en formato
HH:MM y en orden creciente. No son reglas canónicas del backend. No se piden
RUT, diagnósticos, adjuntos, nombre ni correo: Convex obtiene
la identidad de la cuenta autenticada.

## Envío de solicitudes

Durante el envío, los campos y las acciones quedan deshabilitados. Si el envío falla, los campos vuelven a quedar editables. Cuando Convex confirma el registro, la pantalla muestra el comprobante. Las pruebas de Jest cubren los estados de carga, error y éxito con respuestas controladas.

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
5. Con una cuenta de prueba autorizada, enviar una solicitud de prueba y comprobar que aparece en **Mis solicitudes**.
6. Ante una interrupción de la conexión, comprobar que el formulario conserva los campos y revisar el listado antes de reenviar.
7. Volver al inicio, cambiar de rol y verificar que otros roles no abren la ruta.
8. En dispositivo, comprobar teclado, desplazamiento, etiquetas accesibles y texto ampliado. Adjuntar evidencia al PR identificando el commit probado.

Las pruebas de solicitudes comprueban las rutas, la recuperación tras un fallo y la prevención de doble envío.

## Listado y detalle de solicitudes: TI4-19

Desde el inicio del Estudiante, abre **Mis solicitudes**. El listado muestra sus solicitudes y cada tarjeta abre el detalle correspondiente. El detalle presenta la referencia, las fechas, la necesidad, el resultado esperado, las necesidades de acceso, la modalidad y el medio preferido para recibir información. La representación accesible del estado pertenece a TI4-31 y el acompañamiento resultante a TI4-35.

El lector de Mobile solicita a Convex la proyección de la sesión. Si el servidor deniega el acceso a un identificador, la pantalla muestra un error controlado.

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
