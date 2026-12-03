# Acceso de prueba para la evaluación

El acceso de prueba permite mostrar los cuatro roles en `https://ceretime.inf.uct.cl` sin cambiar roles a mano en Convex. Mientras está activo, quien hará la demo entra primero con su Google institucional `@alu.uct.cl` y, al volver, ve «Acceso de prueba»: cada botón reemplaza su sesión por la de la cuenta ficticia de un rol, y «Seguir con mi cuenta» va a su portal habitual. Su cuenta personal no cambia de rol. Para el resto, el inicio con Google no cambia.

Las restricciones de acceso son las finales. Cada cuenta de prueba es un perfil normal con su rol, y cada función del backend sigue autorizando por ese rol: el Practicante no ve lo que no tiene asignado, el Administrador no lee el detalle de los acompañamientos y el Estudiante solo ve lo suyo.

## Cuentas

| Rol           | Correo                        |
| ------------- | ----------------------------- |
| Estudiante    | `demo.estudiante@alu.uct.cl`  |
| Profesional   | `demo.profesional@uct.cl`     |
| Practicante   | `demo.practicante@alu.uct.cl` |
| Administrador | `demo.administrador@uct.cl`   |

Ninguna tiene contraseña. Solo eligen rol los correos `@alu.uct.cl` listados en `DEMO_ALLOWED_EMAILS`, separados por comas, con una sesión abierta por Google `google-alu`; a cualquier otra persona no le aparecen los botones y la entrada responde 401. La entrada solo abre estas cuatro cuentas, marcadas por la carga; una cuenta real con el mismo correo nunca se abre por esta vía.

## Antes de activarlo en producción

Las cuentas de prueba solo habilitan o revocan cuentas ficticias (correo `demo.*`): ante una cuenta real, el backend rechaza la operación. Fuera de las cuentas no hay ese límite: la Profesional de prueba puede leer, tomar, aceptar, pedir más información o cerrar cualquier solicitud real de la bandeja, y el Administrador de prueba puede editar o desactivar una sala real, lo que avisa a quienes tienen atenciones reales en ella. Durante la demostración, trabaja solo con la solicitud que registra el Estudiante de prueba, las que crea la carga y las salas de la muestra, y en un deployment con datos reales deja el acceso activo solo el tiempo necesario. Además, `ensureBootstrapAdmin` solo crea el primer Administrador cuando no existe ninguno, así que después de la carga rechazará el arranque del Administrador real. Si el equipo necesita ese arranque en producción, hazlo antes de cargar el acceso de prueba.

La carga escribe filas ficticias que no se pueden quitar: `disable` solo deshabilita los perfiles. Las solicitudes y atenciones de la muestra cuentan en los reportes agregados de cualquier periodo que las cubra, incluidos sus totales; son pocas, y ningún estado de solicitud alcanza el tamaño mínimo que el reporte muestra. La historia de ocho semanas para los reportes solo se escribe con `TEST_SEEDS_ENABLED=true`, que no existe en producción: ahí los reportes del Administrador de prueba muestran solo lo que dejen la muestra y la demostración.

## Datos ficticios

La carga deja la agenda de la Profesional de prueba de lunes a viernes, en línea de 09:00 a 12:00 y presencial de 14:00 a 17:00 en la «Sala de Prueba», y una muestra con estados distintos en cada vista, sin llenar ninguna lista. Los estudiantes, profesionales y practicantes de apoyo usan correos `demo.*` y no tienen acceso.

| Rol           | Qué muestra                                                                                                                                                                                                                                                                                                                       |
| ------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Estudiante    | Una solicitud aceptada con su acompañamiento activo y otra esperando su respuesta; atenciones realizada con seguimiento, inasistencia con justificación por revisar, cancelada por CERETI y agendada; avisos de esos cambios; y una solicitud de privacidad resuelta.                                                             |
| Profesional   | Solicitudes recibida, en revisión, esperando información, aceptadas y cerrada sin acompañamiento; acompañamientos activos, en pausa y cerrado; una agenda de ocho atenciones en las tres semanas alrededor de la carga, una de ellas realizada sin seguimiento; y un Practicante por habilitar.                                   |
| Practicante   | Dos acompañamientos asignados, uno activo con atenciones y dos seguimientos en su historial, y otro en pausa.                                                                                                                                                                                                                                                         |
| Administrador | El Practicante por habilitar, la «Sala de Apoyo» y la «Sala en Reparación» inactiva, solicitudes de privacidad recibida, en revisión y resuelta, y, solo con `TEST_SEEDS_ENABLED=true`, ocho semanas de historia para los reportes, con grupos que se muestran y otros que se suprimen. La historia es de un profesional de apoyo, así no aparece en la agenda de prueba. |

Las fechas se calculan desde el día de la carga: las atenciones pasadas caen en las tres semanas anteriores y las futuras en los días hábiles siguientes, así que conviene cargar en la semana de la demostración. Con la historia cargada, elige para los reportes un periodo que cubra las últimas ocho semanas. La muestra se escribe una sola vez por deployment; repetir la carga no la duplica ni corre sus fechas. La excepción es el historial de seguimiento del Practicante: en un deployment cargado antes de que existiera, repetir la carga lo suma una vez, con fechas desde ese día. Los avisos de la muestra no generan correos, tampoco el recordatorio que el barrido registra un día antes de cada atención de las cuentas `demo.*`.

Un cupo solo se ofrece si cubre cada necesidad de acceso del acompañamiento. En línea no hay apoyos declarados, así que solo son compatibles los cupos presenciales de la «Sala de Prueba», que cubre «Sala físicamente accesible», «Reducción de estímulos», «Más tiempo para comunicarme» y «Comunicación escrita». Las solicitudes de la muestra piden una de ellas. Si el Estudiante de prueba marca otra necesidad o escribe «otra condición», ese acompañamiento queda sin horarios disponibles.

## Recorrido sugerido

1. **Estudiante** (`/estudiante/solicitudes`): responde la solicitud que espera información y registra una nueva con necesidades que cubre la «Sala de Prueba», sin «otra condición». En `/estudiante/atenciones` revisa la atención realizada, la inasistencia con su justificación y la cancelada.
2. **Profesional** (`/profesional/solicitudes`): toma la solicitud nueva del Estudiante (no otra de la bandeja), la acepta y asigna al Practicante. En `/profesional/agenda` revisa la justificación pendiente y registra el seguimiento de la atención realizada; en `/profesional/practicantes` habilita al Practicante por habilitar.
3. **Estudiante** (`/estudiante/reservar`): reserva un cupo de la agenda y luego lo cambia o lo cancela desde `/estudiante/atenciones`.
4. **Practicante** (`/practicante/acompanamientos`): ve los acompañamientos asignados con la información que su rol permite.
5. **Administrador** (`/administrador/cuentas`, `/administrador/espacios`, `/administrador/privacidad` y `/administrador/reportes`): revisa las cuentas, los espacios, las solicitudes de privacidad y los reportes, sin acceso al detalle de los acompañamientos; si edita un espacio, que sea una sala de la muestra.

Para mostrar dos roles a la vez, abre cada rol en su propia pestaña: con `VITE_DEMO_LOGIN=true`, cada pestaña guarda su propia sesión y una no reemplaza a la otra. Al cerrar una pestaña, hay que volver a iniciar sesión en ella.

## Activar

Usa el archivo `$HOME\ceretime-prod.env` de [Convex de producción en Kubero](convex-kubero.md):

```powershell
bunx convex env set DEMO_LOGIN_ENABLED true --env-file $HOME\ceretime-prod.env
```

Define quiénes harán la demo, con sus correos `@alu.uct.cl` separados por comas:

```powershell
bunx convex env set DEMO_ALLOWED_EMAILS "nombre.apellido@alu.uct.cl,otra.persona@alu.uct.cl" --env-file $HOME\ceretime-prod.env
```

Con el código de esta función ya desplegado, crea las cuentas y los datos. El resultado indica si escribió la agenda base (`datasetLoaded`) y la muestra (`showcaseLoaded`). Repetirlo no duplica nada, rehabilita los perfiles de prueba y corrige las necesidades de la «Sala de Prueba» y de las solicitudes de apoyo de una carga anterior. En un deployment que ya tenía la carga anterior, la repetición agrega solo la muestra.

```powershell
bunx convex run operations/demoAccess:load --env-file $HOME\ceretime-prod.env
```

Por último, en GitHub → Settings → Secrets and variables → Actions → Variables, crea `VITE_DEMO_LOGIN` con el valor `true` y vuelve a ejecutar el job `Desplegar Production en Kubero` del último run de `CI` en `main`, para que cada pestaña tenga su propia sesión. Sin ese paso, el acceso de prueba funciona, pero las pestañas comparten una sola sesión.

Si el deployment tiene configurado el remitente de correo, define `EMAIL_ALLOWED_RECIPIENTS` con una dirección del equipo mientras dure la demostración: así ningún aviso sale a los correos ficticios `demo.*`.

## Desactivar

Al terminar la evaluación, retira las dos variables: los botones y la entrada directa desaparecen de inmediato.

```powershell
bunx convex env remove DEMO_LOGIN_ENABLED --env-file $HOME\ceretime-prod.env
```

```powershell
bunx convex env remove DEMO_ALLOWED_EMAILS --env-file $HOME\ceretime-prod.env
```

Una sesión ya abierta sigue vigente hasta expirar, así que deshabilita también los perfiles de prueba; desde ese momento el backend trata esas sesiones como no autenticadas. Los datos ficticios quedan en la base.

```powershell
bunx convex run operations/demoAccess:disable --env-file $HOME\ceretime-prod.env
```

Después borra la variable `VITE_DEMO_LOGIN` de GitHub y vuelve a construir la imagen Web, para que las pestañas vuelvan a compartir la sesión.
