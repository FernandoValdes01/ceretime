---
created: 2026-11-09T00:00
updated: 2026-12-01T00:00
---

# Rutas web por rol y navegación común

Documenta la división del árbol de rutas y el encabezado común de la Web incorporados en TI2-133, la relación con la referencia visual adjunta a la issue y las diferencias que se mantienen a propósito.

## Referencia visual

La issue TI2-133 adjunta `mockup.zip`, un proyecto Next.js de referencia. No se copia el proyecto: se porta su estructura a la Web de CERETI. Los archivos que definen las pantallas y componentes son:

- `app/layout.tsx`: enlace de salto, encabezado fijo, contenido principal y pie.
- `components/site-header.tsx`: marca, acceso a «Mis citas» y menú de accesibilidad.
- `components/site-footer.tsx`: datos de contacto, horario y dirección.
- `app/panel/page.tsx`: panel de citas próximas e historial.
- `app/agendar/*`: flujo de reserva por pasos (servicio, fecha, datos y confirmación).
- `components/accessibility/*`: tamaño de texto, alto contraste y lectura en voz alta.

La Web conserva de esa referencia el encabezado fijo, la marca con retorno al inicio, el menú de accesibilidad, el enlace de salto y la jerarquía de títulos y regiones. El resto se adapta al producto y a `DESIGN.md`.

## Archivos de rutas

Cada área define su árbol en un archivo propio. `router.tsx` solo compone la raíz y no contiene definiciones de ruta.

| Archivo | Área | Rutas |
| --- | --- | --- |
| `root-route.ts` | Raíz | Envoltorio común, 404 y destino desconocido |
| `public-routes.ts` | Pública | `/`, `/login`, `/denegado` y `/privacidad` (aviso de privacidad, sin sesión) |
| `student-routes.ts` | Estudiante | `/estudiante`, `/estudiante/solicitudes`, `/estudiante/solicitudes/$requestId`, `/estudiante/horarios`, `/estudiante/reservar`, `/estudiante/atenciones`, `/estudiante/atenciones/$appointmentId`, `/estudiante/acompanamientos/$accompanimentId`, `/estudiante/avisos`, `/estudiante/privacidad` y `/estudiante/privacidad/$requestId` |
| `professional-routes.ts` | Profesional | `/profesional`, `/profesional/solicitudes`, `/profesional/solicitudes/$requestId`, `/profesional/solicitudes/registrar`, `/profesional/acompanamientos`, `/profesional/acompanamientos/$accompanimentId`, `/profesional/disponibilidad`, `/profesional/agenda`, `/profesional/agenda/$appointmentId`, `/profesional/practicantes` y `/profesional/avisos` |
| `practitioner-routes.ts` | Practicante | `/practicante`, `/practicante/acompanamientos`, `/practicante/acompanamientos/$accompanimentId`, `/practicante/atenciones/$appointmentId` y `/practicante/avisos` |
| `admin-routes.ts` | Administrador | `/administrador`, `/administrador/cuentas`, `/administrador/espacios`, `/administrador/privacidad`, `/administrador/privacidad/$requestId`, `/administrador/conservacion`, `/administrador/reportes` y `/administrador/auditoria` |

Las URL y las guardias vigentes no cambian: cada layout conserva su `RequireStudent` o `RequireStaffRole`, y las páginas siguen resolviendo sus parámetros con `getRouteApi` sobre la misma ruta.

## Navegación por rol

`navigation.ts` concentra la navegación visible de los cuatro portales. Solo enlaza pantallas reales; el cierre de sesión es un botón y no una ruta.

| Portal | Enlaces |
| --- | --- |
| Estudiante | Inicio, Solicitudes, Horarios, Atenciones, Avisos y Privacidad |
| Profesional | Inicio, Solicitudes, Acompañamientos, Agenda, Disponibilidad y Avisos |
| Practicante | Inicio y Acompañamientos |
| Administrador | Inicio, Cuentas, Espacios, Privacidad, Reportes y Auditoría |

El encabezado común vive en `app-shell.tsx` y `app-shell.css`. Marca la sección actual con `aria-current="page"`, distingue el elemento activo con fondo y subrayado (no solo color) y mantiene objetivos táctiles de 44 × 44 px. El portal de Administración usa el mismo encabezado convertido en menú lateral: misma marca, navegación, accesibilidad y cierre de sesión, con el botón abajo a la izquierda y el contenido a ancho completo. El botón «Cerrar sesión» llama a `authClient.signOut()`, espera la invalidación de la sesión y vuelve al índice. Se retiró el enlace «Sesión» que apuntaba a `/login` porque no cerraba la sesión.

La confirmación de reserva (`/estudiante/reservar`) no aparece en la navegación porque necesita el `slotId` que devuelve la búsqueda de horarios; sin ese parámetro la vista muestra «Cupo no disponible». Se llega desde Horarios al elegir un cupo.

## Cómo agregar una ruta

1. Crea la página en la carpeta de Presentación que corresponda (`estudiante/`, `gestion/`, etc.).
2. Agrega el puente de ruta en `route-components.tsx` si la página necesita parámetros o búsqueda.
3. Define el `createRoute` en el archivo del área y agrégalo al `addChildren` de ese layout.
4. Si la pantalla debe aparecer en la navegación, agrega su enlace a la lista del portal en `navigation.ts`.
5. No edites el archivo de rutas de otra área ni `router.tsx`: la composición ya incluye los cinco archivos.

## Diferencias con la referencia visual

- **Marca:** la referencia usa «Centro de Apoyo Universitario» y «Universidad Inclusiva»; la Web conserva el logo de CERETI y el nombre del portal de cada rol.
- **Tipografía:** la referencia usa Nunito y Nunito Sans; la Web conserva Fira Sans y la escala de `DESIGN.md`.
- **Color:** la referencia usa un primario azul y un fondo crema; la Web usa el teal institucional (`primary`) y el fondo cálido `surface` (`#fbf9f8`) de `DESIGN.md`, el tono de la paleta más cercano al crema de la referencia.
- **Botones:** la referencia usa botones en píldora; la Web conserva el radio de 0,5 rem de `DESIGN.md` y reserva la píldora para chips de estado y la navegación.
- **Navegación:** la referencia tiene un único enlace «Mis citas»; la Web separa los portales por rol, enlaza solo las pantallas entregadas y pone las secciones en una segunda fila del encabezado, porque un portal tiene hasta siete y no caben junto a la marca y las acciones.
- **Pie de página:** el portal del Estudiante incorpora su propio pie institucional (`student-footer.tsx`, TI2-188) con los mismos canales oficiales de `OFFICIAL_CHANNELS` (teléfono, correo, ubicación presencial y horario) que el panel «Canales oficiales», en lugar de los datos ficticios de la referencia; los portales de personal no muestran ese pie.
- **Panel:** la referencia muestra un nombre fijo y citas de ejemplo; la Web consulta datos propios según el rol y no inventa atenciones.
- **Sesión:** la referencia no modela el cierre de sesión; la Web lo resuelve con Better Auth en el encabezado.

## Comparación por pantalla (TI2-177)

La comparación usa las capturas del mockup adjuntas a TI2-177 como inspiración y la paleta de `DESIGN.md` como fuente. Los íconos son SVG de Lucide en `apps/web/src/assets/icons/`; `shared/icon.tsx` los inserta con `currentColor` para que sigan el color del texto y el alto contraste, y siempre acompañan un texto.

| Pantalla del mockup | Web | Decisión y motivo |
| --- | --- | --- |
| Portada pública con ilustración y «Agendar toma solo 3 pasos» | Acceso institucional (`/`) | Se mantiene el acceso con Google: la Web exige cuenta institucional y no tiene portada pública. Los pasos se muestran en el inicio del estudiante como «Cómo funciona el acompañamiento». |
| Panel «Hola, María» con próximas citas e historial | Inicio del estudiante (`/estudiante`) | Se adopta la jerarquía: saludo como título, acciones principales, próximas atenciones con bloque de fecha, estado en texto, lugar y enlace al detalle; luego solicitudes, acompañamientos, pasos y accesos. El historial completo queda en Atenciones para no repetir la lista. |
| Paso 1, «¿Qué tipo de atención necesitas?» | Sin equivalente | No se porta: CERETI no ofrece un catálogo de servicios. La atención pertenece a un acompañamiento aceptado, que nace de una solicitud. |
| Paso 2, calendario y horas | Horarios (`/estudiante/horarios`) | Se adopta el indicador de pasos, la semana dentro de una tarjeta con flechas y los cupos como tarjetas en grilla con hora, modalidad y sala. La Web conserva el filtro de modalidad y la navegación por semana, porque los cupos llegan paginados por semana y no como un mes fijo. |
| Paso 3, «Tus datos» con tipo de discapacidad | Sin equivalente | No se porta: los datos vienen de la cuenta y `CONTEXT.md` evita registrar el tipo de discapacidad. Las necesidades de acceso se declaran en la solicitud y se actualizan en el acompañamiento. |
| Paso 4, «¡Tu hora está agendada!» con código, correo y acciones | Reservar (`/estudiante/reservar`) | Se adopta la cabecera de éxito, el resumen con íconos y la cancelación. No se muestra envío por correo porque la Web no lo realiza; el código visible es el identificador de la reserva que entrega el Backend. |
| Sin equivalente | Inicios del Profesional y del Practicante | El inicio no repite el menú del encabezado: resume el trabajo pendiente con el mismo lenguaje del panel del estudiante. El Profesional ve sus próximas atenciones, las primeras solicitudes de la bandeja de triage y sus acompañamientos, con acciones para registrar una solicitud y publicar horarios; el Practicante ve sus acompañamientos asignados. Cada bloque usa la lectura de su sección y enlaza a ella. |
| Sin equivalente | Inicio de Administración | Su trabajo se reparte entre herramientas sin una agenda diaria, así que cada sección es una tarjeta con ícono y una frase. El enlace se nombra solo con la sección y toda la tarjeta se puede pulsar. |

Los dos casos de la revisión TI4-91 (inicios que anunciaban como futuras secciones ya disponibles en `staff-portals.tsx` y `student-portal.tsx`) ya estaban corregidos en `main`; el nuevo diseño los conserva enlazando las secciones existentes.

### Estados, períodos y retorno al listado

- **Estados de vista:** el inicio del estudiante (carga, cuenta sin preparar y error de la página o de cada sección del límite `StudentPanelErrorBoundary`) y Horarios usan las piezas de `shared/view-states`. Horarios ya anuncia cada desenlace en su región viva, así que usa el mismo aspecto sin repetir el anuncio. En TI2-177 se sumaron la lista y el detalle de Solicitudes propias, el detalle de Acompañamientos propios del Estudiante, el editor de Disponibilidad del Profesional, el contexto de reserva y la lectura del cupo; la migración mantiene el texto de cada aviso y el reintento donde la operación puede repetirse. Las demás vistas del personal, como la bandeja y «Mis tomadas» de Solicitudes, ya los usaban.
- **Estados que quedan fuera de `shared/view-states`:** las confirmaciones de guardado, los avisos de una acción y los errores de campo o de formulario (`role="status"` o `role="alert"` junto al control) no reemplazan la vista y conservan su markup para no perder el foco ni el contexto de la acción. También quedan fuera la lista de atenciones dentro del detalle del acompañamiento del Estudiante (es una sección con una línea de estado, no la vista completa), los desenlaces de la reserva (éxito, denegación y falta de cupo reemplazan el formulario con su propio encabezado que recibe el foco y su salida), el aviso de relectura fallida del editor de Disponibilidad (conserva la lista visible y ofrece «Actualizar» en vez de reintentar la escritura), los anuncios `sr-only` de «Cargar más» y los estados del armazón (acceso, guardia de portal y carga de la aplicación), que pertenecen a `app-shell` y no a una pantalla. `css` compartido: las clases `student-portal__*` siguen disponibles mientras se migran las pantallas restantes.
- **Solicitudes del Profesional:** la bandeja de triage y «Mis tomadas» usan cursor con «Cargar más» (`PAGE_SIZE`) y lecturas reactivas por página: las filas repetidas se omiten si un cambio corre una página y, si el conjunto visible cambia con varias páginas cargadas, la lista vuelve a pedir una ventana única que cubre lo visible (TI4-70). «Mis tomadas» filtra por estado con `?estado=`, que reemplaza la entrada del historial para que «Atrás» no recorra cada filtro; el detalle recibe el mismo `search` y «Volver a solicitudes» lo repone. Un filtro sin filas cargadas distingue «no hay tomadas en ese estado» de «carga más para seguir buscando».
- **Acompañamientos del Profesional y del Practicante:** comparten el listado por cursor keyset con «Cargar más»; cada página se pide con el `lastId` vigente de la anterior y el foco pasa a la primera fila nueva al terminar. No hay filtros. «Volver a acompañamientos» regresa al listado, que vuelve a empezar en su primera página porque el detalle desmonta la lista y no viaja un cursor en la URL.
- **Agenda del Profesional:** no tiene filtros ni botón de carga por páginas; una sola lectura reactiva entrega las atenciones y avisa «Cargando más atenciones…» mientras el listado crece. «Volver a la agenda» regresa al listado, que se relee desde el inicio.
- **Atenciones del Estudiante:** el período elegido viaja en la URL (`?periodo=`), con `replace` al cambiar de página; cada fila lleva el período al detalle y «Volver a tus atenciones» lo devuelve, también con el botón atrás. Antes vivía en el estado de la página y se perdía.
- **Ancho del contenido:** todos los roles usan la misma columna de 60 rem centrada, con margen lateral de 1 rem en móvil hasta 2,5 rem en escritorio. Antes el estudiante tenía 50 rem, el personal 70 rem con 1 rem de margen y Administración ocupaba todo el ancho.
- **Botones de acción en filas y reportes:** «Tomar», «Editar», «Desactivar» y las exportaciones de Reportes usan el botón secundario de `DESIGN.md` (contorno de 2 px). Antes se veían como texto suelto; en Reportes la clase `student-portal__btn--secondary` se usaba sin estar definida.
- **Horarios:** la modalidad y la atención que se cambia ya viajaban en la URL (TI2-163) y siguen así.

## Accesibilidad

La referencia presenta dos barreras que se corrigieron en la implementación:

- **Foco oculto por el encabezado fijo (WCAG 2.2, 2.4.11):** al navegar con teclado, el encabezado podía tapar el elemento enfocado. La Web reserva la altura del encabezado con `scroll-padding-top` en `html`: 8,5 rem en escritorio, donde el encabezado tiene dos filas desde TI2-177. En pantallas de hasta 40 rem el encabezado deja de ser fijo y la navegación pasa a una sola fila que se desliza en horizontal: apilada ocupaba hasta cuatro filas, casi media pantalla. Cada enlace enfocado con teclado se desplaza a la vista y, al cambiar de sección, la actual queda visible.
- **Contraste del encabezado translúcido:** la referencia usa un fondo semitransparente con desenfoque, que puede bajar el contraste según el contenido detrás. La Web usa el fondo opaco de `--ct-card`.

Además, el enlace de salto es el primer elemento que recibe el foco y apunta a `<main id="contenido" tabindex="-1">`, de modo que el foco se mueve al contenido. Los controles conservan foco visible, nombres accesibles y estados que no dependen solo del color.

## Validación

Desde la raíz del repositorio:

```powershell
bun run --cwd apps/web lint
bun run test:web
bun run --cwd apps/web build
bun run lint
bun run format:check
```

Para los textos cambiados (limita la revisión a los archivos tocados; otros archivos del repositorio ya traen palabras que el diccionario español no incluye):

```powershell
bunx --package cspell --package @cspell/dict-es-es cspell lint --no-progress <archivos cambiados>
```

El recorrido con teclado se hizo en los cuatro roles: enlace de salto, navegación con `aria-current`, menú de accesibilidad y botón de cierre de sesión.
