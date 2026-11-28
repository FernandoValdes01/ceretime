import { createContext, useContext, useMemo, type PropsWithChildren } from "react";

import type { AdministratorAccountsPort } from "@/application/administrator-accounts-port";
import { useAdministratorAccounts } from "@/presentation/hooks/use-administrator-accounts";

interface AdministratorAccountsContextValue {
  readonly port: AdministratorAccountsPort;
  readonly list: ReturnType<typeof useAdministratorAccounts>;
}

const AdministratorAccountsContext = createContext<AdministratorAccountsContextValue | null>(null);

// La lista vive en el proveedor para que el detalle la actualice al habilitar o revocar.
export function AdministratorAccountsProvider({
  port,
  children,
}: PropsWithChildren<{ readonly port: AdministratorAccountsPort }>) {
  const list = useAdministratorAccounts(port);
  const value = useMemo(() => ({ port, list }), [port, list]);
  return <AdministratorAccountsContext value={value}>{children}</AdministratorAccountsContext>;
}

export function useAdministratorAccountsContext(): AdministratorAccountsContextValue {
  const value = useContext(AdministratorAccountsContext);
  if (!value) {
    throw new Error("Las pantallas administrativas necesitan AdministratorAccountsProvider.");
  }
  return value;
}
