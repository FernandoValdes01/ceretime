import type { UserIdentity } from "convex/server";

/**
 * Identidad mínima para una operación interna auditada (TI2-176).
 *
 * La acción pública entrega solo `tokenIdentifier`; los casos de uso de
 * cuentas y asignaciones leen ese campo y no el resto del perfil de
 * autenticación. Vive en Aplicación (no en Presentación) para que
 * `convex/operations/*` pueda usarlo sin importar del borde de Presentación.
 */
export function identityFromTokenIdentifier(tokenIdentifier: string | null): UserIdentity | null {
  return tokenIdentifier === null ? null : { tokenIdentifier, subject: "", issuer: "" };
}
