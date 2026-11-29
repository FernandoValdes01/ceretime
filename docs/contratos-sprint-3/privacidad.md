# Contrato Sprint 3 — Solicitudes de derechos de privacidad (TI2-167)

Superficie pública versionada para que el Estudiante presente y siga sus solicitudes de derechos de privacidad, y para que el Administrador responsable las revise, resuelva, prorrogue y deje constancia del envío de la respuesta. Todo lo que Web y Mobile consumen sale de `api.presentation.privacy` y de los tipos generados en `convex/_generated`. Los derechos, estados, transiciones y plazos son los de TI2-136; la persistencia es la de TI2-151. Opera con datos ficticios y no se presenta como una política aprobada por la UCT.

## Operaciones públicas

| Operación | Argumentos | Devuelve | Quién | Denegación |
| --- | --- | --- | --- | --- |
| `presentation.privacy.submitPrivacyRequest` (mutation) | `kind`, `version: "v1"` | La solicitud propia con el acuse de recibo y el vencimiento | Estudiante con cuenta vigente | `unauthorized` sin sesión, perfil, vigencia o rol; `privacy_request_fields_invalid` por un derecho todavía no habilitado |
| `presentation.privacy.listOwnPrivacyRequests` (query) | `paginationOpts`, `version: "v1"` | Página de solicitudes propias, de la más reciente a la más antigua | Estudiante con cuenta vigente | `unauthorized` para cualquier otro rol; `conflict` con un tamaño de página no finito |
| `presentation.privacy.getPrivacyRequest` (query) | `requestId`, `version: "v1"` | La solicitud con la vista del titular o del responsable | Estudiante dueño o Administrador con cuenta vigente | `unauthorized` sin sesión, perfil o vigencia, o con una solicitud ajena o inexistente |
| `presentation.privacy.listPrivacyRequests` (query) | `paginationOpts`, `status?`, `version: "v1"` | Página de solicitudes con la vista del responsable, ordenada por vencimiento efectivo | Administrador con cuenta vigente | `unauthorized` para cualquier otro rol; `conflict` con un tamaño de página no finito |
| `presentation.privacy.startPrivacyRequestReview` (mutation) | `requestId`, `version: "v1"` | La solicitud en `in_review` | Administrador con cuenta vigente | `unauthorized` sin permiso o con una solicitud ajena o inexistente; `conflict` si no está `received` |
| `presentation.privacy.resolvePrivacyRequest` (mutation) | `requestId`, `outcome`, `reasons`, `temporaryBlockUntil?`, `version: "v1"` | La solicitud en `resolved` con la respuesta fundada | Administrador con cuenta vigente | `unauthorized` igual; `conflict` si no está `in_review`; `privacy_request_fields_invalid` con datos de la respuesta inválidos |
| `presentation.privacy.extendPrivacyRequestDeadline` (mutation) | `requestId`, `days`, `reason`, `version: "v1"` | La solicitud con la prórroga y el nuevo `dueAt` | Administrador con cuenta vigente | `unauthorized` igual; `conflict` si ya tiene prórroga, si la solicitud está cerrada o si es de bloqueo; `privacy_request_fields_invalid` con `days` fuera de 1 a 30 o un motivo vacío o largo |
| `presentation.privacy.recordPrivacyResponseDelivery` (mutation) | `requestId`, `channel`, `reference`, `version: "v1"` | La solicitud con la constancia de envío y el plazo de reclamo | Administrador con cuenta vigente | `unauthorized` igual; `conflict` si no está resuelta o ya tiene constancia; `privacy_request_fields_invalid` con una referencia vacía o de más de 200 caracteres |

No hay operaciones para eliminar solicitudes, reabrirlas ni reemplazar una respuesta. Una solicitud resuelta o retirada es terminal.

## Forma de la solicitud

La vista `own` es la del titular y no incluye identificadores de personal. La vista `review` es la del Administrador responsable y suma `requesterId`, `requesterRole` y `responsibleId?`.

| Campo | Tipo | Regla |
| --- | --- | --- |
| `id` | `Id<"privacyRequests">` | Identificador opaco de la solicitud |
| `kind` | `"access"`, `"rectification"`, `"erasure"` o `"portability"` | Los derechos habilitados en esta entrega |
| `status` | `"received"`, `"in_review"`, `"awaiting_information"`, `"resolved"` o `"withdrawn"` | Estado vigente del procedimiento |
| `channel` | `"student_app"` o `"institutional_channel"` | Canal derivado del rol; el cliente no lo envía |
| `receivedAt` | número | Instante de recepción fijado por el servidor; es el acuse de recibo |
| `receivedDate` | `"AAAA-MM-DD"` | Fecha civil de recepción en `timeZone` |
| `initialDueDate` | `"AAAA-MM-DD"` | Último día civil del plazo inicial |
| `initialDueAt` | número | Vencimiento exclusivo inicial |
| `dueAt` | número | Vencimiento exclusivo vigente, con la prórroga si existe |
| `responseRule` | `"calendar_30"` o `"business_2"` | Regla aplicada; en esta entrega siempre `"calendar_30"` |
| `timeZone` | texto | Zona IANA del cómputo, `America/Santiago` |
| `extension?` | objeto | `days`, `extendedUntilDate`, `extendedUntilAt`, `extendedAt` y `reason` |
| `statusReason?` | texto | Motivo del cambio de estado, cuando corresponde |
| `withdrawnAt?` | número | Instante del retiro, cuando existe |
| `response?` | objeto | `outcome`, `reasons`, `respondedAt` y `temporaryBlockUntil?` |
| `deliveryReceipt?` | objeto | `channel`, `sentAt`, `reference`, `agencyClaimDueDate` y `agencyClaimDueAt` |
| `effect?` | `"authorized"` o `"preserved"` | Consecuencia reconocida por el procedimiento |
| `version` | `"v1"` | Versión del contrato |
| `view` | `"own"` o `"review"` | Vista que recibió quien consulta |

`effect` solo aparece cuando hay respuesta. `authorized` acompaña una concesión total o parcial y `preserved` una denegación. La ejecución material del acceso, la rectificación, la supresión y la portabilidad sobre los datos reales sigue pendiente de decisión institucional; este contrato no la simula ni la presenta como aprobada.

## Reglas

- Versión del contrato: `"v1"` (`PRIVACY_REQUEST_CONTRACT_VERSION`), obligatoria en las ocho operaciones.
- Los derechos que se presentan por la aplicación son `SUBMITTABLE_PRIVACY_REQUEST_KINDS` del dominio (acceso, rectificación, supresión y portabilidad). Es la única lista: el caso de uso rechaza los demás y la Web ofrece solo esos.
- Solo el Estudiante presenta por la aplicación. El Profesional, el Practicante y el Administrador son titulares de sus propios datos, pero usan el canal institucional que definirá la UCT; no existe un segundo formulario en la aplicación.
- El servidor fija `receivedAt`, `receivedDate`, `requesterRole`, `channel`, `initialDueAt` y `dueAt`. El cliente solo envía el derecho. Un campo de más, otra versión o un valor fuera de las listas falla en el validador de Convex antes de llegar al caso de uso.
- El plazo general es de 30 días corridos: la fecha civil de recepción es el día 0 y el vencimiento es exclusivo al inicio del día siguiente al último día cubierto. Una solicitud de bloqueo usaría 2 días hábiles, pero el bloqueo y la oposición quedan para la siguiente tarea del módulo y hoy no se presentan.
- La prórroga es una sola, de un entero entre 1 y 30 días corridos. Suma días al vencimiento original y actualiza `dueAt`; no se aplica al bloqueo. Una segunda prórroga responde `conflict` y no escribe.
- La solicitud nace en `received`. El Administrador la toma con `startPrivacyRequestReview` y pasa a `in_review`. Solo desde `in_review` se resuelve; un salto desde `received` responde `conflict`.
- Resolver exige `outcome` (`"granted"`, `"partially_granted"` o `"denied"`), `reasons` en lenguaje comprensible para el titular y el responsable de la sesión. El dominio exige que el actor y `responsibleId` sean la misma persona; el cliente no envía `responsibleId`.
- Una respuesta de bloqueo concedida, total o parcialmente, exige `temporaryBlockUntil` posterior a la respuesta. Una denegación no lo lleva y ningún otro derecho puede usarlo. En esta entrega el bloqueo no se presenta, pero la regla queda en el contrato para cuando se habilite.
- La aprobación deja la resolución fundada y `effect: "authorized"`; no borra ni modifica datos reales por sí sola. La denegación deja `effect: "preserved"` y conserva los datos: no se elimina ni se anonimiza nada del titular.
- La constancia de envío es inmutable y solo se registra sobre una solicitud resuelta. `reference` es un folio o identificador opaco de 1 a 200 caracteres; no admite contenido sensible. `sentAt` lo fija el servidor y no puede ser anterior a `respondedAt`.
- El plazo para reclamar ante la Agencia es de 30 días hábiles desde la notificación de la respuesta. La constancia calcula `agencyClaimDueDate` y `agencyClaimDueAt` desde `sentAt`; una respuesta denegada debe informar ese plazo al titular. El texto jurídico definitivo sigue pendiente de validación.
- La cola del Administrador se ordena por `dueAt` ascendente y, con `status`, filtra ese estado. Los listados propios se ordenan por recepción descendente. Una página admite hasta 50 elementos; un `numItems` no finito responde `conflict`.
- Una solicitud ajena o inexistente responde `unauthorized` sin revelar si existe. Un `requestId` que no pertenece a `privacyRequests` falla en el validador de Convex.

## Errores

Los errores usan el contrato común de TI2-88 (`ConvexError({ code, message })`): los clientes distinguen por `error.data.code`, nunca por el texto.

| Código | Cuándo | Mensaje |
| --- | --- | --- |
| `unauthorized` | Sin sesión, perfil o vigencia, rol sin permiso, o solicitud ajena o inexistente | `"No autorizado"` |
| `conflict` | Transición inválida, solicitud cerrada, prórroga repetida, constancia duplicada o página no finita | Mensaje específico o `"La solicitud entra en conflicto con el estado actual."` |
| `privacy_request_fields_invalid` | Derecho no habilitado, fundamento vacío o largo, bloqueo temporal inválido, prórroga fuera de 1 a 30, motivo vacío o largo, o referencia vacía o larga | Mensaje de lo que hay que corregir |

## Ejemplos para Web y Mobile

```ts
import { useMutation, useQuery } from "convex/react";
import { ConvexError } from "convex/values";
import { api } from "./_generated/api";

const submit = useMutation(api.presentation.privacy.submitPrivacyRequest);

// El acuse de recibo trae el vencimiento exclusivo; no lo calcula el cliente.
const receipt = await submit({ kind: "access", version: "v1" });

const own = useQuery(api.presentation.privacy.listOwnPrivacyRequests, {
  paginationOpts: { numItems: 10, cursor: null },
  version: "v1",
});

const queue = useQuery(api.presentation.privacy.listPrivacyRequests, {
  paginationOpts: { numItems: 10, cursor: null },
  status: "received",
  version: "v1",
});

const startReview = useMutation(api.presentation.privacy.startPrivacyRequestReview);
const resolve = useMutation(api.presentation.privacy.resolvePrivacyRequest);
const extend = useMutation(api.presentation.privacy.extendPrivacyRequestDeadline);
const recordDelivery = useMutation(api.presentation.privacy.recordPrivacyResponseDelivery);

await startReview({ requestId: receipt.id, version: "v1" });
await resolve({
  requestId: receipt.id,
  outcome: "denied",
  reasons: "La solicitud no cumple el supuesto del procedimiento de prueba.",
  version: "v1",
});
await recordDelivery({
  requestId: receipt.id,
  channel: "student_app",
  reference: "FOLIO-2026-0001",
  version: "v1",
});

const MENSAJE_POR_DEFECTO = "No pudimos completar la acción. Intenta de nuevo.";
const MENSAJE_SIN_ACCESO = "No tienes acceso a esta solicitud de privacidad.";

function mensajeDeError(error: unknown): string {
  if (!(error instanceof ConvexError)) return MENSAJE_POR_DEFECTO;
  const data: unknown = error.data;
  if (typeof data !== "object" || data === null || !("code" in data)) return MENSAJE_POR_DEFECTO;
  const message = "message" in data && typeof data.message === "string" ? data.message : null;
  switch (data.code) {
    case "unauthorized":
      return MENSAJE_SIN_ACCESO;
    case "privacy_request_fields_invalid":
    case "conflict":
      return message ?? MENSAJE_POR_DEFECTO;
    default:
      return MENSAJE_POR_DEFECTO;
  }
}
```

## Exportación de datos personales (TI2-173)

Superficie pública versionada para que el titular descargue sus datos personales en formato estructurado (JSON), protegida por titularidad y por el guardia de bloqueo temporal. Opera con datos ficticios y no se presenta como política aprobada por la UCT.

### Operaciones públicas

| Operación | Argumentos | Devuelve | Quién | Denegación |
| --- | --- | --- | --- | --- |
| `presentation.privacy.exportPersonalData` (mutation) | `version?` | `{ exportId, exportedAt, format, fileName, content }` | Titular con cuenta vigente | `unauthorized` sin sesión, perfil o vigencia; `conflict` si un bloqueo vigente suspende el tratamiento |
| `presentation.privacy.downloadPersonalData` (mutation) | `exportId`, `version?` | `{ exportId, exportedAt, format, fileName, content }` | El titular que generó la exportación | `unauthorized` si no es el titular o la exportación no existe; `conflict` si un bloqueo vigente suspende el tratamiento |

### Claves del JSON

El campo `content` es un JSON con las claves exactas:

- `profile`: `{ fullName, email, role, institutionalStatus, accountStatus }`.
- `privacyRequests`: arreglo de `{ id, kind, status, receivedAt, dueAt, effect? }`, donde `effect` solo aparece cuando hay respuesta (`"authorized"` o `"preserved"`).
- `accompanimentRequests`: arreglo de `{ id, status, createdAt }`, presente solo cuando existe una solicitud de acceso o portabilidad concedida y no hay un bloqueo vigente de `accompaniment_requests`.
- `exportedAt`: instante epoch de la generación.

El JSON no incluye notas internas ni datos de terceros. Todas las solicitudes del titular se leen sin tope silencioso.

### Errores

Los mismos códigos del contrato común (`unauthorized`, `conflict`). `exportId` es obligatorio para la descarga; su ausencia la rechaza el validador de Convex antes de llegar al caso de uso.

### Transmisión directa

Se evaluó si CERETI puede transmitir la exportación directamente a otro responsable cuando sea técnicamente posible. Hoy no es posible: el prototipo no cuenta con un canal de transmisión a terceros responsables ni con un acuerdo de encargo firmado con el proveedor, y la base de datos no expone una interfaz de exportación hacia sistemas externos. La transmisión directa queda fuera de alcance de esta entrega; para habilitarla haría falta definir el canal institucional, el formato acordado con el receptor y el contrato de tratamiento. Mientras tanto, el titular descarga el archivo y lo entrega por su propio medio, y la operación queda registrada en `personalDataExports`.

## Fuera de este contrato

- Bloqueo temporal y oposición: siguiente tarea del módulo.
- Exportación de datos y ejecución material de la supresión, la rectificación y la portabilidad: la autorización registrada (`effect: "authorized"`) es la que usan TI2-168 (rectificación), TI2-173 (exportación) y TI2-174 (eliminación o anonimización manual) para aplicar el efecto sobre datos ficticios. La ejecución sobre datos reales queda pendiente de decisión institucional.
- Pantallas: TI2-171 publica el aviso en `/privacidad`, sin sesión; el Estudiante presenta y consulta en `/estudiante/privacidad`, y el Administrador revisa y resuelve en `/administrador/privacidad`. El formulario del Estudiante ofrece solo `SUBMITTABLE_PRIVACY_REQUEST_KINDS` y dice qué derechos del aviso todavía no se presentan. Una respuesta que rechaza informa al titular que puede reclamar ante la Agencia desde que la ve; la fecha límite aparece con la constancia de envío, y «Pendiente de registrar» solo se muestra en la vista `review`. Los enlaces del aviso a otros documentos llevan a la carpeta `docs/` del repositorio público.
- Correo, push y otros canales de notificación: TI2-159 y TI2-160.
- Registro en la bitácora de auditoría: integrado en TI2-176 sobre `appointmentAuditEvents`, registrando envíos, revisiones, resoluciones, prórrogas, constancias de entrega, exportaciones/descargas de datos personales y accesos sensibles (`privacy_request:read`) sin copiar fundamentos ni contenido exportado.

## Decisiones institucionales pendientes

El procedimiento sigue siendo una prueba con datos ficticios. Antes de usarlo con datos reales, la UCT debe designar al responsable institucional y su reemplazo, definir la dirección y el procedimiento del canal institucional, validar jurídicamente la fundamentación y el texto de la respuesta —incluida la indicación del reclamo ante la Agencia—, confirmar el cómputo de los plazos y los feriados aplicables, definir cómo se ejecutan el bloqueo, la supresión y la portabilidad sobre los datos reales, y aprobar el procedimiento como política institucional. `PENDING_INSTITUTIONAL_DECISIONS` enumera las cinco primeras en código.
