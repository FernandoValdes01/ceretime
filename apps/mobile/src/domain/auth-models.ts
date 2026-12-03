import {
  HOSTED_DOMAIN_BY_POPULATION,
  type InstitutionalPopulation,
  type Role,
} from "../../../../convex/domain/index";

export type { InstitutionalPopulation, Role };

/** Las dos cuentas institucionales de Google: cada una pide al proveedor solo su dominio. */
export const institutionalLogins = (["estudiante", "personal"] as const).map((population) => ({
  population,
  emailSuffix: `@${HOSTED_DOMAIN_BY_POPULATION[population]}`,
}));

/** Cuenta ficticia del acceso de prueba que el servidor ofrece a quien hará la demostración. */
export interface DemoAccessAccount {
  readonly role: Role;
  readonly email: string;
}

export interface AssignedAccompanimentSummary {
  readonly id: string;
  readonly title: string;
}

export interface AuthenticatedUser {
  readonly id: string;
  readonly displayName: string;
  readonly email: string;
  readonly role: Role;
  readonly assignedAccompaniments: readonly AssignedAccompanimentSummary[];
}

export interface AuthSession {
  readonly user: AuthenticatedUser;
}
