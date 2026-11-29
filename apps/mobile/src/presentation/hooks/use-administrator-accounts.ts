import { useCallback, useRef, useState } from "react";

import { isMobileAccessDenied } from "../../application/access-denied";
import type { AdministratorAccountsPort } from "../../application/administrator-accounts-port";
import type { StaffRole } from "../../domain/administrator-account-models";
import { toMobileOperationError } from "../to-mobile-operation-error";
import { useAsyncResource } from "./use-async-resource";

/** Cuentas de personal del rol elegido. El rol cambia el recurso y descarta la lectura anterior. */
export function useAdministratorAccounts(port: AdministratorAccountsPort) {
  const [role, setRole] = useState<StaffRole>("professional");
  const read = useCallback(() => port.readStaffAccounts(role), [port, role]);
  const { status, data, error, reload } = useAsyncResource(read);
  return {
    role,
    setRole,
    status: status === "success" && data.length === 0 ? ("empty" as const) : status,
    accounts: data ?? [],
    error,
    reload,
  };
}

export type AccountActionState =
  | { readonly status: "idle" }
  | { readonly status: "loading" }
  | { readonly status: "success"; readonly message: string }
  | { readonly status: "denied" }
  | { readonly status: "error"; readonly error: Error };

/**
 * Detalle de una cuenta con sus acciones. Tras cada acción relee del servidor y avisa a la lista
 * (`onChanged`); un rechazo deja la cuenta como estaba, sin éxito ficticio.
 */
export function useAdministratorAccount(
  port: AdministratorAccountsPort,
  accountId: string,
  onChanged: () => void,
) {
  const read = useCallback(() => port.readStaffAccount(accountId), [port, accountId]);
  const resource = useAsyncResource(read);
  const { reload } = resource;
  const [action, setAction] = useState<AccountActionState>({ status: "idle" });
  const running = useRef(false);

  const run = useCallback(
    async (operation: () => Promise<void>, successMessage: string, failureMessage: string) => {
      if (running.current) return;
      running.current = true;
      setAction({ status: "loading" });
      try {
        await operation();
        reload();
        onChanged();
        setAction({ status: "success", message: successMessage });
      } catch (error) {
        // El servidor decide el permiso: la pantalla solo distingue el rechazo de un fallo.
        if (isMobileAccessDenied(error)) {
          setAction({ status: "denied" });
          return;
        }
        setAction({ status: "error", error: toMobileOperationError(error, failureMessage) });
      } finally {
        running.current = false;
      }
    },
    [reload, onChanged],
  );

  const enable = useCallback(
    () =>
      run(
        () => port.enableStaffAccount(accountId),
        "La cuenta quedó habilitada.",
        "No pudimos habilitar la cuenta. Intenta nuevamente.",
      ),
    [run, port, accountId],
  );
  const revoke = useCallback(
    (reason?: string) =>
      run(
        () => port.revokeStaffAccount(accountId, reason),
        "La cuenta quedó revocada.",
        "No pudimos revocar la cuenta. Intenta nuevamente.",
      ),
    [run, port, accountId],
  );

  return { ...resource, action, enable, revoke };
}
