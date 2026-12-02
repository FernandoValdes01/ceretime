import type { AssignedAccompanimentSummary } from "../../domain/auth-models";

export const internRoutes = {
  assigned: "/practicante/asignaciones",
  unassigned: "/practicante/sin-asignacion",
} as const;

// Una asignación sin identificador o título no permite abrir el acompañamiento, así que no cuenta.
export function hasValidInternAssignments(
  assignments: readonly AssignedAccompanimentSummary[],
): boolean {
  return assignments.some(
    (accompaniment) => accompaniment.id.trim() !== "" && accompaniment.title.trim() !== "",
  );
}

export function getInternRoute(hasAssignments: boolean) {
  return hasAssignments ? internRoutes.assigned : internRoutes.unassigned;
}

// Con ingreso institucional la sesión no trae las asignaciones: las decide el servidor al listar,
// y una cuenta sin ninguna ve el estado vacío del listado en lugar de datos de otra persona.
export function internHasAssignmentAccess(
  assignments: readonly AssignedAccompanimentSummary[],
  assignmentsResolvedByServer: boolean,
): boolean {
  return assignmentsResolvedByServer || hasValidInternAssignments(assignments);
}
