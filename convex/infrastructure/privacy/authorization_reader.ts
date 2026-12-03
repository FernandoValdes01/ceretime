import type { QueryCtx } from "../../_generated/server";
import { authorizationReader } from "../accompaniments/repository";
import { privacyBlockReader } from "./repository";

/**
 * Lector de autorización con bloqueos de privacidad (TI2-168).
 *
 * Combina el lector de acompañamientos con el de `privacyBlocks`. Es el único
 * punto donde los bloqueos se conectan a las consultas y cambios: los casos de
 * uso siguen recibiendo el mismo `AuthorizationReader`, ahora con el método
 * opcional `listActivePrivacyBlocks` poblado. Vive en Infraestructura para que
 * `operations` y Presentación lo compongan sin que una capa interna dependa del
 * borde público.
 */
export function privacyAwareAuthorizationReader(ctx: QueryCtx) {
  const base = authorizationReader(ctx);
  const blocks = privacyBlockReader(ctx);
  return {
    ...base,
    listActivePrivacyBlocks: (subjectId: string, now: number) =>
      blocks.listActiveBlocksForSubject(subjectId, now),
  };
}
