# Acceso de prueba para la evaluación

El acceso de prueba permite mostrar los cuatro roles en `https://ceretime.inf.uct.cl` sin cambiar roles a mano en Convex. Mientras está activo, la pantalla de acceso suma el bloque «Acceso de prueba»: se escribe el código de acceso y cada botón entra con la cuenta ficticia de un rol. El inicio con Google institucional no cambia.

Las restricciones de acceso son las finales. Cada cuenta de prueba es un perfil normal con su rol, y cada función del backend sigue autorizando por ese rol: el Practicante no ve lo que no tiene asignado, el Administrador no lee el detalle de los acompañamientos y el Estudiante solo ve lo suyo.

## Cuentas

| Rol           | Correo                        |
| ------------- | ----------------------------- |
| Estudiante    | `demo.estudiante@alu.uct.cl`  |
| Profesional   | `demo.profesional@uct.cl`     |
| Practicante   | `demo.practicante@alu.uct.cl` |
| Administrador | `demo.administrador@uct.cl`   |

Ninguna tiene contraseña propia: las cuatro comparten un único código de acceso (`DEMO_LOGIN_CODE`), que el equipo entrega en persona a la comisión evaluadora y a TI4. Nunca va al repositorio, a Linear, a un chat público ni a una URL. Sin el código correcto la entrada responde 401 y no abre sesión. La entrada directa solo abre estas cuatro cuentas, marcadas por la carga; una cuenta real con el mismo correo nunca se abre por esta vía.

## Antes de activarlo en producción

La carga crea un Administrador de prueba con permisos reales sobre las cuentas de personal del deployment: puede habilitar y revocar cuentas profesionales y administrativas. Cualquiera con el código puede hacerlo mientras el acceso esté activo: deja el acceso activo solo el tiempo necesario y revisa las cuentas de personal al desactivarlo. Además, `ensureBootstrapAdmin` solo crea el primer Administrador cuando no existe ninguno, así que después de la carga rechazará el arranque del Administrador real. Si el equipo necesita ese arranque en producción, hazlo antes de cargar el acceso de prueba.

## Datos ficticios

La carga deja la agenda de la Profesional de prueba de lunes a viernes, en línea de 09:00 a 12:00 y presencial de 14:00 a 17:00 en la «Sala de Prueba». También crea dos estudiantes de apoyo sin acceso: uno con una solicitud recibida y otro con un acompañamiento aceptado y asignado al Practicante de prueba. La cuenta del Estudiante de prueba parte vacía para hacer su recorrido desde cero.

## Recorrido sugerido

1. **Estudiante** (`/estudiante/solicitudes`): registra una solicitud de apoyo.
2. **Profesional** (`/profesional/solicitudes`): toma esa solicitud, la acepta y asigna al Practicante; en `/profesional/agenda` y `/profesional/disponibilidad` revisa su agenda.
3. **Estudiante** (`/estudiante/reservar`): reserva un cupo de la agenda y luego lo cambia o lo cancela desde `/estudiante/atenciones`.
4. **Practicante** (`/practicante/acompanamientos`): ve los acompañamientos asignados con la información que su rol permite.
5. **Administrador** (`/administrador/cuentas` y `/administrador/espacios`): revisa las cuentas y los espacios, sin acceso al detalle de los acompañamientos.

Para mostrar dos roles a la vez, abre cada rol en su propia pestaña: con `VITE_DEMO_LOGIN=true`, cada pestaña guarda su propia sesión y una no reemplaza a la otra. Al cerrar una pestaña, hay que volver a iniciar sesión en ella.

## Activar

Usa el archivo `$HOME\ceretime-prod.env` de [Convex de producción en Kubero](convex-kubero.md):

```powershell
bunx convex env set DEMO_LOGIN_ENABLED true --env-file $HOME\ceretime-prod.env
```

Define el código de acceso en la misma terminal. `Read-Host` lo pide sin escribirlo en el comando; elige uno largo y difícil de adivinar:

```powershell
bunx convex env set DEMO_LOGIN_CODE (Read-Host "Código de acceso") --env-file $HOME\ceretime-prod.env
```

Con el código de esta función ya desplegado, crea las cuentas y los datos. Repetirlo no duplica nada y rehabilita los perfiles de prueba.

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
bunx convex env remove DEMO_LOGIN_CODE --env-file $HOME\ceretime-prod.env
```

Una sesión ya abierta sigue vigente hasta expirar, así que deshabilita también los perfiles de prueba; desde ese momento el backend trata esas sesiones como no autenticadas. Los datos ficticios quedan en la base.

```powershell
bunx convex run operations/demoAccess:disable --env-file $HOME\ceretime-prod.env
```

Después borra la variable `VITE_DEMO_LOGIN` de GitHub y vuelve a construir la imagen Web, para que las pestañas vuelvan a compartir la sesión.
