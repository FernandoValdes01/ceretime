# Auditoría WCAG 2.2 A y AA del Sprint 3 (TI2-178)

Registro de [TI2-178](https://linear.app/ceretime/issue/TI2-178): revisar con herramientas automáticas y a mano los recorridos de la Web de cada rol frente a WCAG 2.2 niveles A y AA, corregir las barreras encontradas y justificar los criterios que no aplican. Cada hallazgo indica pantalla, criterio y resultado.

Estado: los cuatro roles revisados en el navegador y con NVDA, y las barreras corregidas en esta rama.

## Alcance y entorno

- **Fecha:** 01/12/2026. **Código:** rama de TI2-178 sobre `main` en `4601640f` (con TI2-177 integrada).
- **Entorno:** Web local (`bun run dev:web`, puerto 5173) contra el deployment de desarrollo propio de Convex, con el dataset ficticio y las cuentas de prueba de cada rol. No se usó producción ni datos reales, y no se guardó ningún cambio: los formularios se enviaron vacíos para ver sus errores y la reserva se recorrió hasta la confirmación sin confirmar.
- **Navegador:** Chromium del panel de Claude, en escritorio y con la vista emulada a 375 × 740 y 320 × 640 píxeles.
- **Roles y pantallas:** Estudiante (inicio, solicitudes, nueva solicitud, detalle de solicitud, horarios, confirmación de reserva, atenciones y su detalle, detalle de acompañamiento, avisos, privacidad y su detalle), Profesional (inicio, solicitudes y su detalle, registro por canal oficial, acompañamientos y su detalle, practicantes, agenda y su detalle, disponibilidad, avisos), Practicante (inicio, acompañamientos asignados y su detalle) y Administración (inicio, cuentas con su menú de fila y diálogo, espacios, privacidad y su detalle, reportes, auditoría). También las páginas públicas: acceso, aviso de privacidad, denegado y no encontrado.

## Método

1. **Revisión automática en el navegador:** axe-core 4.14.1 inyectado en cada pantalla con las etiquetas `wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa`, `wcag22aa` y `best-practice`. Incluye contraste de texto y tamaño de los objetivos.
2. **Revisión automática repetible:** `apps/web/src/presentation/accessibility/axe-check.ts` corre axe-core en las pruebas de Vitest sobre las páginas públicas, el inicio de cada portal y el panel de accesibilidad abierto. En jsdom no hay estilos ni geometría, así que esa prueba no cubre contraste, tamaño de objetivos, reflujo ni la etiqueta en el nombre: esos quedan en la revisión del navegador. Se comprobó que falla al quitar el `alt` del logo.
3. **Revisión manual:** recorrido con Tab y Mayúsculas+Tab registrando el orden y el anillo de foco; menús y diálogos con Intro, flechas y Escape; reflujo a 320 px con texto normal y con «Muy grande» (130 %); espaciado de texto ampliado (interlineado 1,5, letras 0,12 em, palabras 0,16 em, párrafos 2 em); alto contraste del panel; contraste de bordes de campos y controles; envío vacío de los formularios para ver sus errores; y el árbol de accesibilidad de cada pantalla (nombres, funciones y estados).

## Barreras encontradas y corregidas

| Pantalla | Criterio | Barrera | Corrección |
| --- | --- | --- | --- |
| Encabezado de todos los portales | 2.5.3 Etiqueta en el nombre | El enlace de la marca se llamaba «CERETI, ir al inicio del Portal…», que no contiene el texto visible «CERETI Portal…». En el lateral de Administración el texto visible además se leía «CERETIPortal de Administración», sin espacio. | Nombre «CERETI Portal…: ir al inicio» y un espacio real entre ambos textos (`routes/app-shell.tsx`). |
| Avisos (Estudiante y Profesional) | 2.5.3 Etiqueta en el nombre | El botón visible «Ver detalle» se llamaba «Ver el detalle: …»: quien usa control por voz y dice lo que ve no lo activaba. | Nombre «Ver detalle: …» (`avisos/notifications-page.tsx`). |
| Detalle de acompañamiento del Estudiante | 2.5.3 Etiqueta en el nombre | El botón «Descargar .ics» se llamaba «Descargar el archivo .ics de…». | Nombre «Descargar .ics de la atención del…» (`estudiante/student-appointments.tsx`). |
| Panel de accesibilidad | 2.5.3 Etiqueta en el nombre | Los botones «A−» y «A+» se llamaban solo «Reducir/Aumentar tamaño del texto». | Nombres «A− Reducir tamaño del texto» y «A+ Aumentar tamaño del texto» (`accessibility/AccessibilityMenu.tsx`). |
| Panel de accesibilidad en móvil | 1.4.10 Reflujo | A 320 px el panel se alineaba al botón y se salía 122 px por la izquierda: quedaban ocultos su título, «A−», «Normal» y los nombres de los interruptores. Con el panel dentro, «A+» se salía por la derecha. | En pantallas estrechas el panel se ancla a la fila del encabezado con 1 rem a cada lado y las tres opciones de tamaño pasan a su propia fila (`routes/app-shell.css`, `accessibility/accessibility.css`). |
| Panel de accesibilidad | 1.4.11 Contraste no textual | Apagado, el interruptor era un riel `#f5f3f3` con borde `#e5e7eb` (1,2:1) y una perilla blanca: el estado no se distinguía. | Riel y perilla con el borde `outline` de DESIGN.md (`#6e7a76`, 4,4:1). |
| Filtro de estado de Solicitudes del Profesional | 1.4.11 Contraste no textual | La lista desplegable tenía borde `#e5e7eb` (1,2:1), el único límite visible del control. | Borde `outline`, como los demás campos (`gestion/professional-requests.tsx`). |
| Solicitudes del Profesional | 1.4.10 Reflujo | Con texto normal a 320 px la página medía 362 px: la lista desplegable tomaba el ancho de su opción más larga y las filas de la lista no podían encogerse. | `select { max-width: 100% }` en la base (`index.css`), una sola columna que no crece con el contenido en `.student-portal__list` y filas que envuelven estado y fecha. |
| Inicio, Solicitudes y Horarios del Estudiante | 1.4.4 Cambio de tamaño del texto y 1.4.10 Reflujo | Con el tamaño «Muy grande» del propio panel, a 375 px el inicio medía 391 px y las tarjetas de Solicitudes se salían de su lista. Las listas de grilla medían lo que su contenido sin cortes, el chip de estado no se ajustaba y el indicador de pasos de la reserva se salía. | En la base, los ítems de grilla pueden encogerse, las palabras largas se cortan cuando no caben y los títulos se ajustan (`index.css`). El chip y los pasos ajustan su contenido (`shared/home-classes.ts`, `estudiante/booking-steps.tsx`). |
| Solicitudes del Estudiante | 1.4.12 Espaciado de texto | Con espaciado ampliado, el chip de necesidad de acceso se truncaba con «…» y se perdía texto («Más tiempo para comunicarme»). | El chip se ajusta en varias líneas en vez de truncarse (`estudiante/student-requests.tsx`). |
| Confirmación de reserva | 1.3.1 Información y relaciones | «Cómo llegar» era un `h3` directamente bajo el `h1`. | Es `h2` cuando el bloque no tiene título propio y `h3` cuando cuelga de «Nuevo horario» (`estudiante/reservation-form.tsx`). |
| Reportes de Administración | 2.1.1 Teclado | En pantallas estrechas las tablas se desplazan horizontalmente dentro de un contenedor que no recibía el foco: sin ratón no se podía ver el resto de las columnas en navegadores que no enfocan esos contenedores por sí solos. | El contenedor es un grupo nombrado con el título de su sección (no otra región, para que NVDA no repita el nombre), se enfoca con Tab, se desplaza con flechas y muestra el anillo de foco (`gestion/admin-reports.tsx`). |
| Cuentas, Espacios y Reportes de Administración; Practicantes del Profesional | 2.2.1 Tiempo ajustable | El aviso flotante que confirma acciones como revocar una cuenta o deshabilitar un espacio, y que en Espacios avisa «Revisa los campos marcados e inténtalo de nuevo.», desaparecía a los 5 s sin forma de detenerlo, alargarlo ni cerrarlo. Quien lee despacio o usa ampliación no alcanzaba a leerlo, y el lector de pantalla lo anuncia una sola vez. | El aviso queda hasta que se cierra con su botón «Cerrar» o hasta que otra acción lo reemplaza; al cerrarlo con el teclado, el foco vuelve al contenido (`gestion/use-toast.ts`, `gestion/toast.tsx`). |
| Diálogos de Solicitudes del Profesional y editor de Espacios | 1.4.11 Contraste no textual | Los campos de «Pedir información adicional», «Aceptar y abrir acompañamiento», «Cerrar sin acompañamiento» y «Derivar a otra unidad», y los del editor de Espacios, tenían como único límite un borde o una línea inferior `#e5e7eb` (1,2:1). | Borde y línea inferior `outline`, como los demás campos; con error siguen en el color de peligro (`gestion/professional-requests.tsx`, `gestion/admin-space-editor.tsx`). |

Tras las correcciones, axe no informa infracciones en ninguna de las pantallas listadas, ni en escritorio ni en alto contraste, y ninguna pantalla se desplaza horizontalmente a 320 px con texto normal ni con espaciado ampliado.

## Criterios evaluados

«Cumple» resume lo comprobado en las pantallas del alcance, incluidas las correcciones de esta rama. «No aplica» indica que la Web no tiene contenido de ese tipo, con el motivo.

### Perceptible

| Criterio | Nivel | Resultado | Comprobación |
| --- | --- | --- | --- |
| 1.1.1 Contenido no textual | A | Cumple | Los íconos son decorativos (`aria-hidden`) y el texto los acompaña; el logo de la marca es decorativo porque el enlace tiene nombre; el bloque visual de fecha de las tarjetas repite la fecha que ya está en texto y está oculto para el lector. |
| 1.2.1 Solo audio y solo video (grabado) | A | No aplica | La Web no publica audio ni video. |
| 1.2.2 Subtítulos (grabado) | A | No aplica | Sin video. |
| 1.2.3 Descripción de audio o alternativa (grabado) | A | No aplica | Sin video. |
| 1.2.4 Subtítulos (en directo) | AA | No aplica | Sin transmisiones. Las atenciones en línea ocurren fuera de la Web, en el enlace que publica el Profesional. |
| 1.2.5 Descripción de audio (grabado) | AA | No aplica | Sin video. |
| 1.3.1 Información y relaciones | A | Cumple tras corregir | Encabezados en orden (corregido en la confirmación de reserva), listas, regiones con nombre, `fieldset` y `legend` en grupos de opciones, tablas con `th` y `scope`. En Auditoría móvil las filas se muestran como tarjetas con el encabezado oculto visualmente pero presente para el lector. |
| 1.3.2 Secuencia significativa | A | Cumple | El orden del DOM coincide con el visual. Excepción revisada: en el panel de accesibilidad a menos de 40 rem el grupo de tamaños se muestra arriba de «A−» y «A+»; el orden con teclado (A−, tamaños, A+) sigue siendo comprensible porque los tres controles hacen lo mismo dentro de «Tamaño del texto». |
| 1.3.3 Características sensoriales | A | Cumple | Ninguna instrucción depende de forma, posición, color o sonido. |
| 1.3.4 Orientación | AA | Cumple | No hay bloqueo de orientación; la interfaz se adapta al ancho. |
| 1.3.5 Identificar el propósito de la entrada | AA | No aplica | Los formularios no piden datos personales de quien los llena con un propósito de la lista de WCAG (nombre, correo, teléfono propio): la identidad viene de la cuenta institucional. El correo del registro por canal oficial es de otra persona. |
| 1.4.1 Uso del color | A | Cumple | La sección actual usa `aria-current` y un estilo además del color; estados y errores tienen texto e ícono; los enlaces del texto están subrayados. |
| 1.4.2 Control del audio | A | No aplica | No hay audio automático. La lectura en voz alta solo suena cuando la persona la activa y toca un texto. |
| 1.4.3 Contraste mínimo | AA | Cumple | axe en todas las pantallas, en el modo normal y en alto contraste, sin infracciones. |
| 1.4.4 Cambio de tamaño del texto | AA | Cumple tras corregir | El panel ofrece hasta 130 % y el navegador puede ampliar más; con «Muy grande» y 375 px no se pierde contenido ni aparece desplazamiento horizontal. |
| 1.4.5 Imágenes de texto | AA | Cumple | Sin imágenes de texto; el logo es la única imagen. |
| 1.4.10 Reflujo | AA | Cumple tras corregir | Sin desplazamiento horizontal a 320 px en ninguna pantalla. Las tablas de Reportes se desplazan dentro de su contenedor, como admite el criterio para datos de dos dimensiones. |
| 1.4.11 Contraste no textual | AA | Cumple tras corregir | Bordes de campos con `outline` (4,4:1), anillo de foco `#2563eb` (5,2:1 sobre blanco). Corregidos los interruptores, la lista desplegable, los campos de los diálogos de Solicitudes y los del editor de Espacios. |
| 1.4.12 Espaciado de texto | AA | Cumple tras corregir | Con el espaciado ampliado a 320 px no hay texto recortado ni superpuesto. |
| 1.4.13 Contenido con hover o foco | AA | No aplica | No hay contenido que aparezca al pasar el puntero ni al recibir el foco; el panel de accesibilidad y los menús se abren al activarlos y se cierran con Escape. |

### Operable

| Criterio | Nivel | Resultado | Comprobación |
| --- | --- | --- | --- |
| 2.1.1 Teclado | A | Cumple tras corregir | Todas las acciones se alcanzan con Tab; el menú de fila se recorre con flechas y el diálogo atrapa el foco. Corregido el contenedor desplazable de Reportes. |
| 2.1.2 Sin trampas para el foco del teclado | A | Cumple | El diálogo modal suelta el foco con Escape o «Cerrar» y lo devuelve al botón que lo abrió; el panel de accesibilidad también. |
| 2.1.4 Atajos de teclado de un carácter | A | No aplica | No hay atajos propios. |
| 2.2.1 Tiempo ajustable | A | Cumple tras corregir | El aviso flotante de Cuentas, Espacios, Reportes y Practicantes se retiraba a los 5 s; ahora queda hasta que se cierra o lo reemplaza otra acción, con prueba de que sigue visible pasado un minuto. La sesión dura 7 días y se renueva con el uso (`docs/evidence/seguridad-sprint-3.md`). |
| 2.2.2 Poner en pausa, detener, ocultar | A | Cumple | Sin contenido en movimiento, parpadeante ni que se actualice solo. Los avisos de estado ya no desaparecen por tiempo (ver 2.2.1). |
| 2.3.1 Umbral de tres destellos o menos | A | Cumple | Sin destellos. |
| 2.4.1 Evitar bloques | A | Cumple | «Saltar al contenido principal» es el primer elemento que recibe el foco y lleva al `main` de cada portal. |
| 2.4.2 Página titulada | A | Cumple | Cada pantalla tiene su título (`Pantalla · CERETI`). |
| 2.4.3 Orden del foco | A | Cumple | Salto, marca, accesibilidad, cerrar sesión, navegación y contenido; los diálogos llevan el foco a su primer control y lo devuelven al cerrar. |
| 2.4.4 Propósito de los enlaces (en contexto) | A | Cumple | Las tarjetas son enlaces con su contenido como nombre; los «Ver detalle» repetidos nombran su fila. |
| 2.4.5 Múltiples vías | AA | Cumple | Navegación por rol en todas las pantallas, accesos desde el inicio y enlaces de vuelta en los detalles. |
| 2.4.6 Encabezados y etiquetas | AA | Cumple | Cada sección y campo tiene un título o etiqueta que describe su contenido. |
| 2.4.7 Foco visible | AA | Cumple | Anillo de 3 px `#2563eb` en enlaces, botones, campos y tarjetas. |
| 2.4.11 Foco no oculto (mínimo) | AA | Cumple | En escritorio el encabezado fijo deja `scroll-padding-top` para que el elemento enfocado no quede debajo; en pantallas estrechas el encabezado no es fijo. En la navegación que se desliza, el enlace enfocado se desplaza a la vista. |
| 2.5.1 Gestos del puntero | A | Cumple | No hay gestos de varios dedos ni de trayecto; la navegación móvil que se desliza también se recorre con Tab y con la barra. |
| 2.5.2 Cancelación del puntero | A | Cumple | Las acciones se ejecutan con `click`; tocar fuera del panel solo lo cierra. |
| 2.5.3 Etiqueta en el nombre | A | Cumple tras corregir | Ver las cuatro correcciones de la tabla anterior. |
| 2.5.4 Activación mediante movimiento | A | No aplica | Nada se activa moviendo el dispositivo. |
| 2.5.7 Movimientos de arrastre | AA | No aplica | No hay acciones de arrastrar. |
| 2.5.8 Tamaño del objetivo (mínimo) | AA | Cumple | axe no informa infracciones de `target-size`, que comprueba el mínimo de 24 × 24 px del criterio. Los 44 × 44 px son la meta de DESIGN.md y se ven en las clases de los controles (`min-h-[44px]`, `min-height: 2.75rem`); no se midieron uno por uno. |

### Comprensible

| Criterio | Nivel | Resultado | Comprobación |
| --- | --- | --- | --- |
| 3.1.1 Idioma de la página | A | Cumple | `<html lang="es">`. |
| 3.1.2 Idioma de las partes | AA | No aplica | Todo el contenido está en español; «America/Santiago» es un identificador de zona horaria, no texto en otro idioma. |
| 3.2.1 Al recibir el foco | A | Cumple | Recibir el foco no cambia de pantalla ni abre nada. |
| 3.2.2 Al recibir entradas | A | Cumple | Los filtros actualizan la lista de la misma pantalla sin moverse a otra; los formularios se envían con su botón. |
| 3.2.3 Navegación coherente | AA | Cumple | El mismo encabezado o lateral, en el mismo orden, en todas las pantallas del rol. |
| 3.2.4 Identificación coherente | AA | Cumple | Las mismas funciones usan el mismo nombre e ícono en todos los roles («Ver detalle», «Cerrar sesión», «Accesibilidad»). |
| 3.2.6 Ayuda coherente | A | No aplica | La Web no repite un mecanismo de ayuda en varias pantallas; los canales oficiales de CERETI se muestran solo en Horarios. |
| 3.3.1 Identificación de errores | A | Cumple | Al enviar con errores, el foco va a un resumen «Revisa estos campos…», cada campo queda con `aria-invalid` y su mensaje asociado por `aria-describedby`. Comprobado en «Nueva solicitud» y «Registrar solicitud por canal oficial». |
| 3.3.2 Etiquetas o instrucciones | A | Cumple | Etiquetas visibles sobre cada campo, «(obligatorio)» u «(opcional)» en el texto y ejemplos de respuesta. |
| 3.3.3 Sugerencia ante errores | AA | Cumple | Cada error dice qué falta («Selecciona al menos un día disponible»). |
| 3.3.4 Prevención de errores (legales, financieros, datos) | AA | Cumple | La reserva pide marcar «Confirmo que deseo reservar este cupo»; revocar una cuenta o desactivar un bloque abre un diálogo de confirmación. |
| 3.3.7 Entrada redundante | A | Cumple | Ningún recorrido pide dos veces el mismo dato; la solicitud conserva su borrador si se sale y vuelve. |
| 3.3.8 Autenticación accesible (mínimo) | AA | Cumple | El acceso es con la cuenta institucional de Google: la Web no pide contraseñas ni pruebas cognitivas, y el formulario de Google admite gestores de contraseñas y copiar y pegar. |

### Robusto

| Criterio | Nivel | Resultado | Comprobación |
| --- | --- | --- | --- |
| 4.1.2 Nombre, función, valor | A | Cumple | Interruptores con `role="switch"` y `aria-checked`, tamaños como `radiogroup`, menú con `menu` y `menuitem`, diálogos con `aria-modal` y título, botones con `aria-expanded` y `aria-busy`. |
| 4.1.3 Mensajes de estado | AA | Cumple | Carga con `role="status"`, errores con `role="alert"` y confirmaciones anunciadas sin mover el foco. |

El criterio 4.1.1 (Procesamiento) ya no forma parte de WCAG 2.2.

## Recorrido con NVDA

<!-- cspell:ignore Guidepup submenú -->

El 02/12/2026 se recorrió un flujo por rol con NVDA 2026.3 real, controlado con Guidepup 0.40 y Playwright sobre Chrome, contra el mismo entorno de desarrollo y con las cuentas de prueba. Guidepup envía las teclas a NVDA (Tab, H, Intro, flechas, Escape) y registra lo que NVDA dice. Al final de cada paso se pide a NVDA que informe el foco actual (Insert+Tab), para dejar constancia de dónde quedó. No se guardó ningún cambio. Para que NVDA pudiera conectarse hubo que excluirlo del análisis HTTPS del antivirus del equipo, que interceptaba la conexión local entre Guidepup y NVDA.

| Rol y pantalla | Acción | Lo que anunció NVDA | Resultado |
| --- | --- | --- | --- |
| Estudiante, inicio | Saltar entre títulos con H | «Hola, Estudiante de Prueba, encabezado, nivel 1»; «Próximas atenciones, encabezado, nivel 2»; «Solicitudes», «Acompañamientos», nivel 2 | Cumple |
| Estudiante, panel de accesibilidad | Abrir con Intro y recorrer con Tab | «expandido»; «Opciones de accesibilidad, diálogo»; «Tamaño del texto, agrupación, A menos Reducir tamaño del texto, botón»; «Grande, botón de opción, sin marcar, 2 de 3» | Cumple |
| Estudiante, nueva solicitud | Enviar vacía y pasar con Tab | «lista, con 6 elementos, Barrera o necesidad: Describe la barrera o necesidad., misma página, enlace» | Cumple |
| Estudiante, horarios y reserva | Saltar entre títulos y llegar a la confirmación | «Semana del 30 de noviembre al 6 de diciembre, encabezado, nivel 2»; días en nivel 3; «Confirmar reserva, encabezado, nivel 1»; «Confirmo que deseo reservar este cupo, casilla de verificación, sin marcar» | Cumple |
| Profesional, solicitudes | Cargar la pantalla | «Solicitudes, encabezado, enfocado, nivel 1» | Cumple |
| Profesional, solicitudes | Llegar al filtro y a la bandeja | «Filtrar por estado, cuadro combinado, Todos los estados, contraído»; «Tomar, botón, Recibida Registrada el 28 nov 2026» | Cumple |
| Profesional, registro por canal oficial | Recorrer títulos y enviar vacío | Secciones en nivel 2 («Estudiante y procedencia», «Necesidad del estudiante»…); el foco va a «Revisa estos campos antes de registrar, encabezado, enfocado, nivel 2» | Cumple |
| Practicante, acompañamientos asignados | Cargar y llegar a la primera fila | «Acompañamientos asignados, encabezado, enfocado, nivel 1»; «Acompañamientos, enlace, página actual»; «lista, con 2 elementos, Coordinar el tiempo adicional en las evaluaciones del semestre. Activo Ver detalle, enlace» | Cumple |
| Practicante, detalle | Abrir con Intro | «Detalle del acompañamiento, encabezado, enfocado, nivel 1» | Cumple |
| Administración, cuentas | Abrir el menú de la primera fila y moverse con flechas | «Acciones para Profesional Demo Vivo, botón de menú, contraído, submenú»; «Revocar cuenta, elemento de menú, abre diálogo, 1 de 2»; «Ver historial, elemento de menú, abre diálogo, 2 de 2» | Cumple |
| Administración, historial | Abrir el diálogo y cerrarlo con Escape | «Historial de Profesional Demo Vivo, diálogo, Habilitaciones y revocaciones de la cuenta…»; «Cerrar, botón, enfocado»; al cerrar: «Acciones para Profesional Demo Vivo, botón de menú, enfocado, contraído» | Cumple |
| Administración, reportes | Llegar con Tab a la tabla desplazable | «Solicitudes por estado, región, enfocado»; «tabla, con 9 filas y 2 columnas», cada celda con su encabezado («Estado, columna 1, Recibida, Cantidad, columna 2, 0») | Cumple. NVDA repetía «Solicitudes por estado, región» porque la sección y el contenedor eran regiones con el mismo nombre; el contenedor pasó a ser un grupo después de este recorrido |

No aparecieron barreras nuevas. En el Estudiante, que se recorrió antes de agregar el informe del foco, no quedó registrado qué dijo NVDA al cargar tres pantallas ni al cerrar el panel con Escape; la vuelta del foco al botón se comprobó con teclado en el navegador. Por un error del script, el Profesional abrió «Registrar» en lugar del detalle de una solicitud: ese detalle quedó sin recorrer con NVDA.

## Observaciones que no son barreras

- **Lectura en voz alta:** el panel dice «toca un texto para escucharlo», pero hoy solo el saludo del inicio del Estudiante usa `Speakable`. No es un criterio de WCAG; conviene acotar el texto del panel o extender la lectura.
- **Tamaños del texto:** las opciones «Normal», «Grande» y «Muy grande» son un `radiogroup` en el que cada opción se alcanza con Tab, no con flechas como en el patrón de ARIA. Funciona con teclado y lector; es una diferencia con el patrón, no una barrera.

## Límites

- **Lector de pantalla:** NVDA se controló con un script; nadie lo escuchó en vivo para juzgar si el recorrido resulta cómodo. No se probó VoiceOver ni JAWS.
- **Navegadores:** solo Chromium. El enfoque de contenedores desplazables y la lectura de tablas mostradas como tarjetas pueden variar en Firefox y Safari.
- **Datos:** el dataset ficticio no tiene textos libres muy largos; la corrección de reflujo corta palabras que no caben, pero no se probó con entradas extremas.
- **Escrituras:** no se confirmó una reserva ni se guardó un formulario; los estados de éxito se revisaron en código y pruebas.

## Validación

| Comprobación | Resultado |
| --- | --- |
| axe-core en el navegador, cuatro roles y páginas públicas | Sin infracciones tras las correcciones |
| `bun run test:web` | 940 de 940 en 56 archivos tras integrar `main` en `a8de50f4`, incluidas las revisiones de axe en jsdom |
| `bun run lint`, `bun run --cwd apps/web lint` y `bun run format:check` | Sin errores |
| `bun run --cwd apps/web build` | Sin errores (solo el aviso de tamaño de bloque que ya existía) |
| cspell en los archivos cambiados | Sin avisos |
