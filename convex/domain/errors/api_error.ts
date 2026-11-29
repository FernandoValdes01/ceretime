/**
 * Forma base de errores públicos y estados de respuesta (TI2-8, TI2-88).
 *
 * Formaliza el patrón que ya usa `presentation/session.ts` (un resultado
 * discriminado por `status`), para que Web y Mobile no dupliquen cada uno
 * su propia forma de leer errores de `ConvexError`.
 *
 * Dominio puro: no importa Convex, React ni Expo. Los códigos son estables
 * y los clientes distinguen por `code`, nunca interpretando el texto de
 * `message` como código.
 */

/** Datos mínimos de un error público: sin stack traces ni detalles internos. */
export interface PublicApiError {
  code: string;
  message: string;
}

/**
 * Resultado de una operación que puede fallar. `T` es la forma de éxito.
 * Mismo patrón discriminado por `status` que ya usa `SessionResult`.
 */
export type ApiResult<T> = { status: "ok"; data: T } | { status: "error"; error: PublicApiError };

/**
 * Códigos estables del contrato público (TI2-88).
 *
 * Se conservan los de Sprint 1 (`access_needs_empty`, `access_needs_too_long`)
 * y se fijan los tres nuevos: `unauthorized` para acceso denegado,
 * `conflict` para conflicto con el estado actual y `no_availability` para
 * ausencia de cupo. Conflicto y ausencia de cupo son códigos distintos y
 * ninguno revela si el recurso existe. TI2-148 suma `space_fields_invalid`
 * para la validación de campos del catálogo de espacios, con el mensaje
 * específico en español. TI2-141 suma `request_fields_invalid` para los
 * campos de una solicitud, con la misma idea: un código y el detalle en el
 * mensaje. TI2-146 suma `follow_up_fields_invalid` para los campos del
 * registro de seguimiento: `conflict` queda para lo que depende del estado.
 * TI2-158 suma `request_student_not_found` para el correo del registro por
 * canal oficial que no es de un Estudiante vigente, para que la Web marque
 * ese campo por código y no por el texto del mensaje. TI2-167 suma
 * `privacy_request_fields_invalid` para los campos de una solicitud de
 * derechos y de su resolución; el estado y la vigencia del plazo siguen
 * usando `conflict`. TI4-84 suma `appointment_fields_invalid` para el motivo
 * ausente o en blanco cuando CERETI cancela una atención: una atención que
 * ya no admite cancelarse sigue respondiendo `conflict`. También suma
 * `account_fields_invalid` para el motivo de revocación de una cuenta que
 * supera el máximo.
 */
export const API_ERROR_CODE_VALUES = [
  "access_needs_empty",
  "access_needs_too_long",
  "unauthorized",
  "conflict",
  "no_availability",
  "space_fields_invalid",
  "assignment_fields_invalid",
  "request_fields_invalid",
  "follow_up_fields_invalid",
  "request_student_not_found",
  "privacy_request_fields_invalid",
  "appointment_fields_invalid",
  "account_fields_invalid",
  "report_filters_invalid",
  "audit_filters_invalid",
] as const;

/** Código estable de un error público del contrato común. */
export type ApiErrorCode = (typeof API_ERROR_CODE_VALUES)[number];

/** Acceso denegado: responde igual ante identificador ajeno o inexistente. */
export const UNAUTHORIZED_ERROR_CODE = "unauthorized" as const;

/** Campos del espacio inválidos: el mensaje indica el campo en español. */
export const SPACE_FIELDS_INVALID_ERROR_CODE = "space_fields_invalid" as const;

/** Campos de la asignación inválidos: el mensaje indica la vigencia en español. */
export const ASSIGNMENT_FIELDS_INVALID_ERROR_CODE = "assignment_fields_invalid" as const;

/**
 * Nota de traducción para `space_fields_invalid` (TI2-148, revisión).
 *
 * A diferencia del precedente `access_needs_*` (un código por regla), un
 * solo código cubre los seis campos del espacio y el detalle viaja en
 * `message`. Los clientes que traducen por código (mobile lo hace en
 * `to-mobile-operation-error.ts` con `API_ERROR_MESSAGES[code]`) muestran
 * el genérico; los que muestran el mensaje (editor web de TI2-169) ven el
 * campo exacto. Si TI2-169 necesita marcar el campo en el formulario,
 * conviene un código por campo o una clave `field` en el error. Hoy no
 * afecta a nadie porque mobile no gestiona espacios.
 */

/** Campos de la solicitud inválidos: el mensaje indica qué corregir en español. */
export const REQUEST_FIELDS_INVALID_ERROR_CODE = "request_fields_invalid" as const;

/** Campos del registro de seguimiento inválidos: el mensaje indica qué corregir. */
export const FOLLOW_UP_FIELDS_INVALID_ERROR_CODE = "follow_up_fields_invalid" as const;

/**
 * El correo del registro por canal oficial no es de un Estudiante vigente
 * (TI2-158). Solo lo recibe el personal que registra.
 */
export const REQUEST_STUDENT_NOT_FOUND_ERROR_CODE = "request_student_not_found" as const;

/** Campos de la solicitud de privacidad o de su resolución inválidos. */
export const PRIVACY_REQUEST_FIELDS_INVALID_ERROR_CODE = "privacy_request_fields_invalid" as const;

/** Campos de un cambio de atención inválidos, como el motivo de CERETI (TI4-84). */
export const APPOINTMENT_FIELDS_INVALID_ERROR_CODE = "appointment_fields_invalid" as const;

/** Campos de la revocación de una cuenta inválidos, como un motivo demasiado largo (TI4-84). */
export const ACCOUNT_FIELDS_INVALID_ERROR_CODE = "account_fields_invalid" as const;

/** Filtros o umbral de reporte agregado inválidos (TI2-175). */
export const REPORT_FILTERS_INVALID_ERROR_CODE = "report_filters_invalid" as const;

/** Filtros o paginación de la consulta de auditoría inválidos (TI2-176). */
export const AUDIT_FILTERS_INVALID_ERROR_CODE = "audit_filters_invalid" as const;

/** Conflicto con el estado actual, sin filtrar la existencia del recurso. */
export const CONFLICT_ERROR_CODE = "conflict" as const;

/**
 * Ausencia de cupo: se coordina por el canal oficial con la referencia mínima
 * ya entregada en la entrada, sin crear una reserva incompatible.
 */
export const NO_AVAILABILITY_ERROR_CODE = "no_availability" as const;

/** Mensaje comprensible para acceso denegado, idéntico al de Sprint 1. */
export const UNAUTHORIZED_ERROR_MESSAGE = "No autorizado";

/** Mensaje genérico para campos del espacio inválidos; el detalle va en el error. */
export const SPACE_FIELDS_INVALID_ERROR_MESSAGE = "Los campos del espacio no son válidos.";

/** Mensaje genérico para campos de la asignación inválidos; el detalle va en el error. */
export const ASSIGNMENT_FIELDS_INVALID_ERROR_MESSAGE =
  "Los campos de la asignación no son válidos.";

/** Mensaje genérico para campos de la solicitud inválidos; el detalle va en el error. */
export const REQUEST_FIELDS_INVALID_ERROR_MESSAGE = "Los datos de la solicitud no son válidos.";

/** Mensaje genérico para campos del seguimiento inválidos; el detalle va en el error. */
export const FOLLOW_UP_FIELDS_INVALID_ERROR_MESSAGE = "Los datos del seguimiento no son válidos.";

/** Mensaje del correo sin Estudiante vigente: dice qué dato corregir. */
export const REQUEST_STUDENT_NOT_FOUND_ERROR_MESSAGE =
  "No hay una cuenta de Estudiante vigente con ese correo.";

/** Mensaje genérico para campos de la solicitud de privacidad inválidos. */
export const PRIVACY_REQUEST_FIELDS_INVALID_ERROR_MESSAGE =
  "Los datos de la solicitud de privacidad no son válidos.";

/** Mensaje del motivo de cancelación de CERETI ausente: dice qué completar. */
export const APPOINTMENT_FIELDS_INVALID_ERROR_MESSAGE =
  "Se requiere el motivo para cancelar la atención.";

/** Mensaje genérico para campos de la cuenta inválidos; el detalle va en el error. */
export const ACCOUNT_FIELDS_INVALID_ERROR_MESSAGE = "Los datos de la cuenta no son válidos.";

/** Mensaje genérico para filtros o umbral de reporte inválidos. */
export const REPORT_FILTERS_INVALID_ERROR_MESSAGE =
  "Los parámetros del reporte agregado no son válidos.";

/** Mensaje genérico para filtros de consulta de auditoría inválidos. */
export const AUDIT_FILTERS_INVALID_ERROR_MESSAGE =
  "Los parámetros de consulta de auditoría no son válidos.";

/** Mensaje comprensible para conflicto, sin detalles sensibles. */
export const CONFLICT_ERROR_MESSAGE = "La solicitud entra en conflicto con el estado actual.";

/**
 * Mensaje comprensible para ausencia de cupo: coordinación por el canal
 * oficial con la referencia mínima, sin reserva incompatible ni datos
 * de terceros, necesidades o notas.
 */
export const NO_AVAILABILITY_ERROR_MESSAGE =
  "Sin cupo disponible. Coordina por el canal oficial con la referencia indicada.";

/** Texto comprensible por cada código estable, sin detalles internos. */
export const API_ERROR_MESSAGES: Record<ApiErrorCode, string> = {
  access_needs_empty: "Se requiere describir la necesidad de acceso.",
  access_needs_too_long: "El texto de necesidades de acceso supera el máximo permitido.",
  unauthorized: UNAUTHORIZED_ERROR_MESSAGE,
  conflict: CONFLICT_ERROR_MESSAGE,
  no_availability: NO_AVAILABILITY_ERROR_MESSAGE,
  space_fields_invalid: SPACE_FIELDS_INVALID_ERROR_MESSAGE,
  assignment_fields_invalid: ASSIGNMENT_FIELDS_INVALID_ERROR_MESSAGE,
  request_fields_invalid: REQUEST_FIELDS_INVALID_ERROR_MESSAGE,
  follow_up_fields_invalid: FOLLOW_UP_FIELDS_INVALID_ERROR_MESSAGE,
  request_student_not_found: REQUEST_STUDENT_NOT_FOUND_ERROR_MESSAGE,
  privacy_request_fields_invalid: PRIVACY_REQUEST_FIELDS_INVALID_ERROR_MESSAGE,
  appointment_fields_invalid: APPOINTMENT_FIELDS_INVALID_ERROR_MESSAGE,
  account_fields_invalid: ACCOUNT_FIELDS_INVALID_ERROR_MESSAGE,
  report_filters_invalid: REPORT_FILTERS_INVALID_ERROR_MESSAGE,
  audit_filters_invalid: AUDIT_FILTERS_INVALID_ERROR_MESSAGE,
};

/** Verdadero cuando el código pertenece al contrato público estable. */
export function isApiErrorCode(code: string): code is ApiErrorCode {
  return (API_ERROR_CODE_VALUES as readonly string[]).includes(code);
}

/** Error público de acceso denegado, sin motivo ni existencia del recurso. */
export function unauthorizedError(): PublicApiError {
  return { code: UNAUTHORIZED_ERROR_CODE, message: UNAUTHORIZED_ERROR_MESSAGE };
}

/** Error público de conflicto, sin filtrar la existencia de recursos. */
export function conflictError(): PublicApiError {
  return { code: CONFLICT_ERROR_CODE, message: CONFLICT_ERROR_MESSAGE };
}

/** Error público del correo sin Estudiante vigente en el registro oficial. */
export function requestStudentNotFoundError(): PublicApiError {
  return {
    code: REQUEST_STUDENT_NOT_FOUND_ERROR_CODE,
    message: REQUEST_STUDENT_NOT_FOUND_ERROR_MESSAGE,
  };
}

/**
 * Error público de ausencia de cupo: coordinación por el canal oficial con
 * la referencia mínima, sin reserva incompatible ni datos sensibles.
 */
export function noAvailabilityError(): PublicApiError {
  return { code: NO_AVAILABILITY_ERROR_CODE, message: NO_AVAILABILITY_ERROR_MESSAGE };
}

/** Resultado de éxito con las claves exactas `{status, data}`. */
export function okResult<T>(data: T): ApiResult<T> {
  return { status: "ok", data };
}

/**
 * Resultado de error con las claves exactas `{status, error}` y
 * `{code, message}`.
 *
 * Solo conserva código y mensaje: ignora cualquier campo extra como
 * pilas, identificadores de terceros, necesidades o notas.
 */
export function errResult<T>(error: PublicApiError): ApiResult<T> {
  return { status: "error", error: { code: error.code, message: error.message } };
}

/** Verdadero cuando el resultado es éxito (`{status: "ok", data}`). */
export function isOkResult<T>(result: ApiResult<T>): result is { status: "ok"; data: T } {
  return result.status === "ok";
}

/** Verdadero cuando el resultado es error (`{status: "error", error}`). */
export function isErrorResult<T>(
  result: ApiResult<T>,
): result is { status: "error"; error: PublicApiError } {
  return result.status === "error";
}
