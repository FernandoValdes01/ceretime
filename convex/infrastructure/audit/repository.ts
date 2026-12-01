import type { PaginationOptions } from "convex/server";
import type { Doc, Id } from "../../_generated/dataModel";
import type { MutationCtx, QueryCtx } from "../../_generated/server";
import type { AppointmentAuditRecorder } from "../../application/appointments/audit";
import type {
  AuditActorReader,
  AuditEventRecorder,
  AuditLogPage,
  AuditLogQuery,
  AuditLogReader,
} from "../../application/audit/ports";
import {
  APPOINTMENT_STATUS_VALUES,
  type AppointmentStatus,
} from "../../domain/appointments/appointment";
import {
  isAppointmentAuditAction,
  toAppointmentAuditEvent,
  type AppointmentAuditEvent,
} from "../../domain/appointments/audit";
import {
  AUDIT_CONTRACT_VERSION,
  encodeAuditCursor,
  matchesAuditEntryFilters,
  parseAuditCursor,
  toAuditEvent,
  toPublicAuditLogEntry,
  type AuditCursor,
  type AuditEventInput,
  type PublicAuditLogEntry,
} from "../../domain/audit/audit";
import type { Role } from "../../domain/identity/roles";
import { findProfileByTokenIdentifier } from "../accounts/repository";

/**
 * Repositorio único de la bitácora de auditoría (TI2-128, extendido TI2-176).
 *
 * Capa de Infraestructura: único lugar que toca `ctx.db` para
 * `appointmentAuditEvents`. Es estrictamente append-only: solo inserta y
 * consulta de forma paginada y acotada; no exporta funciones para modificar,
 * reemplazar ni borrar filas.
 *
 * Todo evento se reconstruye campo por campo con el dominio puro
 * (`toAppointmentAuditEvent` o `toAuditEvent`), de modo que ningún campo extra
 * ni contenido sensible (motivos, notas, necesidades, nombres o correos) llega
 * a la base.
 *
 * Opera con datos ficticios.
 */

/** Contexto con lectura de base de datos (consultas y mutaciones). */
type DbReader = QueryCtx | MutationCtx;

/** Tope acotado de filas de índice escaneadas por cada página de consulta. */
const AUDIT_SCAN_BATCH_SIZE = 200;

function isAppointmentStatus(value: string): value is AppointmentStatus {
  return (APPOINTMENT_STATUS_VALUES as readonly string[]).includes(value);
}

/**
 * Inserta un evento mínimo de cambio de agenda (TI2-128) en la transacción del
 * cambio, conservando exactamente sus cinco campos persistidos.
 *
 * La atención y el actor deben existir: una referencia inválida lanza error
 * para abortar la mutation completa, así el cambio no queda sin su evento.
 */
export async function recordAppointmentAuditEvent(
  ctx: MutationCtx,
  input: AppointmentAuditEvent,
): Promise<Id<"appointmentAuditEvents">> {
  const event = toAppointmentAuditEvent(input);
  const appointmentId = ctx.db.normalizeId("appointments", event.appointmentId);
  const actorId = ctx.db.normalizeId("users", event.actorId);
  if (
    appointmentId === null ||
    actorId === null ||
    (await ctx.db.get(appointmentId)) === null ||
    (await ctx.db.get(actorId)) === null
  ) {
    throw new Error("El evento de auditoría tiene una referencia inválida.");
  }
  return await ctx.db.insert("appointmentAuditEvents", {
    action: event.action,
    actorId,
    appointmentId,
    result: event.result,
    occurredAt: event.occurredAt,
  });
}

/** Adaptador del puerto de Aplicación de TI2-128 sobre la transacción de la mutation. */
export function appointmentAuditRecorder(ctx: MutationCtx): AppointmentAuditRecorder {
  return {
    recordAppointmentAudit: async (event) => {
      await recordAppointmentAuditEvent(ctx, event);
    },
  };
}

/**
 * Inserta un evento extendido de auditoría (TI2-176) en `appointmentAuditEvents`.
 *
 * Valida la forma en el dominio puro (`toAuditEvent`) y comprueba la existencia
 * de `actorId` y `appointmentId` cuando se suministran. Nunca acepta texto
 * libre ni contenido sensible.
 */
export async function recordAuditEvent(
  ctx: MutationCtx,
  input: AuditEventInput,
): Promise<Id<"appointmentAuditEvents">> {
  const event = toAuditEvent(input);

  let actorId: Id<"users"> | undefined;
  if (event.actorId !== undefined) {
    const normalizedActorId = ctx.db.normalizeId("users", event.actorId);
    if (normalizedActorId === null || (await ctx.db.get(normalizedActorId)) === null) {
      throw new Error("El evento de auditoría tiene una referencia inválida.");
    }
    actorId = normalizedActorId;
  }

  let appointmentId: Id<"appointments"> | undefined;
  if (event.appointmentId !== undefined) {
    const normalizedAppointmentId = ctx.db.normalizeId("appointments", event.appointmentId);
    if (normalizedAppointmentId === null || (await ctx.db.get(normalizedAppointmentId)) === null) {
      throw new Error("El evento de auditoría tiene una referencia inválida.");
    }
    appointmentId = normalizedAppointmentId;
  }

  return await ctx.db.insert("appointmentAuditEvents", {
    action: event.action,
    ...(actorId === undefined ? {} : { actorId }),
    actorRole: event.actorRole,
    ...(appointmentId === undefined ? {} : { appointmentId }),
    resourceType: event.resourceType,
    ...(event.resourceId === undefined ? {} : { resourceId: event.resourceId }),
    result: event.result,
    occurredAt: event.occurredAt,
  });
}

/** Adaptador del puerto `AuditEventRecorder` sobre la transacción de la mutation. */
export function auditEventRecorder(ctx: MutationCtx): AuditEventRecorder {
  return {
    recordAudit: async (event) => {
      await recordAuditEvent(ctx, event);
    },
  };
}

/** Adaptador del puerto `AuditActorReader` que resuelve el actor desde `users`. */
export function auditActorReader(ctx: DbReader): AuditActorReader<Id<"users">> {
  return {
    findByTokenIdentifier: async (tokenIdentifier) => {
      const profile = await findProfileByTokenIdentifier(ctx, tokenIdentifier);
      if (profile === null) return null;
      return {
        id: profile._id,
        role: profile.role,
        institutionalStatus: profile.institutionalStatus,
        accountStatus: profile.accountStatus,
      };
    },
  };
}

/** Evento guardado con su identificador, en la forma de agenda de TI2-128. */
export type StoredAppointmentAuditEvent = AppointmentAuditEvent & {
  readonly id: Id<"appointmentAuditEvents">;
};

function toStoredAppointmentAuditEvent(
  row: Doc<"appointmentAuditEvents">,
): StoredAppointmentAuditEvent | null {
  if (
    !isAppointmentAuditAction(row.action) ||
    row.actorId === undefined ||
    row.appointmentId === undefined ||
    !isAppointmentStatus(row.result)
  ) {
    return null;
  }
  return {
    id: row._id,
    action: row.action,
    actorId: row.actorId,
    appointmentId: row.appointmentId,
    result: row.result,
    occurredAt: row.occurredAt,
  };
}

/** Página del historial de la atención, en orden de ocurrencia (TI2-128). */
export async function paginateAppointmentAuditEvents(
  ctx: DbReader,
  appointmentId: Id<"appointments">,
  paginationOpts: PaginationOptions,
) {
  const result = await ctx.db
    .query("appointmentAuditEvents")
    .withIndex("by_appointmentId_and_occurredAt", (q) => q.eq("appointmentId", appointmentId))
    .order("asc")
    .paginate(paginationOpts);
  const page = result.page
    .map(toStoredAppointmentAuditEvent)
    .filter((entry): entry is StoredAppointmentAuditEvent => entry !== null);
  return { ...result, page };
}

/** Página de cambios de agenda hechos por un actor, del más reciente al más antiguo (TI2-128). */
export async function paginateAppointmentAuditEventsByActor(
  ctx: DbReader,
  actorId: Id<"users">,
  paginationOpts: PaginationOptions,
) {
  const result = await ctx.db
    .query("appointmentAuditEvents")
    .withIndex("by_actorId_and_occurredAt", (q) => q.eq("actorId", actorId))
    .order("desc")
    .paginate(paginationOpts);
  const page = result.page
    .map(toStoredAppointmentAuditEvent)
    .filter((entry): entry is StoredAppointmentAuditEvent => entry !== null);
  return { ...result, page };
}

type OccurredAtBounds = {
  readonly startAt?: number;
  readonly upperBound?: { readonly value: number; readonly inclusive: boolean };
};

function computeOccurredAtBounds(
  query: Pick<AuditLogQuery, "startAt" | "endAt">,
  cursor: AuditCursor | null,
): OccurredAtBounds | "empty" {
  let upperBound: { readonly value: number; readonly inclusive: boolean } | undefined;
  if (query.endAt !== undefined) {
    upperBound = { value: query.endAt, inclusive: false };
  }
  if (cursor !== null) {
    if (upperBound === undefined || cursor.occurredAt < upperBound.value) {
      upperBound = { value: cursor.occurredAt, inclusive: true };
    }
  }
  if (query.startAt !== undefined && upperBound !== undefined) {
    if (
      upperBound.inclusive ? upperBound.value < query.startAt : upperBound.value <= query.startAt
    ) {
      return "empty";
    }
  }
  return {
    ...(query.startAt === undefined ? {} : { startAt: query.startAt }),
    ...(upperBound === undefined ? {} : { upperBound }),
  };
}

function isAfterDescCursor(row: Doc<"appointmentAuditEvents">, cursor: AuditCursor): boolean {
  if (row.occurredAt !== cursor.occurredAt) {
    return row.occurredAt < cursor.occurredAt;
  }
  if (row._creationTime !== cursor.creationTime) {
    return row._creationTime < cursor.creationTime;
  }
  return row._id < cursor.id;
}

function rowToCursor(row: Doc<"appointmentAuditEvents">): string {
  return encodeAuditCursor({
    occurredAt: row.occurredAt,
    creationTime: row._creationTime,
    id: row._id,
  });
}

async function queryIndexedAuditBatch(
  ctx: DbReader,
  query: AuditLogQuery,
  bounds: OccurredAtBounds,
): Promise<Doc<"appointmentAuditEvents">[]> {
  if (query.action !== undefined) {
    const action = query.action;
    return await ctx.db
      .query("appointmentAuditEvents")
      .withIndex("by_action_and_occurredAt", (q) => {
        const eq = q.eq("action", action);
        if (bounds.startAt !== undefined && bounds.upperBound !== undefined) {
          return bounds.upperBound.inclusive
            ? eq.gte("occurredAt", bounds.startAt).lte("occurredAt", bounds.upperBound.value)
            : eq.gte("occurredAt", bounds.startAt).lt("occurredAt", bounds.upperBound.value);
        }
        if (bounds.startAt !== undefined) {
          return eq.gte("occurredAt", bounds.startAt);
        }
        if (bounds.upperBound !== undefined) {
          return bounds.upperBound.inclusive
            ? eq.lte("occurredAt", bounds.upperBound.value)
            : eq.lt("occurredAt", bounds.upperBound.value);
        }
        return eq;
      })
      .order("desc")
      .take(AUDIT_SCAN_BATCH_SIZE);
  }

  if (query.outcome === "denied" || query.category === "rejection") {
    return await ctx.db
      .query("appointmentAuditEvents")
      .withIndex("by_result_and_occurredAt", (q) => {
        const eq = q.eq("result", "denied");
        if (bounds.startAt !== undefined && bounds.upperBound !== undefined) {
          return bounds.upperBound.inclusive
            ? eq.gte("occurredAt", bounds.startAt).lte("occurredAt", bounds.upperBound.value)
            : eq.gte("occurredAt", bounds.startAt).lt("occurredAt", bounds.upperBound.value);
        }
        if (bounds.startAt !== undefined) {
          return eq.gte("occurredAt", bounds.startAt);
        }
        if (bounds.upperBound !== undefined) {
          return bounds.upperBound.inclusive
            ? eq.lte("occurredAt", bounds.upperBound.value)
            : eq.lt("occurredAt", bounds.upperBound.value);
        }
        return eq;
      })
      .order("desc")
      .take(AUDIT_SCAN_BATCH_SIZE);
  }

  // Las filas heredadas de TI2-128 no guardan `resourceType` (son de atención),
  // así que el índice `by_resourceType_and_occurredAt` se usa para todos los
  // recursos distintos de `appointment`; para `appointment` se recorre
  // `by_occurredAt` para no omitir registros anteriores.
  if (query.resourceType !== undefined && query.resourceType !== "appointment") {
    const resourceType = query.resourceType;
    return await ctx.db
      .query("appointmentAuditEvents")
      .withIndex("by_resourceType_and_occurredAt", (q) => {
        const eq = q.eq("resourceType", resourceType);
        if (bounds.startAt !== undefined && bounds.upperBound !== undefined) {
          return bounds.upperBound.inclusive
            ? eq.gte("occurredAt", bounds.startAt).lte("occurredAt", bounds.upperBound.value)
            : eq.gte("occurredAt", bounds.startAt).lt("occurredAt", bounds.upperBound.value);
        }
        if (bounds.startAt !== undefined) {
          return eq.gte("occurredAt", bounds.startAt);
        }
        if (bounds.upperBound !== undefined) {
          return bounds.upperBound.inclusive
            ? eq.lte("occurredAt", bounds.upperBound.value)
            : eq.lt("occurredAt", bounds.upperBound.value);
        }
        return eq;
      })
      .order("desc")
      .take(AUDIT_SCAN_BATCH_SIZE);
  }

  return await ctx.db
    .query("appointmentAuditEvents")
    .withIndex("by_occurredAt", (q) => {
      if (bounds.startAt !== undefined && bounds.upperBound !== undefined) {
        return bounds.upperBound.inclusive
          ? q.gte("occurredAt", bounds.startAt).lte("occurredAt", bounds.upperBound.value)
          : q.gte("occurredAt", bounds.startAt).lt("occurredAt", bounds.upperBound.value);
      }
      if (bounds.startAt !== undefined) {
        return q.gte("occurredAt", bounds.startAt);
      }
      if (bounds.upperBound !== undefined) {
        return bounds.upperBound.inclusive
          ? q.lte("occurredAt", bounds.upperBound.value)
          : q.lt("occurredAt", bounds.upperBound.value);
      }
      return q;
    })
    .order("desc")
    .take(AUDIT_SCAN_BATCH_SIZE);
}

/**
 * Consulta paginada descendente de la bitácora única (`appointmentAuditEvents`),
 * usando siempre índices explícitos y lecturas acotadas sin `.collect()` ni
 * `.filter()`. Resuelve solo el `role` de filas heredadas de TI2-128 cuando
 * falta `actorRole`, sin exponer correo ni nombre.
 */
export async function paginateAuditLog(ctx: DbReader, query: AuditLogQuery): Promise<AuditLogPage> {
  const parsedCursor = query.cursor === null ? null : parseAuditCursor(query.cursor);
  if (query.cursor !== null && parsedCursor === null) {
    return {
      items: [],
      hasMore: false,
      nextCursor: null,
      version: AUDIT_CONTRACT_VERSION,
    };
  }

  const bounds = computeOccurredAtBounds(query, parsedCursor);
  if (bounds === "empty") {
    return {
      items: [],
      hasMore: false,
      nextCursor: null,
      version: AUDIT_CONTRACT_VERSION,
    };
  }

  const rows = await queryIndexedAuditBatch(ctx, query, bounds);

  let candidates: readonly Doc<"appointmentAuditEvents">[] = rows;
  if (parsedCursor !== null) {
    const cursorIndex = rows.findIndex((row) => row._id === parsedCursor.id);
    candidates =
      cursorIndex >= 0
        ? rows.slice(cursorIndex + 1)
        : rows.filter((row) => isAfterDescCursor(row, parsedCursor));
  }

  const roleCache = new Map<Id<"users">, Role | undefined>();
  const items: PublicAuditLogEntry[] = [];
  let lastMatchedRow: Doc<"appointmentAuditEvents"> | null = null;
  let hasMore = false;
  let nextCursor: string | null = null;

  for (const row of candidates) {
    let resolvedRole: Role | undefined;
    if (row.actorRole === undefined && row.actorId !== undefined) {
      if (roleCache.has(row.actorId)) {
        resolvedRole = roleCache.get(row.actorId);
      } else {
        const user = await ctx.db.get(row.actorId);
        resolvedRole = user?.role;
        roleCache.set(row.actorId, resolvedRole);
      }
    }

    const entry = toPublicAuditLogEntry(
      {
        id: row._id,
        action: row.action,
        actorId: row.actorId,
        actorRole: row.actorRole,
        appointmentId: row.appointmentId,
        resourceType: row.resourceType,
        resourceId: row.resourceId,
        result: row.result,
        occurredAt: row.occurredAt,
      },
      resolvedRole,
    );

    if (!matchesAuditEntryFilters(entry, query)) {
      continue;
    }

    if (items.length < query.limit) {
      items.push(entry);
      lastMatchedRow = row;
    } else {
      hasMore = true;
      nextCursor = lastMatchedRow === null ? null : rowToCursor(lastMatchedRow);
      break;
    }
  }

  if (!hasMore && rows.length === AUDIT_SCAN_BATCH_SIZE) {
    const tailRow = rows[rows.length - 1];
    if (tailRow !== undefined && (parsedCursor === null || tailRow._id !== parsedCursor.id)) {
      hasMore = true;
      nextCursor = rowToCursor(tailRow);
    }
  }

  return {
    items,
    hasMore,
    nextCursor,
    version: AUDIT_CONTRACT_VERSION,
  };
}

/** Adaptador del puerto `AuditLogReader` sobre `QueryCtx`. */
export function auditLogReader(ctx: DbReader): AuditLogReader {
  return {
    listAuditEvents: (query) => paginateAuditLog(ctx, query),
  };
}
