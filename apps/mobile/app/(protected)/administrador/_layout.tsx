import { useMemo } from "react";

import {
  authMode,
  getMobileConvexClient,
  mobileDependencies,
} from "../../../src/composition/mobile-dependencies";
import { createConvexAdministratorAccountsAdapter } from "../../../src/infrastructure/convex-administrator-accounts-adapter";
import { AdministratorAccountsProvider } from "../../../src/presentation/administrador/administrator-accounts-provider";
import RoleLayout from "../../../src/presentation/navigation/role-layout";
import { RoleGuard } from "../../../src/presentation/navigation/role-guard";

// Con ingreso institucional el Administrador opera sobre Convex; sin él, sobre la demostración local.
// El transporte se crea en la primera llamada, así que una URL ausente falla al consultar, no al abrir.
function createRealAccountsPort() {
  return createConvexAdministratorAccountsAdapter({
    query: (query, args) => getMobileConvexClient().query(query, args),
    mutation: (mutation, args) => getMobileConvexClient().mutation(mutation, args),
  });
}

export default function AdministratorLayout() {
  const realPort = useMemo(
    () => (authMode === "institutional" ? createRealAccountsPort() : null),
    [],
  );
  return (
    <RoleGuard requiredRole="administrador">
      <AdministratorAccountsProvider
        port={realPort ?? mobileDependencies.administratorAccountsPort}
      >
        <RoleLayout />
      </AdministratorAccountsProvider>
    </RoleGuard>
  );
}
