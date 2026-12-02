import { v } from "convex/values";
import {
  enableInternAccount,
  enableInternByProfessional,
  enableStaffAccount,
  enableTestProfessionalAccount,
  ensureBootstrapAdmin as ensureBootstrapAdminUseCase,
  revokeStaffAccount,
} from "../application/accounts/enablement";
import { recordOperationAudit } from "../application/audit/recorder";
import { reclassifyStudentUseCase } from "../application/accounts/reclassify_student";
import { internalMutation } from "../_generated/server";
import { accountStore, studentReclassificationStore } from "../infrastructure/accounts/repository";
import { auditActorReader, auditEventRecorder } from "../infrastructure/audit/repository";
import { requestStore } from "../infrastructure/requests/repository";
import { identityFromTokenIdentifier } from "../application/audit/identity";

/**
 * Escritura guardada de cuentas (TI2-11).
 *
 * Borde interno: valida la entrada, resuelve la identidad en el servidor y
 * delega en Aplicación, que persiste con Infraestructura. No existe función
 * pública para crear o promover Administradores: la habilitación de
 * Practicantes solo la realiza un Administrador vigente y el arranque inicial es
 * la única vía de creación administrativa, una sola vez por entorno. Opera
 * con datos ficticios.
 */

/**
 * Habilita la cuenta de un Practicante pendiente.
 *
 * Solo el Administrador con cuenta habilitada y vigente puede llamarla. Fija
 * `institutionalStatus` en `enabled` y registra actor (`enabledBy`) y fecha
 * (`enabledAt`); jamás cambia el rol ni concede acompañamientos.
 */
export const enableIntern = internalMutation({
  args: { userId: v.id("users") },
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();
    return await enableInternAccount(accountStore(ctx), identity, args);
  },
});

/**
 * Crea la cuenta administrativa inicial del entorno.
 *
 * Vía controlada y única: falla cuando ya existe un Administrador. El
 * procedimiento por entorno (valores, orden y verificación) vive en
 * `domain/accounts/enablement.md`; las semillas de desarrollo
 * (`internal.operations.users.createTestUser`) nunca se ejecutan en producción.
 */
export const ensureBootstrapAdmin = internalMutation({
  args: {
    email: v.string(),
    fullName: v.string(),
    tokenIdentifier: v.string(),
  },
  handler: async (ctx, args) => {
    return await ensureBootstrapAdminUseCase(accountStore(ctx), args);
  },
});

/**
 * Corrige a Practicante o a cuenta de prueba pendiente un perfil creado como
 * Estudiante en el primer ingreso (TI2-182).
 *
 * Para quien inició sesión antes de que el operador lo registrara con su rol:
 * `ensureMyProfile` le creó un perfil de Estudiante y `createTestUser` ya no
 * admite esa identidad. `role: "professional"` deja una cuenta de prueba,
 * porque el correo es `@alu.uct.cl`. Falla sin escribir si el perfil no es
 * Estudiante, no tiene correo `@alu.uct.cl` o ya tiene solicitudes o
 * acompañamientos. No habilita: después la habilita el profesional o el
 * Administrador con `enableIntern` o `enableTestProfessional`.
 */
export const reclassifyFirstLoginStudent = internalMutation({
  args: { userId: v.id("users"), role: v.union(v.literal("intern"), v.literal("professional")) },
  handler: async (ctx, args) => {
    return await reclassifyStudentUseCase(args, {
      accounts: studentReclassificationStore(ctx),
    });
  },
});

const apiErrorValidator = v.object({ code: v.string(), message: v.string() });
const accountIdValidator = v.object({ userId: v.id("users") });

/**
 * Resultado de una habilitación auditada (TI2-176).
 *
 * Las acciones públicas de `presentation/accounts` reciben este `ApiResult` y
 * persisten el rechazo (`denied`) en una transacción aparte antes de lanzar
 * `unauthorized`; una mutation no puede hacerlo porque el rollback borraría
 * ambas escrituras.
 */
const auditedAccountResultValidator = v.union(
  v.object({ status: v.literal("ok"), data: accountIdValidator }),
  v.object({ status: v.literal("error"), error: apiErrorValidator }),
);

/** Habilita una cuenta de practicante y audita el éxito en la misma transacción. */
export const enableInternAudited = internalMutation({
  args: { tokenIdentifier: v.union(v.string(), v.null()), userId: v.id("users") },
  returns: auditedAccountResultValidator,
  handler: async (ctx, args) => {
    const result = await enableInternByProfessional(
      accountStore(ctx),
      identityFromTokenIdentifier(args.tokenIdentifier),
      { userId: args.userId },
    );
    if (result.status === "ok") {
      await recordOperationAudit(
        { actors: auditActorReader(ctx), audit: auditEventRecorder(ctx), now: Date.now },
        {
          tokenIdentifier: args.tokenIdentifier,
          action: "account:enabled",
          resourceType: "account",
          resourceId: result.data.userId,
          result: "succeeded",
        },
      );
    }
    return result;
  },
});

/** Habilita una cuenta de prueba como profesional y audita el éxito en la misma transacción. */
export const enableTestProfessionalAudited = internalMutation({
  args: { tokenIdentifier: v.union(v.string(), v.null()), userId: v.id("users") },
  returns: auditedAccountResultValidator,
  handler: async (ctx, args) => {
    const result = await enableTestProfessionalAccount(
      accountStore(ctx),
      identityFromTokenIdentifier(args.tokenIdentifier),
      { userId: args.userId },
    );
    if (result.status === "ok") {
      await recordOperationAudit(
        { actors: auditActorReader(ctx), audit: auditEventRecorder(ctx), now: Date.now },
        {
          tokenIdentifier: args.tokenIdentifier,
          action: "account:enabled",
          resourceType: "account",
          resourceId: result.data.userId,
          result: "succeeded",
        },
      );
    }
    return result;
  },
});

/** Habilita una cuenta profesional o administrativa y audita el éxito en la misma transacción. */
export const enableAccountAudited = internalMutation({
  args: { tokenIdentifier: v.union(v.string(), v.null()), userId: v.id("users") },
  returns: auditedAccountResultValidator,
  handler: async (ctx, args) => {
    const result = await enableStaffAccount(
      accountStore(ctx),
      identityFromTokenIdentifier(args.tokenIdentifier),
      { userId: args.userId },
    );
    if (result.status === "ok") {
      await recordOperationAudit(
        { actors: auditActorReader(ctx), audit: auditEventRecorder(ctx), now: Date.now },
        {
          tokenIdentifier: args.tokenIdentifier,
          action: "account:enabled",
          resourceType: "account",
          resourceId: result.data.userId,
          result: "succeeded",
        },
      );
    }
    return result;
  },
});

/** Revoca una cuenta profesional o administrativa y audita el éxito en la misma transacción. */
export const revokeAccountAudited = internalMutation({
  args: {
    tokenIdentifier: v.union(v.string(), v.null()),
    userId: v.id("users"),
    reason: v.optional(v.string()),
  },
  returns: auditedAccountResultValidator,
  handler: async (ctx, args) => {
    const result = await revokeStaffAccount(
      accountStore(ctx),
      identityFromTokenIdentifier(args.tokenIdentifier),
      {
        userId: args.userId,
        ...(args.reason === undefined ? {} : { reason: args.reason }),
      },
      { requests: requestStore(ctx) },
    );
    if (result.status === "ok") {
      await recordOperationAudit(
        { actors: auditActorReader(ctx), audit: auditEventRecorder(ctx), now: Date.now },
        {
          tokenIdentifier: args.tokenIdentifier,
          action: "account:revoked",
          resourceType: "account",
          resourceId: result.data.userId,
          result: "succeeded",
        },
      );
    }
    return result;
  },
});
