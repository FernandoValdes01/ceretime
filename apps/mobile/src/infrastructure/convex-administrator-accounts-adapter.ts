import type { FunctionReturnType } from "convex/server";

import { api } from "../../../../convex/_generated/api";
import type { Id } from "../../../../convex/_generated/dataModel";
import type { AdministratorAccountsPort } from "../application/administrator-accounts-port";
import { UserFacingError } from "../application/user-facing-error";
import type {
  StaffAccount,
  StaffAccountEnablement,
  StaffAccountStatus,
} from "../domain/administrator-account-models";
import type { MobileConvexClient } from "./convex-client";
import { readAllPages } from "./read-all-pages";

type BackendAccount = FunctionReturnType<typeof api.presentation.accounts.getAccount>;
type BackendEnablement = FunctionReturnType<
  typeof api.presentation.accounts.listAccountEnablements
>["page"][number];

const statusByInstitutionalStatus: Record<
  BackendAccount["institutionalStatus"],
  StaffAccountStatus
> = { pending: "pending", enabled: "enabled", disabled: "revoked" };

function mapAccount(account: BackendAccount): StaffAccount {
  // El contrato de cuentas solo lista personal; `student` e `intern` no llegan por esta vía.
  if (account.role !== "professional" && account.role !== "admin") {
    throw new UserFacingError("La cuenta no pertenece al personal.");
  }
  return {
    id: account._id,
    displayName: account.fullName,
    email: account.email,
    role: account.role,
    status: statusByInstitutionalStatus[account.institutionalStatus],
    enabledAt: account.enabledAt,
    revokedAt: account.revokedAt,
  };
}

function mapEnablement(event: BackendEnablement): StaffAccountEnablement {
  return {
    id: event._id,
    enabledAt: event.enabledAt,
    enabledByName: event.enabledByName,
    revokedAt: event.revokedAt,
    revokedByName: event.revokedByName,
    revocationReason: event.revocationReason,
  };
}

// Un conflicto explica por qué la cuenta no admite la acción («No puedes revocar tu propia
// cuenta»); el servidor redacta ese mensaje para mostrarse, a diferencia del genérico del código.
async function explainingConflicts<Result>(operation: () => Promise<Result>): Promise<Result> {
  try {
    return await operation();
  } catch (error) {
    const data =
      typeof error === "object" && error !== null && "data" in error ? error.data : undefined;
    if (
      typeof data === "object" &&
      data !== null &&
      "code" in data &&
      data.code === "conflict" &&
      "message" in data &&
      typeof data.message === "string"
    ) {
      throw new UserFacingError(data.message);
    }
    throw error;
  }
}

// La app no construye IDs de Convex: reenvía los que recibió al listar.
const userId = (accountId: string) => accountId as Id<"users">;

/** Cuentas de personal sobre las operaciones públicas de Convex (TI2-137, TI4-84). */
export function createConvexAdministratorAccountsAdapter(
  client: Pick<MobileConvexClient, "query" | "mutation">,
): AdministratorAccountsPort {
  return {
    async readStaffAccounts(role) {
      const accounts = await readAllPages((paginationOpts) =>
        client.query(api.presentation.accounts.listAccounts, { role, paginationOpts }),
      );
      return accounts.map(mapAccount);
    },

    async readStaffAccount(accountId) {
      const [account, history] = await Promise.all([
        client.query(api.presentation.accounts.getAccount, { userId: userId(accountId) }),
        readAllPages((paginationOpts) =>
          client.query(api.presentation.accounts.listAccountEnablements, {
            userId: userId(accountId),
            paginationOpts,
          }),
        ),
      ]);
      return { account: mapAccount(account), history: history.map(mapEnablement) };
    },

    async enableStaffAccount(accountId) {
      await explainingConflicts(() =>
        client.mutation(api.presentation.accounts.enableAccount, { userId: userId(accountId) }),
      );
    },

    async revokeStaffAccount(accountId, reason) {
      await explainingConflicts(() =>
        client.mutation(api.presentation.accounts.revokeAccount, {
          userId: userId(accountId),
          reason,
        }),
      );
    },
  };
}
