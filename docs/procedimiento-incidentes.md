---
created: 2026-11-30T00:00
updated: 2026-11-30T00:00
---

# Procedimiento de prueba ante incidentes de seguridad

Este documento fija qué hace el equipo cuando sospecha que datos de CereTime se vieron expuestos, alterados o perdidos. Es un procedimiento de prueba para el prototipo con datos ficticios: no es una política aprobada por la UCT, no reemplaza la revisión jurídica y no habilita el uso con datos reales. Se ensayó en TI2-180; la evidencia está en [Evidencia de seguridad del Sprint 3](evidence/seguridad-sprint-3.md) y el análisis legal en [Aplicación de la Ley 21.719](producto/ley-21719.md). La conservación de datos y su eliminación o anonimización manual están en [Conservación de datos](privacidad-conservacion.md).

## Roles

- **Quien detecta:** cualquier integrante del equipo, del personal de CERETI o un estudiante que informe algo extraño. Avisa de inmediato al contacto designado y no investiga por su cuenta en producción.
- **Contacto designado:** la persona de TI2 responsable del deployment de producción (Convex en Kubero). Coordina la contención, decide si se restaura y lleva el registro. Su correo vive en los canales del equipo, no en el repositorio.
- **Responsable del tratamiento:** la UCT. Decide las comunicaciones a la Agencia de Protección de Datos Personales y a los titulares. Mientras la UCT no designe responsables, canales y tiempos, el equipo solo prepara la información y no comunica nada por su cuenta.

## Pasos

### 1. Detectar

Fuentes con las que cuenta hoy el prototipo:

- Un aviso de una persona (estudiante, profesional o integrante del equipo).
- Los registros de Convex (`bunx convex logs`) y del panel de Kubero.
- La bitácora de auditoría (`appointmentAuditEvents`), que desde TI2-176 registra cambios de agenda, accesos a acompañamientos, solicitudes, seguimiento y notas internas, exportaciones y rechazos. El Administrador la consulta con `presentation/audit:listAuditEvents` (vista de auditoría de la Web).
- Otros registros: `accountEnablements` para habilitaciones y revocaciones de cuentas, y las filas de `accompanimentAssignments` y `requestAssignments` con quién concedió o retiró cada acceso y cuándo.

Al detectar, anotar la hora, quién avisó, qué se observó y qué cuentas o acompañamientos parecen afectados, sin copiar datos personales al registro.

### 2. Contener

Cortar el acceso con las vías que ya existen, de la más acotada a la más amplia:

| Situación | Acción | Quién | Vía |
| --- | --- | --- | --- |
| Un Practicante, una cuenta de prueba u otro profesional no debe seguir viendo un acompañamiento | Retirar la asignación | Profesional autorizado sobre ese acompañamiento | `presentation/accompaniments:revokeAccompanimentAccess` (Web del profesional) |
| Una cuenta de Profesional o Administrador está comprometida | Revocar la cuenta, con motivo | Administrador vigente | `presentation/accounts:revokeAccount` (Web del administrador) |
| Las cuentas del acceso de prueba siguen activas | Deshabilitar esas cuentas | Contacto designado | `operations/demoAccess:disable` (ver `docs/operaciones/acceso-de-prueba.md`) |
| Se filtró un secreto (`BETTER_AUTH_SECRET`, credenciales de Google, tokens de CI) | Cambiar el secreto en Kubero, Google Cloud o GitHub y volver a desplegar | Contacto designado | Paneles de cada servicio |
| Se filtró la clave de administrador de Convex (`CONVEX_SELF_HOSTED_ADMIN_KEY`, que empieza con el nombre de la instancia, `ceretime-prod`) | Cambiar `INSTANCE_SECRET` en Kubero, reiniciar `ceretime-convex`, generar una clave nueva con ese secreto y reemplazarla en el secret `CONVEX_SELF_HOSTED_ADMIN_KEY` de GitHub y en el `ceretime-prod.env` de quien opere | Contacto designado | Panel de Kubero, `generate_key` (ver `docs/operaciones/convex-kubero.md`) y secrets de GitHub |
| Hay que detener todo el servicio | Escalar a 0 la app de Convex en Kubero | Contacto designado | Panel de Kubero |

Rotar `BETTER_AUTH_SECRET` cierra todas las sesiones y deja inservibles los tokens de Calendar guardados: cada persona debe volver a iniciar sesión y a vincular Calendar.

La clave de administrador de Convex no se revoca por separado: todas las claves se derivan de `INSTANCE_SECRET`, así que generar otra con el mismo secreto no invalida la filtrada, que sigue dando acceso total al backend, incluido `convex export`. Solo cambiar `INSTANCE_SECRET` la invalida. Hasta reemplazar el secret de GitHub, el siguiente despliegue falla. Este cambio no se ensayó en TI2-180.

### 3. Recuperar

1. Exportar el estado actual antes de tocar nada (`bunx convex export`), cifrado como se indica abajo, para conservar la evidencia.
2. Si hubo datos alterados o borrados, restaurar el último respaldo sano. La restauración se prueba primero en un entorno aislado, como en el ensayo de TI2-180, y solo después se aplica en producción con `bunx convex import --replace-all`.
3. Comprobar conteos por tabla, relaciones entre documentos y que las guardias de permisos siguen negando.
4. Rehabilitar o reasignar solo los accesos que corresponda, con su propio registro.

**Respaldos:** el zip de `bunx convex export` sale sin cifrar e incluye las sesiones y cuentas de Better Auth, así que es tan sensible como la base. Se cifra apenas se descarga (por ejemplo, `openssl enc -aes-256-cbc -pbkdf2 -iter 600000 -salt`), con la clave guardada en un lugar distinto del archivo. `BETTER_AUTH_SECRET` y las demás variables de entorno no viajan en el respaldo y se guardan aparte en un gestor de secretos.

### 4. Registrar

Cada incidente deja un registro con: identificador, fecha y hora de detección, quién avisó, descripción sin datos personales, cuentas y tablas afectadas (por identificador interno), acciones de contención y recuperación con su hora y responsable, evaluación de riesgo, comunicaciones hechas y pendientes, y lecciones. El registro se guarda fuera del repositorio público, en el espacio del equipo que la UCT defina.

### 5. Evaluar el riesgo

Para decidir las comunicaciones, el contacto designado prepara para el responsable del tratamiento:

- Qué datos se vieron comprometidos y si incluyen datos sensibles (necesidades de acceso, información de discapacidad, notas internas).
- Cuántas personas están afectadas y si se pueden identificar.
- Si los datos se expusieron, se alteraron o se perdieron, y si la exposición sigue activa.
- Qué medidas ya se aplicaron y qué riesgo queda para las personas.

### 6. Avisar

| Destinatario | Cuándo | Quién decide | Estado |
| --- | --- | --- | --- |
| Contacto designado | Siempre, apenas se detecta | Quien detecta | Ensayado en TI2-180 |
| Responsable del tratamiento (UCT) | Siempre que haya datos personales involucrados | Contacto designado | Canal pendiente de designación por la UCT |
| Agencia de Protección de Datos Personales | Cuando la vulneración presenta un riesgo razonable para los derechos de los titulares, sin dilaciones indebidas | Responsable del tratamiento | Texto, canal y plazos pendientes de validación jurídica |
| Titulares afectados | Cuando la vulneración afecta datos sensibles u otras situaciones que la Agencia o la ley determinen | Responsable del tratamiento | Texto pendiente de validación jurídica |

Los avisos externos siguen la regla del proyecto: no revelan datos de la cita ni que la persona sea usuaria del centro más allá de lo necesario para que pueda protegerse.

## Lo ensayado y lo que falta

Ensayado en TI2-180, con datos ficticios y en un entorno aislado: restaurar un respaldo cifrado, y detectar, contener, recuperar y registrar el retiro de acceso de un Practicante, y avisar al contacto designado, que confirmó la recepción. No se enviaron avisos a la Agencia ni a titulares.

Falta, y no lo decide el equipo:

- Que la UCT designe responsable, canales, evaluación de riesgo, textos y tiempos de respuesta.
- Validar jurídicamente los criterios de comunicación a la Agencia y a los titulares.

Falta en el sistema, como hallazgos del ensayo:

- La bitácora registra los accesos que abre la Web (`recordSensitiveAccess`) y, en el servidor, las lecturas de notas internas. Una sesión comprometida que llame directo a `getAccompaniment` o `getRequest` por la API no deja registro, así que no se puede saber todo lo que consultó.
- No hay una vía para cerrar las sesiones de una cuenta concreta; la única forma de cortar todas es rotar `BETTER_AUTH_SECRET`.
- La cuenta de un Practicante no se puede revocar con `revokeAccount`: la contención se hace retirando cada asignación.
- Los respaldos no son automáticos.
