import { v, type Infer } from "convex/values";
import { internal } from "../_generated/api";
import { action } from "../_generated/server";
import {
  coordinateAuditConsultationUseCase,
  coordinateSensitiveAccessAuditUseCase,
} from "../application/audit/use_cases";
import {
  auditActionUnion,
  auditActorRoleUnion,
  auditCategoryUnion,
  auditContractVersionLiteral,
  auditOutcomeUnion,
  auditResourceTypeUnion,
  auditResultUnion,
} from "../infrastructure/validators";
import { sensitiveAccessTargetValidator } from "../operations/audit";
import { unwrapApiResult } from "./session";

/**
 * Borde de Presentación: consulta paginada de auditoría por rol y registro
 * verificado de accesos relevantes y rechazos (TI2-176).
 *
 * Adaptador delgado bajo `api.presentation.audit`: valida la entrada con
 * validadores Convex, obtiene la identidad en el servidor con
 * `ctx.auth.getUserIdentity()` y delega en `convex/application/audit/`.
 *
 * Se implementa como `action` porque Convex no permite escribir en una `query`
 * y aborta las escrituras de una `mutation` cuando lanza error: así cualquier
 * intento desde un rol sin permiso persiste su rechazo en una transacción
 * interna propia antes de devolver `{ code: "unauthorized", message: "No autorizado" }`.
 *
 * Invariante de inmutabilidad: este borde no expone ninguna función para
 * editar, reemplazar ni borrar registros de auditoría, ni acepta eventos
 * declarados libremente por el cliente.
 */

const version = auditContractVersionLiteral;

const auditLogEntryValidator = v.object({
  id: v.string(),
  action: auditActionUnion,
  category: auditCategoryUnion,
  actorId: v.union(v.string(), v.null()),
  actorRole: auditActorRoleUnion,
  resourceType: auditResourceTypeUnion,
  resourceId: v.union(v.string(), v.null()),
  result: auditResultUnion,
  outcome: auditOutcomeUnion,
  occurredAt: v.number(),
});

const auditLogPageValidator = v.object({
  items: v.array(auditLogEntryValidator),
  hasMore: v.boolean(),
  nextCursor: v.union(v.string(), v.null()),
  version,
});

type PublicAuditLogPage = Infer<typeof auditLogPageValidator>;

/**
 * Consulta paginada de la bitácora de auditoría. Solo Administrador con cuenta
 * habilitada y vigente; cualquier otro rol o cuenta sin vigencia recibe
 * `unauthorized` y el rechazo queda registrado en la bitácora.
 */
export const listAuditEvents = action({
  args: {
    from: v.optional(v.string()),
    to: v.optional(v.string()),
    action: v.optional(auditActionUnion),
    category: v.optional(auditCategoryUnion),
    resourceType: v.optional(auditResourceTypeUnion),
    outcome: v.optional(auditOutcomeUnion),
    actorRole: v.optional(auditActorRoleUnion),
    limit: v.optional(v.number()),
    cursor: v.optional(v.union(v.string(), v.null())),
    version,
  },
  returns: auditLogPageValidator,
  handler: async (ctx, { version: _version, ...filters }): Promise<PublicAuditLogPage> => {
    const identity = await ctx.auth.getUserIdentity();
    const result = await coordinateAuditConsultationUseCase(
      {
        evaluate: (input) =>
          ctx.runQuery(internal.operations.audit.evaluateAuditConsultation, input),
        audit: {
          recordAudit: async (event) => {
            await ctx.runMutation(internal.operations.audit.recordAuditEvent, event);
          },
        },
      },
      {
        tokenIdentifier: identity?.tokenIdentifier ?? null,
        ...filters,
      },
    );
    const page = unwrapApiResult(result);
    return { ...page, items: [...page.items] };
  },
});

/**
 * Evalúa y registra en el servidor un acceso relevante (o su rechazo) contra
 * las políticas canónicas del backend. El cliente nunca declara `actorId` ni
 * `result`: si el servidor deniega el acceso, el rechazo queda registrado y
 * la llamada devuelve `unauthorized`.
 */
export const recordSensitiveAccess = action({
  args: {
    target: sensitiveAccessTargetValidator,
    version,
  },
  returns: v.object({ recorded: v.literal(true) }),
  handler: async (ctx, args): Promise<{ readonly recorded: true }> => {
    const identity = await ctx.auth.getUserIdentity();
    const result = await coordinateSensitiveAccessAuditUseCase(
      {
        evaluator: {
          evaluate: (input) =>
            ctx.runQuery(internal.operations.audit.evaluateSensitiveAccess, input),
        },
        audit: {
          recordAudit: async (event) => {
            await ctx.runMutation(internal.operations.audit.recordAuditEvent, event);
          },
        },
        now: Date.now,
      },
      {
        tokenIdentifier: identity?.tokenIdentifier ?? null,
        target: args.target,
      },
    );
    return unwrapApiResult(result);
  },
});
