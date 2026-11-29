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

Las cuentas de prueba solo habilitan o revocan cuentas ficticias (correo `demo.*`): ante una cuenta real, el backend rechaza la operación. Fuera de las cuentas no hay ese límite: la Profesional de prueba puede leer, tomar, aceptar, pedir más información o cerrar cualquier solicitud real de la bandeja, y el Administrador de prueba puede editar o desactivar una sala real, lo que avisa a quienes tienen atenciones reales en ella. Durante la demostración, trabaja solo con la solicitud que registra el Estudiante de prueba, las que crea la carga y la «Sala de Prueba», y en un deployment con datos reales deja el acceso activo solo el tiempo necesario. Además, `ensureBootstrapAdmin` solo crea el primer Administrador cuando no existe ninguno, así que después de la carga rechazará el arranque del Administrador real. Si el equipo necesita ese arranque en producción, hazlo antes de cargar el acceso de prueba.

## Datos ficticios

La carga deja la agenda de la Profesional de prueba de lunes a viernes, en línea de 09:00 a 12:00 y presencial de 14:00 a 17:00 en la «Sala de Prueba». También crea dos estudiantes de apoyo sin acceso: uno con una solicitud recibida y otro con un acompañamiento aceptado y asignado al Practicante de prueba. La cuenta del Estudiante de prueba parte vacía para hacer su recorrido desde cero.

Un cupo solo se ofrece si cubre cada necesidad de acceso del acompañamiento. En línea no hay apoyos declarados, así que solo son compatibles los cupos presenciales de la «Sala de Prueba», que cubre «Sala físicamente accesible», «Reducción de estímulos», «Más tiempo para comunicarme» y «Comunicación escrita». Las solicitudes de apoyo piden una de ellas. Si el Estudiante de prueba marca otra necesidad o escribe «otra condición», su acompañamiento queda sin horarios disponibles.

## Recorrido sugerido

1. **Estudiante** (`/estudiante/solicitudes`): registra una solicitud de apoyo con necesidades que cubre la «Sala de Prueba», sin «otra condición».
2. **Profesional** (`/profesional/solicitudes`): toma esa solicitud (no otra de la bandeja), la acepta y asigna al Practicante; en `/profesional/agenda` y `/profesional/disponibilidad` revisa su agenda.
3. **Estudiante** (`/estudiante/reservar`): reserva un cupo de la agenda y luego lo cambia o lo cancela desde `/estudiante/atenciones`.
4. **Practicante** (`/practicante/acompanamientos`): ve los acompañamientos asignados con la información que su rol permite.
5. **Administrador** (`/administrador/cuentas` y `/administrador/espacios`): revisa las cuentas y los espacios, sin acceso al detalle de los acompañamientos; si edita un espacio, que sea la «Sala de Prueba».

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

Con el código de esta función ya desplegado, crea las cuentas y los datos. Repetirlo no duplica nada, rehabilita los perfiles de prueba y corrige las necesidades de la «Sala de Prueba» y de las solicitudes de apoyo de una carga anterior.

```powershell
bunx convex run operations/demoAccess:load --env-file $HOME\ceretime-prod.env
```

Por último, en GitHub → Settings → Secrets and variables → Actions → Variables, crea `VITE_DEMO_LOGIN` con el valor `true` y vuelve a ejecutar el workflow de la imagen Web en `main`, para que cada pestaña tenga su propia sesión. Sin ese paso, el acceso de prueba funciona, pero las pestañas comparten una sola sesión.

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
