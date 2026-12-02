import { useAction, useConvexConnectionState } from "convex/react";
// Provisorio (TI2-3): importa los tipos generados por ruta relativa hasta que
// el monorepo defina el alias o paquete interno compartido.
import { api } from "../../../../../convex/_generated/api";
import type { Id } from "../../../../../convex/_generated/dataModel";
import {
  CONFLICT_ERROR_CODE,
  UNAUTHORIZED_ERROR_CODE,
  type ApiErrorCode,
} from "../../../../../convex/domain/index.ts";
import { publicErrorOf } from "../../infrastructure/convex/public-error.ts";

/**
 * Acciones del Estudiante sobre su solicitud (TI2-153): responder a la
 * información pedida y cancelar.
 *
 * El Backend decide si la acción procede: la Web no replica transiciones. El
 * desenlace distingue por código estable, igual que el envío
 * (`student-request-form-data.ts`): un rechazo por el estado actual o por los
 * datos muestra el mensaje público del Backend, que explica por qué; la
 * denegación usa el aviso genérico y cualquier otro fallo (un error del
 * servidor, un corte de conexión con la acción ya en vuelo o un código que la
 * Web no espera) es recuperable con mensaje propio. Nunca se muestra
 * `error.message` del SDK.
 *
 * Si no hay conexión antes de enviar, Convex retiene la llamada y la envía
 * cuando vuelve la conexión, manteniendo la promesa pendiente (por eso la
 * pantalla consulta `useBackendConnected` para avisar la espera y permitir
 * cerrar el diálogo). Si la conexión se corta con la acción ya en curso, el
 * SDK no la reenvía al reconectar: rechaza la promesa y llega como `failed`.
 * En cancelar y responder, si el cambio ya se había guardado antes del corte,
 * la suscripción reactiva actualiza el estado y un reintento posterior recibe
 * `conflict` sin duplicar efecto.
 */

export type OwnRequestActionOutcome =
  | { status: "done" }
  | { status: "rejected"; message: string }
  | { status: "denied" }
  | { status: "failed" };

/**
 * Códigos cuyo mensaje público explica por qué la acción no procede: el estado
 * cambió (`conflict`) o falta o sobra texto (`request_fields_invalid`).
 */
const EXPLAINED_CODES: ReadonlySet<string> = new Set<ApiErrorCode>([
  CONFLICT_ERROR_CODE,
  "request_fields_invalid",
]);

/** Traduce el error de una acción sobre la solicitud propia al desenlace que se muestra. */
export function toOwnRequestActionFailure(
  error: unknown,
): Exclude<OwnRequestActionOutcome, { status: "done" }> {
  const publicError = publicErrorOf(error);
  if (publicError === null) {
    return { status: "failed" };
  }
  if (publicError.code === UNAUTHORIZED_ERROR_CODE) {
    return { status: "denied" };
  }
  if (EXPLAINED_CODES.has(publicError.code)) {
    return { status: "rejected", message: publicError.message };
  }
  return { status: "failed" };
}

/** Desenlace de una acción: `done` solo si se resolvió; cualquier rechazo se traduce. */
export async function toOutcome(operation: Promise<unknown>): Promise<OwnRequestActionOutcome> {
  try {
    await operation;
    return { status: "done" };
  } catch (error) {
    return toOwnRequestActionFailure(error);
  }
}

// Reciben el `_id` que entregó `getRequest`, con su tipo de origen: la acción
// solo se ofrece sobre un detalle ya cargado y no hace falta convertir el
// parámetro de la ruta.

export function useCancelOwnRequest(): (
  requestId: Id<"requests">,
  reason: string,
) => Promise<OwnRequestActionOutcome> {
  const cancelRequest = useAction(api.presentation.requests.cancelRequest);
  return (requestId, reason) => toOutcome(cancelRequest({ requestId, reason }));
}

export function useRespondToInformationRequest(): (
  requestId: Id<"requests">,
  response: string,
) => Promise<OwnRequestActionOutcome> {
  const respond = useAction(api.presentation.requests.respondToInformationRequest);
  return (requestId, response) => toOutcome(respond({ requestId, response }));
}

/** Verdadero mientras el cliente de Convex tiene conexión con el Backend. */
export function useBackendConnected(): boolean {
  return useConvexConnectionState().isWebSocketConnected;
}
