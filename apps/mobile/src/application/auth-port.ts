import type {
  AuthRole,
  AuthSession,
  DemoAccessAccount,
  InstitutionalPopulation,
} from "../domain/auth-models";

// Ingreso real con la cuenta institucional. El servidor decide el rol y la sesión sobrevive al cierre de la app.
export interface InstitutionalAuthPort {
  /** Sesión guardada en el dispositivo; `null` si no existe o el servidor ya no la reconoce. */
  restoreSession(): Promise<AuthSession | null>;
  /** `null` cuando la persona cancela o el proveedor no entrega una sesión válida. */
  signInInstitutional(population: InstitutionalPopulation): Promise<AuthSession | null>;
  logout(session: AuthSession | null): Promise<void>;
  /** Cuentas de prueba que el servidor ofrece a la sesión actual; vacío si el acceso de prueba no está activo para ella. */
  readDemoAccess(): Promise<readonly DemoAccessAccount[]>;
  /** Reemplaza la sesión actual por la de la cuenta de prueba de ese rol. */
  signInDemo(role: AuthRole): Promise<AuthSession | null>;
}

export type AuthPort = InstitutionalAuthPort;
