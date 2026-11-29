import type { PaginationOptions } from "convex/server";
import type { Doc, Id } from "../../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../../_generated/server";
import type {
  AccountReader,
  AccountStore,
  StudentReclassificationStore,
} from "../../application/accounts/ports";
import type { OwnProfileReader, OwnProfileStore } from "../../application/session/ports";
import type { AuthenticatedProfile } from "../../domain/identity/roles";

/**
 * Repositorio de cuentas (TI2-11).
 *
 * Capa de Infraestructura: único lugar que toca `ctx.db` en el flujo de
 * habilitación institucional y arranque administrativo. No decide
 * autorización ni resuelve identidad; solo persiste y recupera con los
 * índices declarados en `convex/schema.ts`, consultando los campos en el
 * orden del índice. Opera con datos ficticios.
 */

type DbReader = QueryCtx | MutationCtx;

/** Perfil vinculado a la identidad autenticada, o `null` si no existe. */
export async function findProfileByTokenIdentifier(
  ctx: DbReader,
  tokenIdentifier: string,
): Promise<Doc<"users"> | null> {
  return await ctx.db
    .query("users")
    .withIndex("by_token_identifier", (q) => q.eq("tokenIdentifier", tokenIdentifier))
    .unique();
}

/** Usuario por id, o `null` si no existe. */
export async function getUserById(
  ctx: DbReader,
  userId: Id<"users">,
): Promise<Doc<"users"> | null> {
  return await ctx.db.get(userId);
}

/** Primer perfil con ese correo, o `null` si no existe. */
export async function findUserByEmail(ctx: DbReader, email: string): Promise<Doc<"users"> | null> {
  const rows = await ctx.db
    .query("users")
    .withIndex("by_email", (q) => q.eq("email", email))
    .take(1);
  return rows[0] ?? null;
}

/** Primera cuenta administrativa existente, o `null` cuando no hay ninguna. */
export async function findExistingAdmin(ctx: DbReader): Promise<Doc<"users"> | null> {
  const rows = await ctx.db
    .query("users")
    .withIndex("by_role", (q) => q.eq("role", "admin"))
    .take(1);
  return rows[0] ?? null;
}

/**
 * Agrega el evento de habilitación al historial de la cuenta (TI4-84), con
 * el rol que tiene al habilitarse. Sin actor en la habilitación automática
 * del Estudiante y en el arranque administrativo.
 */
async function insertEnablementEvent(
  ctx: MutationCtx,
  input: {
    readonly userId: Id<"users">;
    readonly role: Doc<"users">["role"];
    readonly enabledBy?: Id<"users">;
    readonly enabledAt: number;
  },
): Promise<void> {
  await ctx.db.insert("accountEnablements", {
    userId: input.userId,
    role: input.role,
    ...(input.enabledBy === undefined ? {} : { enabledBy: input.enabledBy }),
    enabledAt: input.enabledAt,
  });
}

/**
 * Siembra el evento de una cuenta anterior al historial (TI4-84) a partir de
 * los campos de `users`, sin inventar actor ni fecha: la habilitación con su
 * fecha y su actor, si lo tiene, y la revocación solo si la cuenta está
 * revocada y su fecha es posterior a la habilitación. No escribe si la cuenta
 * ya tiene eventos o nunca se habilitó. Devuelve si sembró.
 *
 * La usan la migración `seedAccountEnablements` y cada escritura de la cuenta
 * antes de cambiar la fila, así habilitar, revocar o corregir el rol de una
 * cuenta antigua antes de la migración no pierde lo que la fila guardaba.
 */
export async function seedLegacyEnablementEvent(
  ctx: MutationCtx,
  user: Doc<"users">,
): Promise<boolean> {
  if (user.enabledAt === undefined) return false;
  const existing = await ctx.db
    .query("accountEnablements")
    .withIndex("by_user_and_enabledAt", (q) => q.eq("userId", user._id))
    .first();
  if (existing !== null) return false;
  const revoked =
    user.institutionalStatus === "disabled" &&
    user.revokedAt !== undefined &&
    user.revokedAt >= user.enabledAt;
  await ctx.db.insert("accountEnablements", {
    userId: user._id,
    role: user.role,
    ...(user.enabledBy === undefined ? {} : { enabledBy: user.enabledBy }),
    enabledAt: user.enabledAt,
    ...(revoked && user.revokedBy !== undefined ? { revokedBy: user.revokedBy } : {}),
    ...(revoked ? { revokedAt: user.revokedAt } : {}),
  });
  return true;
}

/**
 * Cierra el evento de habilitación abierto más reciente de la cuenta
 * (TI4-84). Quien llama siembra antes el evento de una cuenta anterior al
 * historial con `seedLegacyEnablementEvent`; sin evento abierto no escribe.
 */
async function closeOpenEnablementEvent(
  ctx: MutationCtx,
  input: {
    readonly userId: Id<"users">;
    readonly revokedBy?: Id<"users">;
    readonly revokedAt: number;
    readonly reason?: string;
  },
): Promise<void> {
  const latest = await ctx.db
    .query("accountEnablements")
    .withIndex("by_user_and_enabledAt", (q) => q.eq("userId", input.userId))
    .order("desc")
    .first();
  if (latest === null || latest.revokedAt !== undefined) return;
  await ctx.db.patch(latest._id, {
    ...(input.revokedBy === undefined ? {} : { revokedBy: input.revokedBy }),
    revokedAt: input.revokedAt,
    ...(input.reason === undefined ? {} : { revocationReason: input.reason }),
  });
}

/**
 * Marca la cuenta como habilitada con su auditoría.
 *
 * Fija `institutionalStatus` en `enabled` junto al actor administrador y la
 * fecha de la operación, y agrega el evento al historial (TI4-84). No cambia
 * el rol: la habilitación jamás convierte una cuenta en Administradora.
 */
export async function patchEnablement(
  ctx: MutationCtx,
  input: {
    readonly userId: Id<"users">;
    readonly enabledBy: Id<"users">;
    readonly enabledAt: number;
  },
): Promise<void> {
  const profile = await ctx.db.get(input.userId);
  if (profile === null) throw new Error("La cuenta a habilitar no existe.");
  // Una cuenta anterior al historial conserva su habilitación y revocación previas.
  await seedLegacyEnablementEvent(ctx, profile);
  await ctx.db.patch(input.userId, {
    institutionalStatus: "enabled",
    enabledBy: input.enabledBy,
    enabledAt: input.enabledAt,
  });
  await insertEnablementEvent(ctx, { ...input, role: profile.role });
}

/**
 * Marca la cuenta profesional o administrativa como revocada (TI2-137).
 *
 * Fija `institutionalStatus` en `disabled` junto al actor administrador y la
 * fecha de la operación, y cierra el evento abierto del historial con el
 * motivo, si lo hay (TI4-84). Conserva `enabledBy`/`enabledAt` y no cambia el
 * rol. La cuenta revocada deja de operar en la petición siguiente porque ya
 * no cumple `institutionalStatus === "enabled"`.
 */
export async function patchRevocation(
  ctx: MutationCtx,
  input: {
    readonly userId: Id<"users">;
    readonly revokedBy: Id<"users">;
    readonly revokedAt: number;
    readonly reason?: string;
  },
): Promise<void> {
  const profile = await ctx.db.get(input.userId);
  if (profile === null) throw new Error("La cuenta a revocar no existe.");
  // Una cuenta anterior al historial abre su evento antes de cerrarlo con el motivo.
  await seedLegacyEnablementEvent(ctx, profile);
  await ctx.db.patch(input.userId, {
    institutionalStatus: "disabled",
    revokedBy: input.revokedBy,
    revokedAt: input.revokedAt,
  });
  await closeOpenEnablementEvent(ctx, input);
}

/** Historial de habilitaciones de la cuenta, de la más reciente a la más antigua (TI4-84). */
export async function paginateAccountEnablements(
  ctx: DbReader,
  userId: Id<"users">,
  paginationOpts: PaginationOptions,
) {
  return await ctx.db
    .query("accountEnablements")
    .withIndex("by_user_and_enabledAt", (q) => q.eq("userId", userId))
    .order("desc")
    .paginate(paginationOpts);
}

/** Página de cuentas de personal para el listado administrativo (TI2-137). */
export async function paginateStaffAccounts(
  ctx: DbReader,
  role: "professional" | "admin",
  paginationOpts: PaginationOptions,
) {
  return await ctx.db
    .query("users")
    .withIndex("by_role", (q) => q.eq("role", role))
    .paginate(paginationOpts);
}

/**
 * Página de cuentas practicantes para la gestión del Profesional (TI2-170).
 *
 * Solo persistencia: la autorización vive en el caso de uso, que admite al
 * profesional de personal vigente y al administrador vigente. Devuelve las
 * filas tal como las entrega el índice `by_role`, sin filtrar en memoria.
 */
export async function paginateInternAccounts(ctx: DbReader, paginationOpts: PaginationOptions) {
  return await ctx.db
    .query("users")
    .withIndex("by_role", (q) => q.eq("role", "intern"))
    .paginate(paginationOpts);
}

/** Adaptador del puerto `AccountReader` para consultas y mutations. */
export function accountReader(ctx: DbReader): AccountReader {
  return {
    findProfileByTokenIdentifier: (tokenIdentifier) =>
      findProfileByTokenIdentifier(ctx, tokenIdentifier),
    getUserById: (userId) => getUserById(ctx, userId),
    findUserByEmail: (email) => findUserByEmail(ctx, email),
    findExistingAdmin: () => findExistingAdmin(ctx),
    paginateStaffAccounts: (role, paginationOpts) =>
      paginateStaffAccounts(ctx, role, paginationOpts),
    paginateInternAccounts: (paginationOpts) => paginateInternAccounts(ctx, paginationOpts),
    paginateAccountEnablements: (userId, paginationOpts) =>
      paginateAccountEnablements(ctx, userId, paginationOpts),
  };
}

/**
 * Adaptador del puerto `AccountStore`: las lecturas de `accountReader` y las
 * escrituras con el mismo `ctx` de la mutation.
 */
export function accountStore(ctx: MutationCtx): AccountStore {
  return {
    ...accountReader(ctx),
    patchEnablement: (input) => patchEnablement(ctx, input),
    patchRevocation: (input) => patchRevocation(ctx, input),
    insertBootstrapAdmin: (input) => insertBootstrapAdmin(ctx, input),
    promoteToBootstrapAdmin: (input) => promoteToBootstrapAdmin(ctx, input),
  };
}

/** Perfil propio mínimo que ven la interfaz y los casos de uso de sesión. */
function toAuthenticatedProfile(profile: Doc<"users">): AuthenticatedProfile {
  return {
    fullName: profile.fullName,
    email: profile.email,
    role: profile.role,
    institutionalStatus: profile.institutionalStatus,
    accountStatus: profile.accountStatus,
  };
}

/** Adaptador del puerto `OwnProfileReader` (TI2-10, TI2-182). */
export function ownProfileReader(ctx: DbReader): OwnProfileReader {
  return {
    findByTokenIdentifier: async (tokenIdentifier) => {
      const profile = await findProfileByTokenIdentifier(ctx, tokenIdentifier);
      return profile === null ? null : toAuthenticatedProfile(profile);
    },
  };
}

/**
 * Adaptador del puerto `OwnProfileStore` (TI2-182). La habilitación
 * automática del Estudiante deja `enabledAt` sin `enabledBy`, igual que el
 * arranque: no hubo un administrador que actuara.
 */
export function ownProfileStore(ctx: MutationCtx): OwnProfileStore {
  return {
    ...ownProfileReader(ctx),
    isEmailRegistered: async (email) => (await findUserByEmail(ctx, email)) !== null,
    create: async (profile) => {
      const userId = await ctx.db.insert("users", {
        email: profile.email,
        fullName: profile.fullName,
        role: profile.role,
        institutionalStatus: profile.institutionalStatus,
        accountStatus: profile.accountStatus,
        tokenIdentifier: profile.tokenIdentifier,
        ...(profile.enabledAt === undefined ? {} : { enabledAt: profile.enabledAt }),
      });
      // La habilitación automática del Estudiante abre su evento sin actor (TI4-84).
      if (profile.enabledAt !== undefined) {
        await insertEnablementEvent(ctx, {
          userId,
          role: profile.role,
          enabledAt: profile.enabledAt,
        });
      }
      return {
        fullName: profile.fullName,
        email: profile.email,
        role: profile.role,
        institutionalStatus: profile.institutionalStatus,
        accountStatus: profile.accountStatus,
      };
    },
  };
}

/**
 * Convierte el perfil del primer ingreso en la cuenta administrativa inicial
 * (TI2-11, TI4-84): rol `admin`, habilitada y vigente, con la fecha del
 * arranque y sin actor, y abre su evento en el historial como el arranque
 * desde cero.
 */
async function promoteToBootstrapAdmin(
  ctx: MutationCtx,
  input: { readonly userId: Id<"users">; readonly fullName: string; readonly enabledAt: number },
): Promise<void> {
  await ctx.db.patch(input.userId, {
    role: "admin",
    fullName: input.fullName,
    institutionalStatus: "enabled",
    accountStatus: "active",
    enabledAt: input.enabledAt,
  });
  await insertEnablementEvent(ctx, {
    userId: input.userId,
    role: "admin",
    enabledAt: input.enabledAt,
  });
}

/** Crea la cuenta administrativa inicial del entorno, ya habilitada. */
export async function insertBootstrapAdmin(
  ctx: MutationCtx,
  input: {
    readonly email: string;
    readonly fullName: string;
    readonly tokenIdentifier: string;
    readonly enabledAt: number;
  },
): Promise<Id<"users">> {
  const userId = await ctx.db.insert("users", {
    email: input.email,
    fullName: input.fullName,
    role: "admin",
    institutionalStatus: "enabled",
    accountStatus: "active",
    tokenIdentifier: input.tokenIdentifier,
    enabledAt: input.enabledAt,
  });
  // El arranque no tiene actor: el evento queda sin `enabledBy` (TI4-84).
  await insertEnablementEvent(ctx, { userId, role: "admin", enabledAt: input.enabledAt });
  return userId;
}

/**
 * Adaptador del puerto `StudentReclassificationStore` (TI2-182). Quita
 * `enabledAt` porque la habilitación automática del Estudiante no vale para
 * el rol nuevo, que espera la suya con actor y fecha, y cierra su evento del
 * historial (TI4-84).
 */
export function studentReclassificationStore(ctx: MutationCtx): StudentReclassificationStore {
  return {
    findAccount: async (userId) => {
      const profile = await ctx.db.get(userId);
      return profile === null ? null : { role: profile.role, email: profile.email };
    },
    hasStudentActivity: async (userId) => {
      const request = await ctx.db
        .query("requests")
        .withIndex("by_student", (q) => q.eq("studentId", userId))
        .first();
      if (request !== null) return true;
      const accompaniment = await ctx.db
        .query("accompaniments")
        .withIndex("by_student", (q) => q.eq("studentId", userId))
        .first();
      return accompaniment !== null;
    },
    markPending: async (userId, role) => {
      const profile = await ctx.db.get(userId);
      if (profile !== null) await seedLegacyEnablementEvent(ctx, profile);
      await ctx.db.patch(userId, {
        role,
        institutionalStatus: "pending",
        enabledAt: undefined,
      });
      // La habilitación automática como Estudiante termina sin actor: la
      // corrección del rol no es una revocación de una persona (TI4-84).
      await closeOpenEnablementEvent(ctx, {
        userId,
        revokedAt: Date.now(),
        reason: "Corrección del rol creado en el primer ingreso.",
      });
    },
  };
}
