import { Redirect } from "expo-router";
import { type PropsWithChildren } from "react";

import { useNavigationSession } from "./session";
import { mobileDependencies } from "../../composition/mobile-dependencies";
import { internHasAssignmentAccess, getInternRoute } from "./intern-routes";

type InternAssignmentState = "assigned" | "unassigned";

function useInternHasAssignments(): boolean {
  const { session } = useNavigationSession();
  return internHasAssignmentAccess(
    session?.user.assignedAccompaniments ?? [],
    Boolean(mobileDependencies.internAccompanimentReader.checksRemoteAccess),
  );
}

// El Practicante con asignaciones ve sus acompañamientos; sin ellas, solo la pantalla de espera.
// El rol lo comprueba el layout del Practicante.
export function InternAssignmentGuard({
  state,
  children,
}: PropsWithChildren<{ readonly state: InternAssignmentState }>) {
  const hasAssignments = useInternHasAssignments();
  if (hasAssignments === (state === "assigned")) return children;
  return <Redirect href={getInternRoute(hasAssignments)} />;
}

// Inicio del Practicante: lleva a sus asignaciones o a la pantalla de espera.
export function InternHomeRedirect() {
  return <Redirect href={getInternRoute(useInternHasAssignments())} />;
}
