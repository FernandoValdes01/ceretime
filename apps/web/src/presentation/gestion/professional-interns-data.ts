import { useAction, useQuery } from "convex/react";
import type { FunctionReturnType } from "convex/server";
// Provisorio (TI2-3): importa los tipos generados por ruta relativa hasta que
// el monorepo defina el alias o paquete interno compartido.
import { api } from "../../../../../convex/_generated/api";
import type { Id } from "../../../../../convex/_generated/dataModel";

/**
 * Gestión de practicantes desde la Web del Profesional (TI2-170).
 *
 * Cableado delgado sobre la API real de TI2-140 (`enableIntern`,
 * `assignAccompanimentAccess`, `updateAccompanimentAccess`,
 * `revokeAccompanimentAccess`) más las lecturas de TI2-170
 * (`listInternAccounts`, `listAccompanimentInterns`). La autorización vive en
 * Convex y la denegación llega como error genérico sin motivo. Habilitar no
 * concede acompañamientos y jamás expone notas internas.
 */

/** Tamaño de página del listado; el Backend acota entre 1 y 100. */
export const INTERN_ACCOUNTS_PAGE_SIZE = 10;

export function useInternAccounts(cursor: string | null) {
  return useQuery(api.presentation.accounts.listInternAccounts, {
    paginationOpts: { numItems: INTERN_ACCOUNTS_PAGE_SIZE, cursor },
  });
}

/** Habilita una cuenta practicante pendiente. */
export function useEnableIntern() {
  return useAction(api.presentation.accounts.enableIntern);
}

/**
 * Practicantes asignados al acompañamiento y los que se le pueden asignar,
 * con su nombre y su vigencia (TI2-170). Responde `undefined` mientras carga.
 */
export function useAccompanimentInterns(accompanimentId: Id<"accompaniments">) {
  return useQuery(api.presentation.accompaniments.listAccompanimentInterns, {
    accompanimentId,
  });
}

/** Asignar, modificar la vigencia y retirar usan las operaciones de TI2-140. */
export function useAssignInternAccess() {
  return useAction(api.presentation.accompaniments.assignAccompanimentAccess);
}

export function useUpdateInternAccess() {
  return useAction(api.presentation.accompaniments.updateAccompanimentAccess);
}

export function useRevokeInternAccess() {
  return useAction(api.presentation.accompaniments.revokeAccompanimentAccess);
}

/**
 * Retira de una vez los accesos del practicante en los acompañamientos a
 * cargo de la sesión (RF-39). Los que asignó otro profesional no cambian.
 */
export function useRevokeAllInternAccess() {
  return useAction(api.presentation.accompaniments.revokeAllInternAccess);
}

/** Verdadero cuando la cuenta pudo recibir accesos: ya pasó por la habilitación. */
export function canHoldInternAccess(status: string): boolean {
  return status !== "pending";
}

/** Página paginada de cuentas practicantes, derivada del contrato generado. */
export type InternAccountsPage = NonNullable<
  FunctionReturnType<typeof api.presentation.accounts.listInternAccounts>
>;

/** Cuenta practicante tal como la entrega el Backend: detalle mínimo. */
export type InternAccountItem = InternAccountsPage["page"][number];

/** Practicantes del acompañamiento, derivados del contrato generado. */
export type AccompanimentInterns = NonNullable<ReturnType<typeof useAccompanimentInterns>>;

/** Estado de la vigencia acordada para mostrar en la gestión (TI2-170). */
export type InternValidityState = "vigente" | "programada" | "vencida";

/**
 * Estado de una asignación a partir de su ventana acordada.
 *
 * Programada cuando aún no empieza, vencida cuando ya terminó y vigente en
 * cualquier otro caso (incluida la fila sin límites). Es solo presentación:
 * la autorización efectiva la decide el Backend en cada lectura.
 */
export function internValidityState(
  validity: { readonly validFrom?: number; readonly validUntil?: number },
  now: number = Date.now(),
): InternValidityState {
  if (validity.validFrom !== undefined && now < validity.validFrom) return "programada";
  if (validity.validUntil !== undefined && now > validity.validUntil) return "vencida";
  return "vigente";
}

/** Verdadero cuando la cuenta admite habilitación (no está habilitada). */
export function canEnableIntern(status: string): boolean {
  return status !== "enabled";
}
