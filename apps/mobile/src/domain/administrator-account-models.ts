// Cuentas de personal que el Administrador habilita y revoca. Las de Practicante entran por el
// Profesional, no por esta vía.
export type StaffRole = "professional" | "admin";

export type StaffAccountStatus = "pending" | "enabled" | "revoked";

export interface StaffAccount {
  readonly id: string;
  readonly displayName: string;
  readonly email: string;
  readonly role: StaffRole;
  readonly status: StaffAccountStatus;
  /** Instantes en milisegundos; la última habilitación y la última revocación conocidas. */
  readonly enabledAt?: number;
  readonly revokedAt?: number;
}

/** Un evento del historial: una habilitación y, si ya ocurrió, su revocación. */
export interface StaffAccountEnablement {
  readonly id: string;
  readonly enabledAt: number;
  readonly enabledByName?: string;
  readonly revokedAt?: number;
  readonly revokedByName?: string;
  readonly revocationReason?: string;
}

export interface StaffAccountDetail {
  readonly account: StaffAccount;
  readonly history: readonly StaffAccountEnablement[];
}

export const staffRoleLabels: Record<StaffRole, string> = {
  professional: "Profesionales",
  admin: "Administradores",
};
