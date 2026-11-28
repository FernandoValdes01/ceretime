import type { AdministratorAccountsPort } from "../application/administrator-accounts-port";
import { UserFacingError } from "../application/user-facing-error";
import type { StaffAccount, StaffAccountEnablement } from "../domain/administrator-account-models";

const demoAdministratorId = "staff-account-admin-1";

const demoStaffAccounts: readonly StaffAccount[] = [
  {
    id: demoAdministratorId,
    displayName: "Laura Núñez",
    email: "laura.nunez@uct.cl",
    role: "admin",
    status: "enabled",
    enabledAt: Date.UTC(2026, 9, 5, 14),
  },
  {
    id: "staff-account-professional-1",
    displayName: "Alex Rojas",
    email: "alex.rojas@uct.cl",
    role: "professional",
    status: "pending",
  },
  {
    id: "staff-account-professional-2",
    displayName: "Valentina Rojas",
    email: "valentina.rojas@uct.cl",
    role: "professional",
    status: "enabled",
    enabledAt: Date.UTC(2026, 9, 12, 15),
  },
  {
    id: "staff-account-professional-3",
    displayName: "Camila Soto",
    email: "camila.soto@uct.cl",
    role: "professional",
    status: "enabled",
    enabledAt: Date.UTC(2026, 9, 12, 15),
  },
];

// Estado de demostración con las mismas reglas que el servidor: sin él, la pantalla no puede
// mostrar el rechazo de una auto-revocación ni el de una cuenta que ya está habilitada.
export function createDemoAdministratorAccountsAdapter(): AdministratorAccountsPort {
  let accounts = demoStaffAccounts.map((account) => ({ ...account }));
  const history = new Map<string, StaffAccountEnablement[]>(
    accounts
      .filter((account) => account.enabledAt !== undefined)
      .map((account) => [
        account.id,
        [{ id: `${account.id}-1`, enabledAt: account.enabledAt!, enabledByName: "Laura Núñez" }],
      ]),
  );

  function find(accountId: string): StaffAccount {
    const account = accounts.find((candidate) => candidate.id === accountId);
    if (!account) throw new UserFacingError("No encontramos la cuenta seleccionada.");
    return account;
  }

  function replace(account: StaffAccount) {
    accounts = accounts.map((candidate) => (candidate.id === account.id ? account : candidate));
  }

  return {
    async readStaffAccounts(role) {
      return accounts.filter((account) => account.role === role);
    },

    async readStaffAccount(accountId) {
      return { account: find(accountId), history: [...(history.get(accountId) ?? [])].reverse() };
    },

    async enableStaffAccount(accountId) {
      const account = find(accountId);
      if (account.status === "enabled") throw new UserFacingError("La cuenta ya está habilitada.");
      const enabledAt = Date.now();
      replace({ ...account, status: "enabled", enabledAt });
      history.set(accountId, [
        ...(history.get(accountId) ?? []),
        { id: `${accountId}-${enabledAt}`, enabledAt, enabledByName: "Laura Núñez" },
      ]);
    },

    async revokeStaffAccount(accountId, reason) {
      const account = find(accountId);
      if (accountId === demoAdministratorId) {
        throw new UserFacingError("No puedes revocar tu propia cuenta.");
      }
      if (account.status !== "enabled") throw new UserFacingError("La cuenta no está habilitada.");
      const revokedAt = Date.now();
      replace({ ...account, status: "revoked", revokedAt });
      const events = history.get(accountId) ?? [];
      history.set(
        accountId,
        events.map((event, index) =>
          index === events.length - 1
            ? {
                ...event,
                revokedAt,
                revokedByName: "Laura Núñez",
                revocationReason: reason?.trim() || undefined,
              }
            : event,
        ),
      );
    },
  };
}
