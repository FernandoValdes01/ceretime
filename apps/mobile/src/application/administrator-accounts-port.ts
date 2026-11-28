// Puerto con que el Administrador consulta, habilita y revoca cuentas de personal. Las acciones no
// devuelven la cuenta: la pantalla relee del servidor y no inventa un estado que no confirmó.
import type {
  StaffAccount,
  StaffAccountDetail,
  StaffRole,
} from "../domain/administrator-account-models";

export interface AdministratorAccountsPort {
  readStaffAccounts(role: StaffRole): Promise<readonly StaffAccount[]>;
  readStaffAccount(accountId: string): Promise<StaffAccountDetail>;
  enableStaffAccount(accountId: string): Promise<void>;
  revokeStaffAccount(accountId: string, reason?: string): Promise<void>;
}
