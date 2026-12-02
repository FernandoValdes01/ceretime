# Cuentas y gestión de practicantes — TI2-137 y TI2-140

Fuente: `CONTEXT.md` (Administrador sin acceso irrestricto, Practicante con asignación explícita), matriz de `convex/domain/authorization/permissions-matrix.md` y habilitación de `convex/domain/accounts/enablement.md`. Superficie pública bajo `api.presentation.accounts.*` y `api.presentation.accompaniments.*`; todo opera con datos ficticios.

## Queries públicas

| Operación | Argumentos | Devuelve | Quién | Denegación |
| --- | --- | --- | --- | --- |
| `presentation/accounts.listAccounts` | `role` (`professional` o `admin`), `paginationOpts` (`numItems` entero entre 1 y 100) | Página de cuentas del `role` pedido con detalle mínimo | Administrador vigente | `unauthorized`, sin revelar existencia; `numItems` fuera de rango falla con error de regla |
| `presentation/accounts.getAccount` | `userId` | Detalle mínimo de la cuenta | Administrador vigente, solo personal | `unauthorized`; el `_id` de estudiante o practicante se deniega igual que uno inexistente |
| `presentation/accounts.listAccountEnablements` | `userId`, `paginationOpts` (`numItems` entero entre 1 y 100) | Página del historial de habilitaciones y revocaciones (TI4-84) | Administrador vigente, solo personal | `unauthorized`, igual que `getAccount` |

## Actions públicas

| Operación | Argumentos | Devuelve | Quién | Denegación |
| --- | --- | --- | --- | --- |
| `presentation/accounts.enableAccount` | `userId` | `{ userId }` habilitado | Administrador vigente, objetivo profesional o administrador de personal, pendiente o revocado | `unauthorized` sin permiso o con objetivo inexistente o fuera de esta vía; `conflict` con tránsito inválido |
| `presentation/accounts.revokeAccount` | `userId`, `reason?` (hasta 500 caracteres) | `{ userId }` revocado | Administrador vigente, objetivo profesional o administrador habilitado | `unauthorized` sin permiso o con objetivo inexistente o fuera de esta vía; `account_fields_invalid` con un motivo de más de 500 caracteres; `conflict` con tránsito inválido o auto-revocación |

Desde TI2-190, `enableAccount` y `revokeAccount` se publican como `action` para persistir los rechazos (`denied`) en `appointmentAuditEvents` antes de responder `unauthorized`; Web y Mobile las invocan con `useAction` y `client.action`.

## Detalle mínimo y resultados

El listado y el detalle entregan `_id`, `email`, `fullName`, `role`, `institutionalStatus`, `accountStatus` y la auditoría (`enabledBy`, `enabledAt`, `revokedBy`, `revokedAt`); nunca `tokenIdentifier`, acompañamientos, necesidades de acceso ni notas internas. La página conserva la forma de `paginate`: `{ page, isDone, continueCursor }`.

```json
{
  "_id": "j97abc...",
  "email": "pro@uct.cl",
  "fullName": "Profesional Ficticio",
  "role": "professional",
  "institutionalStatus": "enabled",
  "accountStatus": "active",
  "enabledBy": "j97def...",
  "enabledAt": 1762700000000
}
```

Una cuenta pendiente aún no trae auditoría; una revocada conserva la habilitación y suma la revocación (`revokedBy`, `revokedAt`); una rehabilitada vuelve a `enabled` y conserva ambas auditorías. El estado vigente lo decide `institutionalStatus`, nunca la comparación de fechas.

## Historial de habilitaciones (TI4-84)

Hasta TI4-84 la fila de `users` guardaba solo los últimos `enabledBy`, `enabledAt`, `revokedBy` y `revokedAt`, y las acciones de un Administrador anterior dejaban de ser consultables. Desde TI4-84 la tabla `accountEnablements` (`HABILITACIONES_CUENTA` del MER) guarda un evento por habilitación: cada habilitación agrega uno con el rol, el actor y la fecha, y la revocación siguiente lo cierra con su actor, su fecha y el motivo, si lo hay. `users` sigue guardando el último estado, así que `getAccount` y `listAccounts` no cambian.

Todas las vías de escritura dejan su evento: `enableAccount`, `revokeAccount`, `enableIntern`, `enableTestProfessional`, la habilitación automática del Estudiante en su primer ingreso y el arranque administrativo. Las dos últimas no tienen actor, así que su evento no trae `enabledBy`. La corrección del Estudiante creado en el primer ingreso (TI2-182) cierra su evento sin actor y con el motivo «Corrección del rol creado en el primer ingreso.».

`listAccountEnablements` entrega los eventos del más reciente al más antiguo, con `_id`, `role`, `enabledAt`, y si los hay `enabledBy`, `enabledByName`, `revokedAt`, `revokedBy`, `revokedByName` y `revocationReason`. Los nombres se entregan para que la Web no tenga que buscarlos. La página conserva la forma de `paginate`.

```json
{
  "_id": "k57abc...",
  "role": "professional",
  "enabledAt": 1762700000000,
  "enabledBy": "j97def...",
  "enabledByName": "Administradora Ficticia",
  "revokedAt": 1762900000000,
  "revokedBy": "j97def...",
  "revokedByName": "Administradora Ficticia",
  "revocationReason": "Término del convenio ficticio"
}
```

`revokeAccount` acepta `reason?`. Se recorta y uno vacío no cuenta como motivo; uno de más de 500 caracteres responde `account_fields_invalid` sin escribir, con el mensaje en español.

Las cuentas anteriores a TI4-84 no tienen eventos hasta que se ejecuta la migración interna `internal.operations.migrations.seedAccountEnablements`, que siembra uno por cuenta a partir de los campos de `users` sin inventar actor ni fecha. Si antes de la migración se habilita, revoca o corrige una de esas cuentas, la escritura siembra primero ese mismo evento con `seedLegacyEnablementEvent`, así no se pierden la habilitación anterior ni el motivo de la revocación. Las habilitaciones y revocaciones anteriores a la última ya no están guardadas en ninguna fila y no se recuperan.

## Permisos y datos por rol

Solo el Administrador con cuenta habilitada y vigente lista, lee, habilita y revoca cuentas de personal. Estudiante, Profesional y Practicante solo ven su perfil propio mediante `presentation/session.getMyProfile` y reciben `unauthorized` en esta superficie. Tener correo institucional no concede acceso: sin perfil vinculado y vigente la respuesta es denegación. Habilitar exige correo de personal en ambos roles; revocar no revisa el dominio: cortar el acceso siempre está permitido. Administrar no concede acompañamientos ni notas: el Administrador sigue denegado en `accompaniment:read` e `internalNote:read`. La gestión de Practicantes corresponde al Profesional y se resuelve en TI2-140.

Desde TI2-152, retirar al último profesional que gestiona un acompañamiento activo o en pausa responde `conflict`, y un acompañamiento cerrado no admite conceder ni modificar accesos. Desde TI2-165, la asignación de un profesional de personal no lleva vigencia acordada (`assignment_fields_invalid`). El detalle está en `docs/contratos-sprint-3/seguimiento.md`.

Revocar a un Profesional no reasigna sus acompañamientos ni atenciones: las filas se conservan y dejan de autorizar en la petición siguiente porque cada lectura vuelve a exigir el perfil vigente. La reasignación queda fuera de alcance de TI2-137 y pendiente de coordinar con la administración web (TI2-169).

## Errores

Los errores usan el contrato común de TI2-88 (`ConvexError({ code, message })`): los clientes distinguen por `error.data.code`, nunca por el texto. `unauthorized` (`No autorizado`) responde ante falta de identidad, perfil o vigencia, rol ajeno u objetivo inexistente o fuera de esta vía. `conflict` explica un tránsito inválido a un llamante autorizado: cuenta ya habilitada, cuenta no habilitada, objetivo sin correo de personal, cuenta no vigente, auto-revocación, rol distinto o fila duplicada. `assignment_fields_invalid` (TI2-140) explica una vigencia incoherente con el detalle en español. El `numItems` fuera de 1–100 no es un problema de permiso: falla con error de regla en español antes de leer. Las validaciones de tipo de argumentos fallan con error de validador de Convex, sin detalles sensibles.

```json
{ "code": "unauthorized", "message": "No autorizado" }
```

## Ejemplos para Web y Mobile

```ts
import { useAction, usePaginatedQuery } from "convex/react";
import { api } from "./_generated/api";

const { results, status, loadMore } = usePaginatedQuery(
  api.presentation.accounts.listAccounts,
  { role: "professional" },
  { initialNumItems: 20 },
);

const enableAccount = useAction(api.presentation.accounts.enableAccount);
const { userId } = await enableAccount({ userId: targetId });

const revokeAccount = useAction(api.presentation.accounts.revokeAccount);
await revokeAccount({ userId: targetId });
```

```ts
import { ConvexError } from "convex/values";

try {
  await enableAccount({ userId: targetId });
} catch (error) {
  if (error instanceof ConvexError && error.data.code === "conflict") {
    muestraMensaje(error.data.message);
  }
}
```

## Perfil propio en el primer ingreso — TI2-182

| Operación | Argumentos | Devuelve | Quién | Denegación |
| --- | --- | --- | --- | --- |
| `presentation/session.ensureMyProfile` | — | `{ fullName, email, role, institutionalStatus, accountStatus }`, igual que `getMyProfile` | Titular con sesión institucional | `No autorizado` sin identidad, con correo no institucional o con un correo que ya figura en otro perfil |

Iniciar sesión con Google solo crea el usuario de Better Auth; sin una fila en `users` vinculada por `tokenIdentifier`, cada consulta guardada deniega. Web y Mobile llaman `ensureMyProfile` tras iniciar sesión cuando `getSessionWithRole` no trae rol. Siguiendo el ADR 0002, una cuenta `@alu.uct.cl` nace como Estudiante habilitado y vigente (`enabledAt` sin `enabledBy`) y una cuenta `@uct.cl` nace como Profesional pendiente, que el Administrador habilita con `enableAccount`. Si el perfil ya existe se devuelve sin cambios: repetir la llamada nunca habilita, rehabilita ni cambia el rol, y una cuenta revocada sigue revocada. Un correo que ya figura en otro perfil no se vincula ni se duplica, porque el correo no prueba que sea la misma persona que registró el operador. Practicantes y cuentas de prueba siguen naciendo por la vía del operador, porque su rol no se deduce del dominio del correo: si su titular ingresa antes, su perfil nace como Estudiante. El operador lo corrige con `internal.operations.accounts.reclassifyFirstLoginStudent({ userId, role })`, donde `role` es `intern` o `professional` (cuenta de prueba, porque el correo es `@alu.uct.cl`). Lo deja pendiente con ese rol y sin `enabledAt`, para que luego lo habilite el profesional o el Administrador con `enableIntern` o `enableTestProfessional`. La corrección falla sin escribir si el perfil no es Estudiante, no tiene correo `@alu.uct.cl` o ya tiene solicitudes o acompañamientos.

```ts
const ensureMyProfile = useMutation(api.presentation.session.ensureMyProfile);
const profile = await ensureMyProfile();
```

## Inicio de sesión desde la app móvil — TI2-182

Better Auth confía en el esquema `ceretime://` (`scheme` de `apps/mobile/app.json`) en todos los deployments, y el plugin `expo()` devuelve la sesión a la app. Tras el callback de Google, si la redirección apunta a un esquema que no es `http(s)`, el backend agrega la cookie de sesión al enlace: la app recibe `ceretime://…?cookie=…` y la guarda. Android no verifica qué app es dueña de un esquema propio, así que otra app instalada que declare `ceretime://` podría recibir ese enlace con la sesión. El ingreso por la Web no cambia: el plugin solo actúa cuando se redirige a esquemas que no son `http(s)` o con el encabezado `expo-origin` sin `Origin`.

## Habilitación por el profesional — TI2-140

| Operación | Argumentos | Devuelve | Quién | Denegación |
| --- | --- | --- | --- | --- |
| `presentation/accounts.enableIntern` | `userId` | `{ userId }` habilitado | Profesional de personal vigente o Administrador vigente, objetivo practicante pendiente | `unauthorized` sin permiso de personal, con cuenta de prueba como llamante u objetivo inexistente o fuera de esta vía; `conflict` con tránsito inválido (ya habilitada, sin correo institucional, no vigente o no pendiente) |
| `presentation/accounts.enableTestProfessional` | `userId` | `{ userId }` habilitado | Profesional de personal vigente o Administrador vigente, objetivo profesional `@alu.uct.cl` pendiente o deshabilitado | `unauthorized` sin permiso, con cuenta de prueba como llamante u objetivo inexistente o fuera de esta vía; `conflict` con tránsito inválido (ya habilitada, sin correo `@alu.uct.cl`, no vigente o no pendiente) |

## Gestión de accesos por acompañamiento — TI2-140

| Operación | Argumentos | Devuelve | Quién | Denegación |
| --- | --- | --- | --- | --- |
| `presentation/accompaniments.assignAccompanimentAccess` | `accompanimentId`, `userId`, `assignedRole` (`professional` o `intern`), `validFrom?`, `validUntil?` | `Id<"accompanimentAssignments">` | Profesional de personal autorizado sobre el mismo acompañamiento, objetivo habilitado y vigente | `unauthorized` genérico sin permiso de personal, identidad, vigencia, alcance o existencia; `conflict` ante rol distinto o fila duplicada; `assignment_fields_invalid` ante vigencia incoherente (`validFrom` posterior a `validUntil` o instante inválido) |
| `presentation/accompaniments.updateAccompanimentAccess` | `accompanimentId`, `userId`, `assignedRole`, `validFrom?` (`number` o `null`), `validUntil?` (`number` o `null`) | `Id<"accompanimentAssignments">` | Profesional de personal autorizado sobre el mismo acompañamiento | `unauthorized` genérico ante permiso de personal, alcance, existencia o fila inactiva; `conflict` ante rol distinto; `assignment_fields_invalid` ante ventana incoherente; `null` quita el extremo y omitido conserva el valor actual |
| `presentation/accompaniments.revokeAccompanimentAccess` | `accompanimentId`, `userId`, `assignedRole` | `number` revocadas o `null` si ya estaba sin acceso | Profesional de personal autorizado sobre el mismo acompañamiento (practicante y cuenta de prueba) | `unauthorized` genérico ante permiso de personal, alcance o existencia; `conflict` ante rol distinto o filas sin revocar; idempotente ante fila ya revocada |
| `presentation/accompaniments.revokeAllInternAccess` | `userId` | `{revokedCount}`: acompañamientos donde se retiró el acceso | Profesional de personal; retira solo en los acompañamientos donde tiene asignación profesional activa | `unauthorized` genérico sin permiso de personal o con un usuario inexistente; `conflict` si el usuario no es practicante o tiene más de 200 filas activas; idempotente: sin accesos que retirar responde `{revokedCount: 0}` |

## Alcance, vigencia y cuenta de prueba — TI2-140

La lectura exige cuenta habilitada (`institutionalStatus === "enabled"`) y vigente (`accountStatus === "active"`) más asignación activa y vigente sobre el acompañamiento; una cuenta habilitada sin asignación sigue sin leer, una asignación revocada deja de autorizar en la petición siguiente aunque se conserve el enlace y una ventana vencida o futura tampoco autoriza.

Solo el profesional de personal con cuenta habilitada y vigente habilita, concede, modifica o retira: la cuenta de prueba jamás habilita ni concede, aunque tenga asignación vigente, y tampoco opera solicitudes (toma, aceptación, respuesta o cierre). La concesión a practicante exige llamante autorizado sobre el mismo acompañamiento y objetivo practicante habilitado y vigente; la concesión a cuenta de prueba (`professional` con correo `@alu.uct.cl`) exige lo mismo y queda limitada a esos acompañamientos explícitos y auditados (`grantedBy`, `grantedAt`, `revokedBy`, `revokedAt`). La vía interna entre profesionales de personal sigue en arranque; la vía pública exige alcance en todos los casos.

La vigencia acordada (`validFrom`/`validUntil`) es opcional, solo para Practicantes y cuentas de prueba (TI2-165), y se aplica en la lectura junto a `status`: al conceder y modificar se comprueba su coherencia (`validFrom` no posterior a `validUntil` y con instantes finitos y no negativos) y la modificación no cambia `status` ni el historial de concesión; el retiro cierra todas las filas activas de la combinación para no dejar acceso tras informar éxito. Como el paso del tiempo no invalida la caché de consultas suscritas, la vía pública programa el vencimiento a través del puerto `AssignmentScheduler` del caso de uso (`ctx.scheduler.runAt`); desde TI4-84 deja la fila `expired` con `expiredAt` y sin actor, distinta de una revocación, que queda `revoked` con `revokedBy` y `revokedAt`. El comienzo no se programa y la ventana acordada se conserva intacta en la fila para lecturas nuevas. El filtro de lectura queda como defensa y la guarda idempotente ignora programaciones obsoletas (ventana cambiada, quitada o fila ya revocada o vencida). Solo `active` autoriza: una asignación `expired` no da acceso al detalle ni al listado.

Hasta TI4-84 el vencimiento quedaba como `revoked` sin `revokedBy`. La migración interna `internal.operations.migrations.reclassifyExpiredAssignments`, que ejecuta un Administrador vigente por páginas, pasa a `expired` las filas `revoked` sin `revokedBy` cuya `validUntil` ya pasó, y mueve `revokedAt` a `expiredAt` sin inventar actor. Una fila revocada sin actor y sin ventana vencida no se toca. Conceder o modificar con vencimiento sin programador es un error interno, nunca un rechazo al cliente.

El practicante asignado lee la vista minimizada (`_id`, `status`, `objective`, `view`) y no escribe ni ve notas internas: asignar, modificar o revocar por su parte responde `unauthorized` y `getInternalNotes` también. La cuenta de prueba lee vista completa solo en lo asignado y vigente, sin acceso general por dominio institucional.

## Gestión desde la Web del Profesional — TI2-170

| Operación | Argumentos | Devuelve | Quién | Denegación |
| --- | --- | --- | --- | --- |
| `presentation/accounts.listInternAccounts` | `paginationOpts` (`numItems` entero entre 1 y 100) | Página de cuentas practicantes con detalle mínimo | Profesional de personal vigente o Administrador vigente | `unauthorized` sin permiso; `numItems` fuera de rango falla con error de regla |
| `presentation/accompaniments.listAccompanimentInterns` | `accompanimentId` | `{assigned, assignable, assignableComplete}` | Profesional de personal, habilitado y vigente, con asignación profesional activa sobre ese acompañamiento | `unauthorized` sin ese permiso, sin revelar si el acompañamiento existe; `conflict` si el acompañamiento supera las 200 asignaciones leídas |

- `assigned`: practicantes con fila activa, cada uno con `userId`, `fullName`, `assignedAt?`, `validFrom?` y `validUntil?`, ordenados por nombre. Incluye filas programadas y vencidas: la Web muestra cada una con su estado (vigente, programada o vencida) a partir de su ventana y se gestionan igual (modificar, retirar); la lectura efectiva sigue exigiendo ventana vigente.
- `assignable`: los practicantes habilitados y vigentes que todavía no tienen fila activa, con `userId` y `fullName`, ordenados por nombre. Una fila programada o vencida excluye a su practicante para no ofrecer un alta duplicada que el Backend rechazaría. No incluye cuentas de prueba ni cuentas inhabilitadas.
- `assignableComplete`: `false` si había más de 100 perfiles practicantes y la lista de asignables no los revisó todos.
- No entrega correo ni estado de las cuentas.

La Web del Profesional habilita con `enableIntern`, asigna con `assignAccompanimentAccess` (`assignedRole: "intern"` con `validFrom?`/`validUntil?` opcionales), modifica la vigencia con `updateAccompanimentAccess` (`null` quita el extremo) y retira con `revokeAccompanimentAccess`. Las fechas civiles se convierten en la zona de la agenda: el inicio es la medianoche del día elegido en Santiago y el fin, el último instante de ese día. Un acompañamiento cerrado no admite conceder ni modificar (`conflict`); retirar sigue permitido. Quien se retira pierde el acceso en la consulta siguiente aunque conserve el enlace: la vista del practicante reemplaza el contenido por el aviso de acceso denegado (TI2-116).

Desde `/profesional/practicantes`, el Profesional retira de una vez todos los accesos de un practicante con `revokeAllInternAccess` (RF-39), previa confirmación. La operación recorre las asignaciones activas de Practicante, incluidas las programadas, y revoca con la misma regla que el retiro por acompañamiento solo las de los acompañamientos donde quien llama tiene asignación profesional activa; las que concedió otro profesional sobre sus propios acompañamientos se conservan. Cada acompañamiento retirado queda auditado como `assignment:revoked` con el instante del servidor.

## Ejemplos TI2-140 para Web

```ts
import { useAction } from "convex/react";
import { api } from "./_generated/api";

const enableIntern = useAction(api.presentation.accounts.enableIntern);
await enableIntern({ userId: internId });

const enableTestProfessional = useAction(api.presentation.accounts.enableTestProfessional);
await enableTestProfessional({ userId: testProfessionalId });

const assignAccess = useAction(api.presentation.accompaniments.assignAccompanimentAccess);
await assignAccess({ accompanimentId, userId: internId, assignedRole: "intern", validFrom: 1762700000000, validUntil: 1765300000000 });

const updateAccess = useAction(api.presentation.accompaniments.updateAccompanimentAccess);
await updateAccess({ accompanimentId, userId: internId, assignedRole: "intern", validUntil: null });

const revokeAccess = useAction(api.presentation.accompaniments.revokeAccompanimentAccess);
await revokeAccess({ accompanimentId, userId: internId, assignedRole: "intern" });
```
