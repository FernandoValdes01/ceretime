/// <reference types="vite/client" />
import { convexTest, type TestConvex } from "convex-test";
import { expect, test, vi } from "vitest";
import { api, internal } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import type {
  AccompanimentNeedsReader,
  AvailabilityReader,
  AvailabilityWriter,
  CompatibilitySpaceSource,
} from "../application/availability/ports";
import type { SpaceReader } from "../application/spaces/ports";
import { expandAvailabilitySlots } from "../domain/availability/availability";
import {
  LEGACY_REQUEST_PROVENANCE_CHANNEL,
  requestProvenanceChannelOf,
  toAccompanimentRequest,
} from "../domain/requests/request";
import { transitionRequest } from "../domain/requests/transition_policy";
import { assessCompatibility } from "../domain/spaces/compatibility";
import { SPACE_CATALOG_CONTRACT_VERSION } from "../domain/spaces/space";
import { toSharedFollowUpProjection } from "../domain/follow_up/follow_up";
import {
  notificationEventsForCreation,
  notificationEventsForRequestReceived,
  notificationEventsForTransition,
  notificationIdempotencyKey,
  toNotificationEvent,
  type NotificationEvent,
} from "../domain/notifications/notification";
import {
  accompanimentNeedsReader,
  accompanimentStatusWriter,
  paginateInternalNotes,
} from "../infrastructure/accompaniments/repository";
import {
  availabilityReader,
  availabilityWriter,
  MAX_ACTIVE_BLOCKS,
  MAX_EXCEPTIONS_IN_RANGE,
} from "../infrastructure/availability/repository";
import {
  appointmentAgendaReader,
  occupySlotAtomically,
} from "../infrastructure/appointments/repository";
import {
  accessNeedsFromLines,
  compatibilitySpaceSource,
  findSpaceRowByLocation,
  getSpaceRow,
  insertSpace,
  spaceReader,
} from "../infrastructure/spaces/repository";
import {
  findFollowUpRecordByAppointment,
  saveFollowUpRecord,
} from "../infrastructure/follow_up/repository";
import {
  deletePushSubscription,
  ensureNotificationDelivery,
  findNotificationDelivery,
  findPushSubscriptionsForUser,
  markNotificationEventRead,
  paginateNotificationEventsForAppointment,
  paginateNotificationEventsForRecipient,
  paginateNotificationEventsForRecipientByReadStatus,
  paginateNotificationEventsForRequest,
  recordNotificationDeliveryAttempt,
  recordNotificationEvent,
  recordNotificationEvents,
  savePushSubscription,
} from "../infrastructure/notifications/repository";
import {
  connectCalendar,
  disconnectCalendar,
  markCalendarSyncPending,
  readCalendarConnectionMetadata,
  readCalendarSyncState,
  recordCalendarSyncAttempt,
} from "../infrastructure/calendar/repository";
import {
  paginateAppointmentAuditEvents,
  paginateAppointmentAuditEventsByActor,
  paginateAuditLog,
  recordAppointmentAuditEvent,
  recordAuditEvent,
} from "../infrastructure/audit/repository";
import {
  applyPrivacyRequestTransition,
  createPrivacyBlock,
  createPrivacyRequest,
  createPrivacyRetentionException,
  extendPrivacyRequestDeadline,
  getPrivacyRequest,
  liftPrivacyBlock,
  liftPrivacyRetentionException,
  listActivePrivacyBlocksForSubject,
  listActiveRetentionExceptionsForCategory,
  listActiveRetentionExceptionsForSubject,
  listPrivacyBlocksByRequest,
  listPrivacyRetentionRules,
  listRetentionExceptionsByPrivacyRequest,
  paginateActivePrivacyBlocks,
  paginatePrivacyRequestsByDeadline,
  paginatePrivacyRequestsByRequester,
  paginatePrivacyRequestsByStatus,
  readPrivacyRetentionRule,
  recordPrivacyResponseDelivery,
  upsertPrivacyRetentionRule,
} from "../infrastructure/privacy/repository";
import {
  getRequestById,
  insertReceivedRequest,
  type ReceivedRequestExtras,
} from "../infrastructure/requests/repository";
import type { AppointmentAuditEvent } from "../domain/appointments/audit";
import schema from "../schema";

const modules = import.meta.glob("../**/*.ts");

// Las semillas guardadas solo operan con el interruptor activado, igual que
// en `users.test.ts` (aislado por archivo).
vi.stubEnv("TEST_SEEDS_ENABLED", "true");

/**
 * Database mínima de Sprint 1 (TI2-17): migraciones, índices y pruebas.
 *
 * Cada prueba parte de una base vacía (`convexTest` con el esquema real), lo
 * que demuestra que la persistencia mínima se reproduce desde cero. Se cubre
 * que cada índice declarado responde (identidad y pertenencia), la unicidad
 * de identidad y correo, la integridad de escritura de asignaciones, la
 * trazabilidad mínima de las operaciones sensibles, el aislamiento del
 * Practicante mediante consultas de persistencia y la auditoría de filas
 * legacy. Todo opera con datos ficticios.
 */

const ISSUER = "https://accounts.google.com";

function identityFor(subject: string, email: string) {
  return {
    subject,
    issuer: ISSUER,
    tokenIdentifier: `${ISSUER}|${subject}`,
    email,
    name: "Ficticio",
  };
}

type SeedRole = "student" | "professional" | "intern" | "admin";

/** Usuario ficticio persistido con identidad vinculada. */
async function seedUser(
  t: ReturnType<typeof convexTest>,
  input: {
    subject: string;
    email: string;
    role: SeedRole;
    institutionalStatus?: "enabled" | "disabled" | "pending";
    accountStatus?: "active" | "inactive";
  },
) {
  return await t.run(async (ctx) => {
    return await ctx.db.insert("users", {
      email: input.email,
      fullName: "Ficticio",
      role: input.role,
      institutionalStatus: input.institutionalStatus ?? "enabled",
      accountStatus: input.accountStatus ?? "active",
      tokenIdentifier: `${ISSUER}|${input.subject}`,
    });
  });
}

type Sprint1RequestStatus =
  | "received"
  | "under_review"
  | "awaiting_information_or_acceptance"
  | "accepted";

/** Solicitud ficticia del estudiante con fecha de creación fija. */
async function seedRequest(
  t: ReturnType<typeof convexTest>,
  studentId: Id<"users">,
  status: Sprint1RequestStatus,
) {
  return await t.run(async (ctx) => {
    return await ctx.db.insert("requests", {
      studentId,
      status,
      accessNeeds: "Necesidad de acceso ficticia",
      createdAt: 1,
    });
  });
}

/** Acompañamiento ficticio, vinculado a su solicitud cuando se conoce. */
async function seedAccompaniment(
  t: ReturnType<typeof convexTest>,
  studentId: Id<"users">,
  requestId?: Id<"requests">,
) {
  return await t.run(async (ctx) => {
    return await ctx.db.insert("accompaniments", {
      studentId,
      status: "active",
      objective: "Objetivo ficticio",
      accessNeeds: "Necesidad de acceso ficticia",
      ...(requestId === undefined ? {} : { requestId }),
    });
  });
}

/**
 * `_id` del perfil vinculado al `subject`: el `operatorId` con que el
 * operador ejecuta una migración (TI4-84). Convex no admite `--identity` en
 * funciones internas, así que el operador llega como argumento.
 */
async function operatorIdOf(t: TestConvex<typeof schema>, subject: string): Promise<Id<"users">> {
  const profile = await t.run(async (ctx) =>
    ctx.db
      .query("users")
      .withIndex("by_token_identifier", (q) => q.eq("tokenIdentifier", `${ISSUER}|${subject}`))
      .unique(),
  );
  if (profile === null) throw new Error(`No existe el perfil ficticio ${subject}`);
  return profile._id;
}

test("índices por identidad: correo, token, rol y habilitación responden lo sembrado", async () => {
  const t = convexTest(schema, modules);
  const adminId = await seedUser(t, {
    subject: "ti17-adm-1",
    email: "adm1@uct.cl",
    role: "admin",
  });
  const internId = await seedUser(t, {
    subject: "ti17-int-1",
    email: "int1@alu.uct.cl",
    role: "intern",
    institutionalStatus: "pending",
  });

  const byEmail = await t.run(async (ctx) => {
    return await ctx.db
      .query("users")
      .withIndex("by_email", (q) => q.eq("email", "adm1@uct.cl"))
      .take(1);
  });
  expect(byEmail.map((user) => user._id)).toEqual([adminId]);

  const byToken = await t.run(async (ctx) => {
    return await ctx.db
      .query("users")
      .withIndex("by_token_identifier", (q) => q.eq("tokenIdentifier", `${ISSUER}|ti17-int-1`))
      .unique();
  });
  expect(byToken?._id).toEqual(internId);

  const pending = await t.run(async (ctx) => {
    return await ctx.db
      .query("users")
      .withIndex("by_institutional_status", (q) => q.eq("institutionalStatus", "pending"))
      .take(10);
  });
  expect(pending.map((user) => user._id)).toEqual([internId]);

  const admins = await t.run(async (ctx) => {
    return await ctx.db
      .query("users")
      .withIndex("by_role", (q) => q.eq("role", "admin"))
      .take(10);
  });
  expect(admins.map((user) => user._id)).toEqual([adminId]);
});

test("unicidad de identidad: correo e identificador duplicados se rechazan", async () => {
  const t = convexTest(schema, modules);
  const profile = {
    email: "duplicado@alu.uct.cl",
    fullName: "Ficticio",
    role: "student" as const,
    institutionalStatus: "enabled" as const,
    accountStatus: "active" as const,
    tokenIdentifier: `${ISSUER}|ti17-duplicado-1`,
  };
  await t.mutation(internal.operations.users.createTestUser, profile);

  await expect(
    t.mutation(internal.operations.users.createTestUser, {
      ...profile,
      email: "otro@alu.uct.cl",
    }),
  ).rejects.toThrow("Ya existe un perfil");

  await expect(
    t.mutation(internal.operations.users.createTestUser, {
      ...profile,
      tokenIdentifier: `${ISSUER}|ti17-duplicado-2`,
    }),
  ).rejects.toThrow("Ya existe un perfil con este correo");

  await expect(
    t.mutation(internal.operations.users.createTestUser, {
      ...profile,
      email: "Duplicado@alu.uct.cl",
      tokenIdentifier: `${ISSUER}|ti17-duplicado-3`,
    }),
  ).rejects.toThrow("Ya existe un perfil con este correo");

  await expect(
    t.mutation(internal.operations.users.createTestUser, {
      ...profile,
      email: "  duplicado@alu.uct.cl  ",
      tokenIdentifier: `${ISSUER}|ti17-duplicado-4`,
    }),
  ).rejects.toThrow("Ya existe un perfil con este correo");
});

test("la semilla normaliza el correo antes de guardarlo", async () => {
  const t = convexTest(schema, modules);
  const createdId = await t.mutation(internal.operations.users.createTestUser, {
    email: "  Mezclado@alu.uct.cl  ",
    fullName: "Ficticio",
    role: "student" as const,
    institutionalStatus: "enabled" as const,
    accountStatus: "active" as const,
    tokenIdentifier: `${ISSUER}|ti17-mezclado-1`,
  });
  const stored = await t.run(async (ctx) => {
    return await ctx.db.get(createdId);
  });
  expect(stored?.email).toBe("mezclado@alu.uct.cl");
});

test("el arranque rechaza el correo de un perfil existente", async () => {
  const t = convexTest(schema, modules);
  await seedUser(t, {
    subject: "ti17-boot-pro",
    email: "previo@uct.cl",
    role: "professional",
  });

  await expect(
    t.mutation(internal.operations.accounts.ensureBootstrapAdmin, {
      email: "previo@uct.cl",
      fullName: "Ficticio",
      tokenIdentifier: `${ISSUER}|ti17-boot-nuevo`,
    }),
  ).rejects.toThrow("Ya existe un perfil con este correo");
});

test("índices por pertenencia: solicitudes propias, por estado y por ambas", async () => {
  const t = convexTest(schema, modules);
  const studentA = await seedUser(t, {
    subject: "ti17-req-a",
    email: "reqa@alu.uct.cl",
    role: "student",
  });
  const studentB = await seedUser(t, {
    subject: "ti17-req-b",
    email: "reqb@alu.uct.cl",
    role: "student",
  });
  const aReceived = await seedRequest(t, studentA, "received");
  const aReview = await seedRequest(t, studentA, "under_review");
  const bReceived = await seedRequest(t, studentB, "received");

  const ownA = await t.run(async (ctx) => {
    return await ctx.db
      .query("requests")
      .withIndex("by_student", (q) => q.eq("studentId", studentA))
      .take(10);
  });
  expect(ownA.map((request) => request._id).sort()).toEqual([aReceived, aReview].sort());

  const received = await t.run(async (ctx) => {
    return await ctx.db
      .query("requests")
      .withIndex("by_status", (q) => q.eq("status", "received"))
      .take(10);
  });
  expect(received.map((request) => request._id).sort()).toEqual([aReceived, bReceived].sort());

  const ownReceived = await t.run(async (ctx) => {
    return await ctx.db
      .query("requests")
      .withIndex("by_student_and_status", (q) =>
        q.eq("studentId", studentA).eq("status", "received"),
      )
      .take(10);
  });
  expect(ownReceived.map((request) => request._id)).toEqual([aReceived]);
});

test("trazabilidad solicitud-acompañamiento: by_request solo devuelve el vinculado", async () => {
  const t = convexTest(schema, modules);
  const student = await seedUser(t, {
    subject: "ti17-traza-est",
    email: "trazaest@alu.uct.cl",
    role: "student",
  });
  const requestId = await seedRequest(t, student, "accepted");
  const linked = await seedAccompaniment(t, student, requestId);
  const unlinked = await seedAccompaniment(t, student);

  const found = await t.run(async (ctx) => {
    return await ctx.db
      .query("accompaniments")
      .withIndex("by_request", (q) => q.eq("requestId", requestId))
      .take(10);
  });
  expect(found.map((accompaniment) => accompaniment._id)).toEqual([linked]);

  const stored = await t.run(async (ctx) => {
    return await ctx.db.get(unlinked);
  });
  expect(stored?.requestId).toBeUndefined();
});

test("integridad de asignaciones: el acompañamiento y el usuario deben existir", async () => {
  const t = convexTest(schema, modules);
  const proId = await seedUser(t, {
    subject: "ti17-miss-pro",
    email: "misspro@uct.cl",
    role: "professional",
  });
  await seedUser(t, {
    subject: "ti17-miss-boot",
    email: "missboot@uct.cl",
    role: "professional",
  });
  const intern = await seedUser(t, {
    subject: "ti17-miss-int",
    email: "missint@alu.uct.cl",
    role: "intern",
  });
  const student = await seedUser(t, {
    subject: "ti17-miss-est",
    email: "missest@alu.uct.cl",
    role: "student",
  });
  const missingAccompaniment = await t.run(async (ctx) => {
    const id = await ctx.db.insert("accompaniments", {
      studentId: student,
      status: "active",
      objective: "Temporal ficticio",
      accessNeeds: "Temporal ficticio",
    });
    await ctx.db.delete(id);
    return id;
  });
  const missingUser = await t.run(async (ctx) => {
    const id = await ctx.db.insert("users", {
      email: "temporal@alu.uct.cl",
      fullName: "Temporal Ficticio",
      role: "intern",
      institutionalStatus: "enabled",
      accountStatus: "active",
      tokenIdentifier: `${ISSUER}|ti17-miss-temporal`,
    });
    await ctx.db.delete(id);
    return id;
  });
  const accompaniment = await seedAccompaniment(t, student);

  // El llamante está autorizado sobre el acompañamiento existente, así la
  // denegación prueba el recurso inexistente y no la falta de alcance.
  const asBootstrap = t.withIdentity(identityFor("ti17-miss-boot", "missboot@uct.cl"));
  await asBootstrap.mutation(internal.operations.assignments.assign, {
    accompanimentId: accompaniment,
    userId: proId,
    assignedRole: "professional",
  });
  const asPro = t.withIdentity(identityFor("ti17-miss-pro", "misspro@uct.cl"));
  // TI2-28: el recurso inexistente se deniega con el mismo error genérico,
  // sin revelar existencia, y no se crea ninguna fila.
  await expect(
    asPro.mutation(internal.operations.assignments.assign, {
      accompanimentId: missingAccompaniment,
      userId: intern,
      assignedRole: "intern",
    }),
  ).rejects.toThrow("No autorizado");
  await expect(
    asPro.mutation(internal.operations.assignments.assign, {
      accompanimentId: accompaniment,
      userId: missingUser,
      assignedRole: "intern",
    }),
  ).rejects.toThrow("No autorizado");
  const orphanByAccompaniment = await t.run(async (ctx) => {
    return await ctx.db
      .query("accompanimentAssignments")
      .withIndex("by_accompaniment_and_user_and_status_and_assigned_role", (q) =>
        q
          .eq("accompanimentId", missingAccompaniment)
          .eq("userId", intern)
          .eq("status", "active")
          .eq("assignedRole", "intern"),
      )
      .take(1);
  });
  expect(orphanByAccompaniment).toHaveLength(0);
  const orphanByUser = await t.run(async (ctx) => {
    return await ctx.db
      .query("accompanimentAssignments")
      .withIndex("by_accompaniment_and_user_and_status_and_assigned_role", (q) =>
        q
          .eq("accompanimentId", accompaniment)
          .eq("userId", missingUser)
          .eq("status", "active")
          .eq("assignedRole", "intern"),
      )
      .take(1);
  });
  expect(orphanByUser).toHaveLength(0);
});

test("trazabilidad mínima de Sprint 1: habilitación, solicitud, acompañamiento, asignación y revocación", async () => {
  const t = convexTest(schema, modules);
  const adminId = await t.mutation(internal.operations.accounts.ensureBootstrapAdmin, {
    email: "traza@uct.cl",
    fullName: "Administrador Ficticio",
    tokenIdentifier: `${ISSUER}|ti17-traza-adm`,
  });
  const internId = await seedUser(t, {
    subject: "ti17-traza-int",
    email: "trazaint@alu.uct.cl",
    role: "intern",
    institutionalStatus: "pending",
  });
  const proId = await seedUser(t, {
    subject: "ti17-traza-pro",
    email: "trazapro@uct.cl",
    role: "professional",
  });
  await seedUser(t, {
    subject: "ti17-traza-boot",
    email: "trazaboot@uct.cl",
    role: "professional",
  });
  const studentId = await seedUser(t, {
    subject: "ti17-traza-estudiante",
    email: "trazaestudiante@alu.uct.cl",
    role: "student",
  });

  const asAdmin = t.withIdentity(identityFor("ti17-traza-adm", "traza@uct.cl"));
  await asAdmin.mutation(internal.operations.accounts.enableIntern, { userId: internId });
  const enabled = await t.run(async (ctx) => {
    return await ctx.db.get(internId);
  });
  expect(enabled?.institutionalStatus).toBe("enabled");
  expect(enabled?.enabledBy).toEqual(adminId);
  expect(typeof enabled?.enabledAt).toBe("number");

  const requestId = await t.mutation(internal.operations.requests.createTestRequest, {
    studentId,
    status: "accepted",
    accessNeeds: "Necesidad de acceso ficticia",
  });
  const request = await t.query(internal.operations.requests.getRequestById, { id: requestId });
  expect(typeof request?.createdAt).toBe("number");

  const accompanimentId = await seedAccompaniment(t, studentId, requestId);

  // TI2-28: la concesión a Practicante exige profesional autorizado sobre el
  // acompañamiento; esta fila profesional suma una unidad al barrido.
  const asBootstrap = t.withIdentity(identityFor("ti17-traza-boot", "trazaboot@uct.cl"));
  await asBootstrap.mutation(internal.operations.assignments.assign, {
    accompanimentId,
    userId: proId,
    assignedRole: "professional",
  });
  const asPro = t.withIdentity(identityFor("ti17-traza-pro", "trazapro@uct.cl"));
  const input = {
    accompanimentId,
    userId: internId,
    assignedRole: "intern" as const,
  };
  await asPro.mutation(internal.operations.assignments.assign, input);
  const assigned = await t.run(async (ctx) => {
    return await ctx.db
      .query("accompanimentAssignments")
      .withIndex("by_accompaniment_and_user_and_status_and_assigned_role", (q) =>
        q
          .eq("accompanimentId", accompanimentId)
          .eq("userId", internId)
          .eq("status", "active")
          .eq("assignedRole", "intern"),
      )
      .take(1);
  });
  expect(assigned).toHaveLength(1);
  expect(assigned[0]?.grantedBy).toEqual(proId);
  expect(typeof assigned[0]?.grantedAt).toBe("number");

  await asPro.mutation(internal.operations.assignments.revoke, input);
  const revoked = await t.run(async (ctx) => {
    return await ctx.db
      .query("accompanimentAssignments")
      .withIndex("by_accompaniment_and_user_and_status_and_assigned_role", (q) =>
        q
          .eq("accompanimentId", accompanimentId)
          .eq("userId", internId)
          .eq("status", "revoked")
          .eq("assignedRole", "intern"),
      )
      .take(1);
  });
  expect(revoked).toHaveLength(1);
  expect(revoked[0]?.grantedBy).toEqual(proId);
  expect(revoked[0]?.revokedBy).toEqual(proId);
  expect(typeof revoked[0]?.revokedAt).toBe("number");

  const audit = await t.query(internal.operations.migrations.auditAssignmentTraceability, {
    paginationOpts: { numItems: 10, cursor: null },
  });
  expect(audit.scanned).toBe(2);
  expect(audit.missingGrant).toBe(0);
  expect(audit.activeMissingGrant).toBe(0);
  expect(audit.missingRevoke).toBe(0);
  expect(audit.isDone).toBe(true);
});

test("practicante no recupera recursos fuera de sus asignaciones", async () => {
  const t = convexTest(schema, modules);
  const studentA = await seedUser(t, {
    subject: "ti17-iso-est-a",
    email: "isoa@alu.uct.cl",
    role: "student",
  });
  const studentB = await seedUser(t, {
    subject: "ti17-iso-est-b",
    email: "isob@alu.uct.cl",
    role: "student",
  });
  const proId = await seedUser(t, {
    subject: "ti17-iso-pro",
    email: "isopro@uct.cl",
    role: "professional",
  });
  await seedUser(t, {
    subject: "ti17-iso-boot",
    email: "isoboot@uct.cl",
    role: "professional",
  });
  const internId = await seedUser(t, {
    subject: "ti17-iso-int",
    email: "isoint@alu.uct.cl",
    role: "intern",
  });
  const accA = await seedAccompaniment(t, studentA);
  const accB = await seedAccompaniment(t, studentB);
  await t.run(async (ctx) => {
    await ctx.db.insert("followUpNotes", {
      accompanimentId: accA,
      authorId: proId,
      body: "Nota interna ficticia",
    });
    await ctx.db.insert("followUpNotes", {
      accompanimentId: accB,
      authorId: proId,
      body: "Nota interna ficticia",
    });
  });

  const asPro = t.withIdentity(identityFor("ti17-iso-pro", "isopro@uct.cl"));
  // TI2-28: solo un profesional autorizado sobre accA puede conceder al
  // Practicante; la fila profesional no afecta las consultas por rol intern.
  const asBootstrap = t.withIdentity(identityFor("ti17-iso-boot", "isoboot@uct.cl"));
  await asBootstrap.mutation(internal.operations.assignments.assign, {
    accompanimentId: accA,
    userId: proId,
    assignedRole: "professional",
  });
  await asPro.mutation(internal.operations.assignments.assign, {
    accompanimentId: accA,
    userId: internId,
    assignedRole: "intern",
  });

  // Persistencia: las filas del practicante solo cubren el acompañamiento asignado.
  const mine = await t.run(async (ctx) => {
    return await ctx.db
      .query("accompanimentAssignments")
      .withIndex("by_user_and_status_and_assigned_role_and_accompaniment", (q) =>
        q.eq("userId", internId).eq("status", "active").eq("assignedRole", "intern"),
      )
      .take(10);
  });
  expect(mine.map((row) => row.accompanimentId)).toEqual([accA]);

  const foreign = await t.run(async (ctx) => {
    return await ctx.db
      .query("accompanimentAssignments")
      .withIndex("by_accompaniment_and_user_and_status_and_assigned_role", (q) =>
        q
          .eq("accompanimentId", accB)
          .eq("userId", internId)
          .eq("status", "active")
          .eq("assignedRole", "intern"),
      )
      .take(1);
  });
  expect(foreign).toHaveLength(0);

  // Borde: lectura minimizada en lo asignado y denegación en todo lo demás.
  const asIntern = t.withIdentity(identityFor("ti17-iso-int", "isoint@alu.uct.cl"));
  const own = await asIntern.query(api.presentation.accompaniments.getAccompaniment, {
    accompanimentId: accA,
  });
  expect(own.view).toBe("minimized");
  await expect(
    asIntern.query(api.presentation.accompaniments.getAccompaniment, {
      accompanimentId: accB,
    }),
  ).rejects.toThrow("No autorizado");
  await expect(
    asIntern.action(api.presentation.accompaniments.getInternalNotes, {
      accompanimentId: accA,
      paginationOpts: { numItems: 10, cursor: null },
    }),
  ).rejects.toThrow("No autorizado");
  const list = await asIntern.query(api.presentation.accompaniments.listAssignedAccompaniments, {
    limit: 10,
  });
  expect(list.items.map((item) => item._id)).toEqual([accA]);
});

test("la auditoría detecta filas legacy y aprueba la vía guardada", async () => {
  const t = convexTest(schema, modules);
  const student = await seedUser(t, {
    subject: "ti17-audit-est",
    email: "auditest@alu.uct.cl",
    role: "student",
  });
  const proId = await seedUser(t, {
    subject: "ti17-audit-pro",
    email: "auditpro@uct.cl",
    role: "professional",
  });
  await seedUser(t, {
    subject: "ti17-audit-otorga",
    email: "auditotorga@uct.cl",
    role: "professional",
  });
  const internId = await seedUser(t, {
    subject: "ti17-audit-int",
    email: "auditint@alu.uct.cl",
    role: "intern",
  });
  const legacyActive = await seedAccompaniment(t, student);
  const legacyRevoked = await seedAccompaniment(t, student);
  const guarded = await seedAccompaniment(t, student);
  // Filas anteriores a TI2-16: existen en disco pero sin trazabilidad.
  await t.run(async (ctx) => {
    await ctx.db.insert("accompanimentAssignments", {
      accompanimentId: legacyActive,
      userId: internId,
      assignedRole: "intern",
      status: "active",
    });
    await ctx.db.insert("accompanimentAssignments", {
      accompanimentId: legacyRevoked,
      userId: internId,
      assignedRole: "intern",
      status: "revoked",
    });
  });

  const asPro = t.withIdentity(identityFor("ti17-audit-otorga", "auditotorga@uct.cl"));
  await asPro.mutation(internal.operations.assignments.assign, {
    accompanimentId: guarded,
    userId: proId,
    assignedRole: "professional",
  });

  const first = await t.query(internal.operations.migrations.auditAssignmentTraceability, {
    paginationOpts: { numItems: 2, cursor: null },
  });
  expect(first.scanned).toBe(2);
  expect(first.missingGrant).toBe(2);
  expect(first.activeMissingGrant).toBe(1);
  expect(first.missingRevoke).toBe(1);
  expect(first.sampleLegacyIds).toHaveLength(2);
  expect(first.isDone).toBe(false);

  const second = await t.query(internal.operations.migrations.auditAssignmentTraceability, {
    paginationOpts: { numItems: 2, cursor: first.continueCursor },
  });
  expect(second.scanned).toBe(1);
  expect(second.missingGrant).toBe(0);
  expect(second.activeMissingGrant).toBe(0);
  expect(second.missingRevoke).toBe(0);
  expect(second.isDone).toBe(true);
});

test("la migración exige administrador vigente", async () => {
  const t = convexTest(schema, modules);
  await seedUser(t, {
    subject: "ti17-mig-est",
    email: "migest@alu.uct.cl",
    role: "student",
  });
  await seedUser(t, {
    subject: "ti17-mig-pro",
    email: "migpro@uct.cl",
    role: "professional",
  });
  const input = { paginationOpts: { numItems: 10, cursor: null } };

  await expect(
    t.mutation(internal.operations.migrations.migrateLegacyAssignments, {
      operatorId: await operatorIdOf(t, "ti17-mig-est"),
      ...input,
    }),
  ).rejects.toThrow("No autorizado");

  await expect(
    t.mutation(internal.operations.migrations.migrateLegacyAssignments, {
      operatorId: await operatorIdOf(t, "ti17-mig-pro"),
      ...input,
    }),
  ).rejects.toThrow("No autorizado");
});

test("la migración corre como desde el CLI: sin identidad de sesión y con el operatorId del Administrador", async () => {
  const t = convexTest(schema, modules);
  const adminId = await t.mutation(internal.operations.accounts.ensureBootstrapAdmin, {
    email: "migcli@uct.cl",
    fullName: "Administrador Ficticio",
    tokenIdentifier: `${ISSUER}|ti17-mig-cli`,
  });

  // `bunx convex run` no admite `--identity` en funciones internas (TI4-84):
  // la llamada llega sin identidad y el operador viene en `operatorId`.
  const migrated = await t.mutation(internal.operations.migrations.migrateLegacyAssignments, {
    operatorId: adminId,
    paginationOpts: { numItems: 10, cursor: null },
  });
  expect(migrated.scanned).toBe(0);
  expect(migrated.revoked).toBe(0);
  expect(migrated.isDone).toBe(true);
});

test("la migración revoca activas legacy sin inventar concesión", async () => {
  const t = convexTest(schema, modules);
  const adminId = await t.mutation(internal.operations.accounts.ensureBootstrapAdmin, {
    email: "migadmin@uct.cl",
    fullName: "Administrador Ficticio",
    tokenIdentifier: `${ISSUER}|ti17-mig-adm`,
  });
  const proId = await seedUser(t, {
    subject: "ti17-mig-pro-2",
    email: "migpro2@uct.cl",
    role: "professional",
  });
  const granterId = await seedUser(t, {
    subject: "ti17-mig-otorga",
    email: "migotorga@uct.cl",
    role: "professional",
  });
  const internId = await seedUser(t, {
    subject: "ti17-mig-int",
    email: "migint@alu.uct.cl",
    role: "intern",
  });
  const student = await seedUser(t, {
    subject: "ti17-mig-est-2",
    email: "migest2@alu.uct.cl",
    role: "student",
  });
  const legacyActive = await seedAccompaniment(t, student);
  const legacyRevoked = await seedAccompaniment(t, student);
  const guarded = await seedAccompaniment(t, student);
  await t.run(async (ctx) => {
    await ctx.db.insert("accompanimentAssignments", {
      accompanimentId: legacyActive,
      userId: internId,
      assignedRole: "intern",
      status: "active",
    });
    await ctx.db.insert("accompanimentAssignments", {
      accompanimentId: legacyRevoked,
      userId: internId,
      assignedRole: "intern",
      status: "revoked",
    });
  });
  const asPro = t.withIdentity(identityFor("ti17-mig-otorga", "migotorga@uct.cl"));
  await asPro.mutation(internal.operations.assignments.assign, {
    accompanimentId: guarded,
    userId: proId,
    assignedRole: "professional",
  });

  const migrated = await t.mutation(internal.operations.migrations.migrateLegacyAssignments, {
    operatorId: await operatorIdOf(t, "ti17-mig-adm"),
    paginationOpts: { numItems: 10, cursor: null },
  });
  expect(migrated.scanned).toBe(3);
  expect(migrated.revoked).toBe(1);
  expect(migrated.revokedIds).toHaveLength(1);
  expect(migrated.isDone).toBe(true);

  // La fila migrada conserva la brecha de concesión como evidencia y registra
  // la revocación real del operador.
  const quarantined = await t.run(async (ctx) => {
    return await ctx.db
      .query("accompanimentAssignments")
      .withIndex("by_accompaniment_and_user_and_status_and_assigned_role", (q) =>
        q
          .eq("accompanimentId", legacyActive)
          .eq("userId", internId)
          .eq("status", "revoked")
          .eq("assignedRole", "intern"),
      )
      .take(10);
  });
  expect(quarantined).toHaveLength(1);
  expect(quarantined[0]?.grantedBy).toBeUndefined();
  expect(quarantined[0]?.revokedBy).toEqual(adminId);
  expect(typeof quarantined[0]?.revokedAt).toBe("number");

  // La vía guardada y la ya revocada quedan intactas.
  const kept = await t.run(async (ctx) => {
    return await ctx.db
      .query("accompanimentAssignments")
      .withIndex("by_accompaniment_and_user_and_status_and_assigned_role", (q) =>
        q
          .eq("accompanimentId", guarded)
          .eq("userId", proId)
          .eq("status", "active")
          .eq("assignedRole", "professional"),
      )
      .take(10);
  });
  expect(kept).toHaveLength(1);
  expect(kept[0]?.grantedBy).toEqual(granterId);
  expect(kept[0]?.revokedBy).toBeUndefined();

  const untouched = await t.run(async (ctx) => {
    return await ctx.db
      .query("accompanimentAssignments")
      .withIndex("by_accompaniment_and_user_and_status_and_assigned_role", (q) =>
        q
          .eq("accompanimentId", legacyRevoked)
          .eq("userId", internId)
          .eq("status", "revoked")
          .eq("assignedRole", "intern"),
      )
      .take(10);
  });
  expect(untouched).toHaveLength(1);
  expect(untouched[0]?.revokedBy).toBeUndefined();

  // Sin acceso para el practicante y sin activas pendientes en la auditoría.
  const asIntern = t.withIdentity(identityFor("ti17-mig-int", "migint@alu.uct.cl"));
  await expect(
    asIntern.query(api.presentation.accompaniments.getAccompaniment, {
      accompanimentId: legacyActive,
    }),
  ).rejects.toThrow("No autorizado");

  const audit = await t.query(internal.operations.migrations.auditAssignmentTraceability, {
    paginationOpts: { numItems: 10, cursor: null },
  });
  expect(audit.activeMissingGrant).toBe(0);
  expect(audit.missingGrant).toBe(2);
  expect(audit.isDone).toBe(true);
});

test("la migración avanza por páginas hasta agotar las filas", async () => {
  const t = convexTest(schema, modules);
  await t.mutation(internal.operations.accounts.ensureBootstrapAdmin, {
    email: "migpaginado@uct.cl",
    fullName: "Administrador Ficticio",
    tokenIdentifier: `${ISSUER}|ti17-mig-paginado`,
  });
  const internId = await seedUser(t, {
    subject: "ti17-mig-pag-int",
    email: "migpagint@alu.uct.cl",
    role: "intern",
  });
  const student = await seedUser(t, {
    subject: "ti17-mig-pag-est",
    email: "migpagest@alu.uct.cl",
    role: "student",
  });
  const accompaniments: Id<"accompaniments">[] = [];
  for (let round = 0; round < 3; round++) {
    accompaniments.push(await seedAccompaniment(t, student));
  }
  await t.run(async (ctx) => {
    for (const accompanimentId of accompaniments) {
      await ctx.db.insert("accompanimentAssignments", {
        accompanimentId,
        userId: internId,
        assignedRole: "intern",
        status: "active",
      });
    }
  });

  const first = await t.mutation(internal.operations.migrations.migrateLegacyAssignments, {
    operatorId: await operatorIdOf(t, "ti17-mig-paginado"),
    paginationOpts: { numItems: 2, cursor: null },
  });
  expect(first.scanned).toBe(2);
  expect(first.revoked).toBe(2);
  expect(first.isDone).toBe(false);

  const second = await t.mutation(internal.operations.migrations.migrateLegacyAssignments, {
    operatorId: await operatorIdOf(t, "ti17-mig-paginado"),
    paginationOpts: { numItems: 2, cursor: first.continueCursor },
  });
  expect(second.scanned).toBe(1);
  expect(second.revoked).toBe(1);
  expect(second.isDone).toBe(true);
});

/**
 * Agenda de Sprint 2 (TI2-83): espacios, bloques recurrentes, excepciones y
 * la única tabla de atención (`appointments`, no `reservations`).
 *
 * Cada prueba parte de una base vacía y siembra solo datos ficticios con
 * `ctx.db`, lo que demuestra que cada índice declarado responde en el orden
 * declarado sin datos previos. Solo persistencia: la ocupación atómica es
 * TI2-84, el catálogo autorizado es TI2-99, los repositorios de escritura
 * son TI2-95 y las reglas de TI2-81/TI2-82/TI2-93 no se implementan acá.
 */

/** Lunes 2026-10-12 00:00 UTC en milisegundos de época. */
const TI83_MONDAY = Date.UTC(2026, 9, 12);
/** Martes 2026-10-13 00:00 UTC en milisegundos de época. */
const TI83_TUESDAY = Date.UTC(2026, 9, 13);
/** Lunes 2026-10-12 09:00 UTC en milisegundos de época. */
const TI83_MONDAY_9H = TI83_MONDAY + 9 * 3_600_000;
/** Lunes 2026-10-12 10:00 UTC en milisegundos de época. */
const TI83_MONDAY_10H = TI83_MONDAY + 10 * 3_600_000;

/** Sala ficticia del catálogo. */
async function seedTi83Space(
  t: ReturnType<typeof convexTest>,
  input: { campus: string; building: string; floor: string; room: string; isActive?: boolean },
): Promise<Id<"spaces">> {
  return await t.run(async (ctx) => {
    return await ctx.db.insert("spaces", {
      campus: input.campus,
      building: input.building,
      floor: input.floor,
      room: input.room,
      accessConditions: "Condición de acceso ficticia",
      accessInstructions: "Instrucción de llegada ficticia",
      isActive: input.isActive ?? true,
    });
  });
}

/** Bloque recurrente ficticio del profesional. */
async function seedTi83Block(
  t: ReturnType<typeof convexTest>,
  input: {
    professionalId: Id<"users">;
    weekday: number;
    modality?: "inPerson" | "online";
    spaceId?: Id<"spaces">;
    isActive?: boolean;
    slotMinutes?: number;
  },
): Promise<Id<"availabilityBlocks">> {
  return await t.run(async (ctx) => {
    return await ctx.db.insert("availabilityBlocks", {
      professionalId: input.professionalId,
      weekday: input.weekday,
      startMinute: 540,
      endMinute: 720,
      slotMinutes: input.slotMinutes ?? 60,
      modality: input.modality ?? "inPerson",
      ...(input.spaceId === undefined ? {} : { spaceId: input.spaceId }),
      isActive: input.isActive ?? true,
    });
  });
}

/** Excepción ficticia del profesional en un día. */
async function seedTi83Exception(
  t: ReturnType<typeof convexTest>,
  input: {
    professionalId: Id<"users">;
    date: number;
    kind?: "cancelled" | "added";
    blockId?: Id<"availabilityBlocks">;
    startMinute?: number;
    endMinute?: number;
    slotMinutes?: number;
    modality?: "inPerson" | "online";
    spaceId?: Id<"spaces">;
  },
): Promise<Id<"availabilityExceptions">> {
  return await t.run(async (ctx) => {
    return await ctx.db.insert("availabilityExceptions", {
      professionalId: input.professionalId,
      date: input.date,
      kind: input.kind ?? "cancelled",
      ...(input.blockId === undefined ? {} : { blockId: input.blockId }),
      ...(input.startMinute === undefined ? {} : { startMinute: input.startMinute }),
      ...(input.endMinute === undefined ? {} : { endMinute: input.endMinute }),
      ...(input.slotMinutes === undefined ? {} : { slotMinutes: input.slotMinutes }),
      ...(input.modality === undefined ? {} : { modality: input.modality }),
      ...(input.spaceId === undefined ? {} : { spaceId: input.spaceId }),
    });
  });
}

/** Atención reservada ficticia en la única tabla `appointments`. */
async function seedTi83Appointment(
  t: ReturnType<typeof convexTest>,
  input: {
    accompanimentId: Id<"accompaniments">;
    studentId: Id<"users">;
    professionalId: Id<"users">;
    startsAt: number;
    endsAt: number;
    modality?: "inPerson" | "online";
    status?:
      | "scheduled"
      | "completed"
      | "cancelled_by_student"
      | "cancelled_by_cereti"
      | "rescheduled"
      | "no_show";
    spaceId?: Id<"spaces">;
    originalStartsAt?: number;
    cancelReason?: string;
  },
): Promise<Id<"appointments">> {
  return await t.run(async (ctx) => {
    return await ctx.db.insert("appointments", {
      accompanimentId: input.accompanimentId,
      studentId: input.studentId,
      professionalId: input.professionalId,
      ...(input.spaceId === undefined ? {} : { spaceId: input.spaceId }),
      modality: input.modality ?? "inPerson",
      status: input.status ?? "scheduled",
      startsAt: input.startsAt,
      endsAt: input.endsAt,
      ...(input.originalStartsAt === undefined ? {} : { originalStartsAt: input.originalStartsAt }),
      ...(input.cancelReason === undefined ? {} : { cancelReason: input.cancelReason }),
      createdAt: 1,
    });
  });
}

test("índices de espacios TI2-83: catálogo vigente y sala exacta", async () => {
  const t = convexTest(schema, modules);
  const activeId = await seedTi83Space(t, {
    campus: "Campus Norte",
    building: "Edificio C",
    floor: "2",
    room: "C-204",
  });
  const retiredId = await seedTi83Space(t, {
    campus: "Campus Norte",
    building: "Edificio C",
    floor: "2",
    room: "C-205",
    isActive: false,
  });

  const active = await t.run(async (ctx) => {
    return await ctx.db
      .query("spaces")
      .withIndex("by_isActive", (q) => q.eq("isActive", true))
      .take(10);
  });
  expect(active.map((space) => space._id)).toEqual([activeId]);

  const retired = await t.run(async (ctx) => {
    return await ctx.db
      .query("spaces")
      .withIndex("by_isActive", (q) => q.eq("isActive", false))
      .take(10);
  });
  expect(retired.map((space) => space._id)).toEqual([retiredId]);

  const found = await t.run(async (ctx) => {
    return await ctx.db
      .query("spaces")
      .withIndex("by_campus_and_building_and_floor_and_room", (q) =>
        q
          .eq("campus", "Campus Norte")
          .eq("building", "Edificio C")
          .eq("floor", "2")
          .eq("room", "C-204"),
      )
      .take(1);
  });
  expect(found.map((space) => space._id)).toEqual([activeId]);

  const missing = await t.run(async (ctx) => {
    return await ctx.db
      .query("spaces")
      .withIndex("by_campus_and_building_and_floor_and_room", (q) =>
        q
          .eq("campus", "Campus Norte")
          .eq("building", "Edificio C")
          .eq("floor", "2")
          .eq("room", "C-999"),
      )
      .take(1);
  });
  expect(missing).toHaveLength(0);
});

test("índices de bloques TI2-83: profesional, día, vigencia y sala", async () => {
  const t = convexTest(schema, modules);
  const proA = await seedUser(t, {
    subject: "ti83-pro-a",
    email: "proa@uct.cl",
    role: "professional",
  });
  const proB = await seedUser(t, {
    subject: "ti83-pro-b",
    email: "prob@uct.cl",
    role: "professional",
  });
  const room = await seedTi83Space(t, {
    campus: "Norte",
    building: "C",
    floor: "2",
    room: "C-204",
  });
  // Lunes = 1, martes = 2 (0=domingo). Misma ventana 09:00–12:00 con
  // distinta duración de cupo: 30 frente a 60 minutos.
  const mondayBlock = await seedTi83Block(t, {
    professionalId: proA,
    weekday: 1,
    spaceId: room,
  });
  const shortBlock = await seedTi83Block(t, {
    professionalId: proA,
    weekday: 1,
    spaceId: room,
    slotMinutes: 30,
  });
  const tuesdayBlock = await seedTi83Block(t, {
    professionalId: proA,
    weekday: 2,
    spaceId: room,
  });
  const onlineBlock = await seedTi83Block(t, {
    professionalId: proA,
    weekday: 1,
    modality: "online",
  });
  const retiredBlock = await seedTi83Block(t, {
    professionalId: proA,
    weekday: 1,
    modality: "online",
    isActive: false,
  });
  await seedTi83Block(t, { professionalId: proB, weekday: 1, modality: "online" });

  const all = await t.run(async (ctx) => {
    return await ctx.db
      .query("availabilityBlocks")
      .withIndex("by_professionalId", (q) => q.eq("professionalId", proA))
      .take(10);
  });
  expect(all.map((block) => block._id).sort()).toEqual(
    [mondayBlock, shortBlock, tuesdayBlock, onlineBlock, retiredBlock].sort(),
  );

  const monday = await t.run(async (ctx) => {
    return await ctx.db
      .query("availabilityBlocks")
      .withIndex("by_professionalId_and_weekday", (q) =>
        q.eq("professionalId", proA).eq("weekday", 1),
      )
      .take(10);
  });
  expect(monday.map((block) => block._id).sort()).toEqual(
    [mondayBlock, shortBlock, onlineBlock, retiredBlock].sort(),
  );

  // La misma ventana conserva la diferencia de duración al leerse.
  const durations = await t.run(async (ctx) => {
    return await ctx.db
      .query("availabilityBlocks")
      .withIndex("by_professionalId_and_weekday", (q) =>
        q.eq("professionalId", proA).eq("weekday", 1),
      )
      .take(10);
  });
  expect(
    durations
      .filter((block) => block.spaceId !== undefined)
      .map((block) => block.slotMinutes)
      .sort(),
  ).toEqual([30, 60]);

  const mondayActive = await t.run(async (ctx) => {
    return await ctx.db
      .query("availabilityBlocks")
      .withIndex("by_professionalId_and_weekday_and_isActive", (q) =>
        q.eq("professionalId", proA).eq("weekday", 1).eq("isActive", true),
      )
      .take(10);
  });
  expect(mondayActive.map((block) => block._id).sort()).toEqual(
    [mondayBlock, shortBlock, onlineBlock].sort(),
  );

  const byRoom = await t.run(async (ctx) => {
    return await ctx.db
      .query("availabilityBlocks")
      .withIndex("by_spaceId", (q) => q.eq("spaceId", room))
      .take(10);
  });
  expect(byRoom.map((block) => block._id).sort()).toEqual(
    [mondayBlock, shortBlock, tuesdayBlock].sort(),
  );
});

test("índices de excepciones TI2-83: profesional-día y barrido por fecha", async () => {
  const t = convexTest(schema, modules);
  const proA = await seedUser(t, {
    subject: "ti83-exc-a",
    email: "exca@uct.cl",
    role: "professional",
  });
  const proB = await seedUser(t, {
    subject: "ti83-exc-b",
    email: "excb@uct.cl",
    role: "professional",
  });
  const block = await seedTi83Block(t, {
    professionalId: proA,
    weekday: 1,
    modality: "online",
  });
  const cancelled = await seedTi83Exception(t, {
    professionalId: proA,
    date: TI83_MONDAY,
    blockId: block,
  });
  const room = await seedTi83Space(t, {
    campus: "Norte",
    building: "C",
    floor: "2",
    room: "C-204",
  });
  const addedInPerson = await seedTi83Exception(t, {
    professionalId: proA,
    date: TI83_TUESDAY,
    kind: "added",
    startMinute: 660,
    endMinute: 720,
    slotMinutes: 60,
    modality: "inPerson",
    spaceId: room,
  });
  const addedOnline = await seedTi83Exception(t, {
    professionalId: proA,
    date: TI83_TUESDAY,
    kind: "added",
    startMinute: 780,
    endMinute: 840,
    slotMinutes: 30,
    modality: "online",
  });
  const otherPro = await seedTi83Exception(t, { professionalId: proB, date: TI83_MONDAY });

  const mondayMine = await t.run(async (ctx) => {
    return await ctx.db
      .query("availabilityExceptions")
      .withIndex("by_professionalId_and_date", (q) =>
        q.eq("professionalId", proA).eq("date", TI83_MONDAY),
      )
      .take(10);
  });
  expect(mondayMine.map((row) => row._id)).toEqual([cancelled]);

  const tuesdayMine = await t.run(async (ctx) => {
    return await ctx.db
      .query("availabilityExceptions")
      .withIndex("by_professionalId_and_date", (q) =>
        q.eq("professionalId", proA).eq("date", TI83_TUESDAY),
      )
      .take(10);
  });
  expect(tuesdayMine.map((row) => row._id).sort()).toEqual([addedInPerson, addedOnline].sort());

  const mondayAll = await t.run(async (ctx) => {
    return await ctx.db
      .query("availabilityExceptions")
      .withIndex("by_date", (q) => q.eq("date", TI83_MONDAY))
      .take(10);
  });
  expect(mondayAll.map((row) => row._id).sort()).toEqual([cancelled, otherPro].sort());

  // La cancelación conserva el vínculo al bloque y no trae ventana propia.
  const storedCancelled = await t.run(async (ctx) => {
    return await ctx.db.get(cancelled);
  });
  expect(storedCancelled?.blockId).toEqual(block);
  expect(storedCancelled?.startMinute).toBeUndefined();

  // La ventana agregada presencial conserva duración, modalidad y lugar;
  // la en línea conserva duración y modalidad sin sala.
  const storedInPerson = await t.run(async (ctx) => {
    return await ctx.db.get(addedInPerson);
  });
  expect(storedInPerson?.blockId).toBeUndefined();
  expect(storedInPerson?.startMinute).toBe(660);
  expect(storedInPerson?.endMinute).toBe(720);
  expect(storedInPerson?.slotMinutes).toBe(60);
  expect(storedInPerson?.modality).toBe("inPerson");
  expect(storedInPerson?.spaceId).toEqual(room);

  const storedOnline = await t.run(async (ctx) => {
    return await ctx.db.get(addedOnline);
  });
  expect(storedOnline?.slotMinutes).toBe(30);
  expect(storedOnline?.modality).toBe("online");
  expect(storedOnline?.spaceId).toBeUndefined();
});

test("índices de appointments TI2-83: estudiante, profesional, sala y acompañamiento", async () => {
  const t = convexTest(schema, modules);
  const student = await seedUser(t, {
    subject: "ti83-est",
    email: "est@alu.uct.cl",
    role: "student",
  });
  const otherStudent = await seedUser(t, {
    subject: "ti83-est-b",
    email: "estb@alu.uct.cl",
    role: "student",
  });
  const pro = await seedUser(t, {
    subject: "ti83-ate-pro",
    email: "atepro@uct.cl",
    role: "professional",
  });
  const room = await seedTi83Space(t, {
    campus: "Norte",
    building: "C",
    floor: "2",
    room: "C-204",
  });
  const accompaniment = await seedAccompaniment(t, student);
  const otherAccompaniment = await seedAccompaniment(t, otherStudent);
  const early = await seedTi83Appointment(t, {
    accompanimentId: accompaniment,
    studentId: student,
    professionalId: pro,
    spaceId: room,
    startsAt: TI83_MONDAY_9H,
    endsAt: TI83_MONDAY_10H,
  });
  const late = await seedTi83Appointment(t, {
    accompanimentId: accompaniment,
    studentId: student,
    professionalId: pro,
    spaceId: room,
    startsAt: TI83_MONDAY_10H,
    endsAt: TI83_MONDAY_10H + 3_600_000,
    status: "rescheduled",
    originalStartsAt: TI83_MONDAY_9H,
  });
  const foreign = await seedTi83Appointment(t, {
    accompanimentId: otherAccompaniment,
    studentId: otherStudent,
    professionalId: pro,
    modality: "online",
    startsAt: TI83_MONDAY_9H,
    endsAt: TI83_MONDAY_10H,
  });

  const mine = await t.run(async (ctx) => {
    return await ctx.db
      .query("appointments")
      .withIndex("by_studentId", (q) => q.eq("studentId", student))
      .take(10);
  });
  expect(mine.map((row) => row._id).sort()).toEqual([early, late].sort());

  // Aislamiento: el otro estudiante y el otro acompañamiento solo ven lo propio.
  const foreignMine = await t.run(async (ctx) => {
    return await ctx.db
      .query("appointments")
      .withIndex("by_studentId", (q) => q.eq("studentId", otherStudent))
      .take(10);
  });
  expect(foreignMine.map((row) => row._id)).toEqual([foreign]);

  const foreignByAccompaniment = await t.run(async (ctx) => {
    return await ctx.db
      .query("appointments")
      .withIndex("by_accompanimentId", (q) => q.eq("accompanimentId", otherAccompaniment))
      .take(10);
  });
  expect(foreignByAccompaniment.map((row) => row._id)).toEqual([foreign]);

  const mineFromLate = await t.run(async (ctx) => {
    return await ctx.db
      .query("appointments")
      .withIndex("by_studentId_and_startsAt", (q) =>
        q.eq("studentId", student).gte("startsAt", TI83_MONDAY_10H),
      )
      .take(10);
  });
  expect(mineFromLate.map((row) => row._id)).toEqual([late]);

  const agenda = await t.run(async (ctx) => {
    return await ctx.db
      .query("appointments")
      .withIndex("by_professionalId", (q) => q.eq("professionalId", pro))
      .take(10);
  });
  expect(agenda.map((row) => row._id).sort()).toEqual([early, late, foreign].sort());

  const agendaFrom = await t.run(async (ctx) => {
    return await ctx.db
      .query("appointments")
      .withIndex("by_professionalId_and_startsAt", (q) =>
        q.eq("professionalId", pro).gte("startsAt", TI83_MONDAY_10H),
      )
      .take(10);
  });
  // La atención ajena empieza a las 09:00 y queda fuera de la ventana.
  expect(agendaFrom.map((row) => row._id)).toEqual([late]);

  const roomUse = await t.run(async (ctx) => {
    return await ctx.db
      .query("appointments")
      .withIndex("by_spaceId", (q) => q.eq("spaceId", room))
      .take(10);
  });
  expect(roomUse.map((row) => row._id).sort()).toEqual([early, late].sort());

  const roomUseFrom = await t.run(async (ctx) => {
    return await ctx.db
      .query("appointments")
      .withIndex("by_spaceId_and_startsAt", (q) =>
        q.eq("spaceId", room).gte("startsAt", TI83_MONDAY_10H),
      )
      .take(10);
  });
  expect(roomUseFrom.map((row) => row._id)).toEqual([late]);

  const byAccompaniment = await t.run(async (ctx) => {
    return await ctx.db
      .query("appointments")
      .withIndex("by_accompanimentId", (q) => q.eq("accompanimentId", accompaniment))
      .take(10);
  });
  expect(byAccompaniment.map((row) => row._id).sort()).toEqual([early, late].sort());

  const rescheduled = await t.run(async (ctx) => {
    return await ctx.db.get(late);
  });
  expect(rescheduled?.originalStartsAt).toBe(TI83_MONDAY_9H);

  const online = await t.run(async (ctx) => {
    return await ctx.db.get(foreign);
  });
  expect(online?.spaceId).toBeUndefined();
});

test("appointments TI2-83: estados terminales, motivo y orden de ventana", async () => {
  const t = convexTest(schema, modules);
  const student = await seedUser(t, {
    subject: "ti83-est-term",
    email: "estterm@alu.uct.cl",
    role: "student",
  });
  const pro = await seedUser(t, {
    subject: "ti83-pro-term",
    email: "proterm@uct.cl",
    role: "professional",
  });
  const accompaniment = await seedAccompaniment(t, student);
  const base = {
    accompanimentId: accompaniment,
    studentId: student,
    professionalId: pro,
    startsAt: TI83_MONDAY_9H,
    endsAt: TI83_MONDAY_10H,
  } as const;
  const completed = await seedTi83Appointment(t, { ...base, status: "completed" });
  const studentCancelled = await seedTi83Appointment(t, {
    ...base,
    status: "cancelled_by_student",
    startsAt: TI83_MONDAY_10H,
    endsAt: TI83_MONDAY_10H + 3_600_000,
  });
  const ceretiCancelled = await seedTi83Appointment(t, {
    ...base,
    status: "cancelled_by_cereti",
    startsAt: TI83_MONDAY_10H + 3_600_000,
    endsAt: TI83_MONDAY_10H + 7_200_000,
    cancelReason: "Sala no disponible",
  });
  const noShow = await seedTi83Appointment(t, {
    ...base,
    status: "no_show",
    startsAt: TI83_MONDAY_10H + 7_200_000,
    endsAt: TI83_MONDAY_10H + 10_800_000,
  });

  const storedStudent = await t.run(async (ctx) => {
    return await ctx.db.get(studentCancelled);
  });
  expect(storedStudent?.status).toBe("cancelled_by_student");
  expect(storedStudent?.cancelReason).toBeUndefined();

  const storedCereti = await t.run(async (ctx) => {
    return await ctx.db.get(ceretiCancelled);
  });
  expect(storedCereti?.status).toBe("cancelled_by_cereti");
  expect(storedCereti?.cancelReason).toBe("Sala no disponible");

  const storedNoShow = await t.run(async (ctx) => {
    return await ctx.db.get(noShow);
  });
  expect(storedNoShow?.status).toBe("no_show");

  const storedCompleted = await t.run(async (ctx) => {
    return await ctx.db.get(completed);
  });
  expect(storedCompleted?.status).toBe("completed");

  // Siembra tardía primero: el orden lo impone el índice, no la inserción.
  await seedTi83Appointment(t, {
    ...base,
    modality: "online",
    startsAt: TI83_MONDAY_10H,
    endsAt: TI83_MONDAY_10H + 3_600_000,
  });
  await seedTi83Appointment(t, {
    ...base,
    modality: "online",
    startsAt: TI83_MONDAY_9H,
    endsAt: TI83_MONDAY_10H,
  });
  const windowed = await t.run(async (ctx) => {
    return await ctx.db
      .query("appointments")
      .withIndex("by_studentId_and_startsAt", (q) =>
        q.eq("studentId", student).gte("startsAt", TI83_MONDAY_9H),
      )
      .take(10);
  });
  expect(windowed.map((row) => row.startsAt)).toEqual([
    TI83_MONDAY_9H,
    TI83_MONDAY_9H,
    TI83_MONDAY_10H,
    TI83_MONDAY_10H,
    TI83_MONDAY_10H + 3_600_000,
    TI83_MONDAY_10H + 7_200_000,
  ]);
});

test("límites TI2-83: el esquema rechaza literales desconocidos y filas incompletas", async () => {
  const t = convexTest(schema, modules);
  const pro = await seedUser(t, {
    subject: "ti83-lim-pro",
    email: "limpro@uct.cl",
    role: "professional",
  });

  await expect(
    t.run(async (ctx) => {
      await ctx.db.insert("availabilityBlocks", {
        professionalId: pro,
        weekday: 1,
        startMinute: 540,
        endMinute: 600,
        slotMinutes: 60,
        modality: "hybrid" as unknown as "inPerson",
        isActive: true,
      });
    }),
  ).rejects.toThrow("Validator error");

  const student = await seedUser(t, {
    subject: "ti83-lim-est",
    email: "limest@alu.uct.cl",
    role: "student",
  });
  const accompaniment = await seedAccompaniment(t, student);
  await expect(
    t.run(async (ctx) => {
      await ctx.db.insert("appointments", {
        accompanimentId: accompaniment,
        studentId: student,
        professionalId: pro,
        modality: "inPerson",
        status: "scheduled",
        startsAt: TI83_MONDAY_9H,
        createdAt: 1,
      } as never);
    }),
  ).rejects.toThrow("Validator error");

  await expect(
    t.run(async (ctx) => {
      await ctx.db.insert("appointments", {
        accompanimentId: accompaniment,
        studentId: student,
        professionalId: pro,
        modality: "inPerson",
        status: "justified" as unknown as "scheduled",
        startsAt: TI83_MONDAY_9H,
        endsAt: TI83_MONDAY_10H,
        createdAt: 1,
      });
    }),
  ).rejects.toThrow("Validator error");

  await expect(
    t.run(async (ctx) => {
      await ctx.db.insert("availabilityExceptions", {
        professionalId: pro,
        date: TI83_MONDAY,
        kind: "moved" as unknown as "cancelled",
      });
    }),
  ).rejects.toThrow("Validator error");
});

test("compatibilidad TI2-85: cancelación y cierre persisten y se leen", async () => {
  const t = convexTest(schema, modules);
  const student = await seedUser(t, {
    subject: "ti83-comp-est",
    email: "compest@alu.uct.cl",
    role: "student",
  });
  const pro = await seedUser(t, {
    subject: "ti83-comp-pro",
    email: "comppro@uct.cl",
    role: "professional",
  });
  const legacy = await seedRequest(t, student, "received");
  const cancelledId = await t.run(async (ctx) => {
    return await ctx.db.insert("requests", {
      studentId: student,
      status: "cancelled",
      accessNeeds: "Necesidad de acceso ficticia",
      createdAt: 2,
    });
  });
  const closedId = await t.run(async (ctx) => {
    return await ctx.db.insert("requests", {
      studentId: student,
      status: "closed_without_accompaniment",
      accessNeeds: "Necesidad de acceso ficticia",
      createdAt: 3,
    });
  });
  const transitionId = await t.run(async (ctx) => {
    return await ctx.db.insert("requestTransitions", {
      requestId: cancelledId,
      from: "received",
      to: "cancelled",
      actorId: student,
      occurredAt: 4,
    });
  });

  // Las lecturas anteriores siguen adaptando documentos de Sprint 1.
  const legacyStored = await t.run(async (ctx) => {
    return await ctx.db.get(legacy);
  });
  expect(
    toAccompanimentRequest({
      _id: legacy,
      studentId: student,
      status: legacyStored?.status ?? "",
      accessNeeds: legacyStored?.accessNeeds ?? "",
      createdAt: legacyStored?.createdAt ?? 0,
    }).status,
  ).toBe("received");

  // La cancelación y el cierre se persisten con los literales del dominio y
  // la proyección de TI2-85 los lee tal cual.
  for (const [id, status] of [
    [cancelledId, "cancelled"],
    [closedId, "closed_without_accompaniment"],
  ] as const) {
    const stored = await t.run(async (ctx) => {
      return await ctx.db.get(id);
    });
    expect(stored?.status).toBe(status);
    expect(
      toAccompanimentRequest({
        _id: id,
        studentId: student,
        status: stored?.status ?? "",
        accessNeeds: stored?.accessNeeds ?? "",
        createdAt: stored?.createdAt ?? 0,
      }).status,
    ).toBe(status);
  }

  const storedTransition = await t.run(async (ctx) => {
    return await ctx.db.get(transitionId);
  });
  expect(storedTransition?.to).toBe("cancelled");

  // Con las reglas de TI2-85 el paso existe y exige motivo: sin él se
  // rechaza de forma segura y con él se aplica sin abrir acompañamiento.
  const cancelAttempt = {
    from: "received",
    to: "cancelled",
    actorId: student,
    occurredAt: 5,
  } as const;
  expect(transitionRequest(cancelAttempt)).toEqual({
    status: "rejected",
    cause: "reason_required",
  });
  expect(transitionRequest({ ...cancelAttempt, reason: "Motivo ficticio" })).toMatchObject({
    status: "applied",
    opensAccompaniment: false,
  });
  // Cerrar desde una recibida no existe: el Profesional la toma primero.
  expect(
    transitionRequest({
      from: "received",
      to: "closed_without_accompaniment",
      actorId: pro,
      occurredAt: 5,
      reason: "Motivo ficticio",
    }),
  ).toEqual({ status: "rejected", cause: "transition_not_allowed" });

  // Desde TI2-143 el esquema admite `referred` en la solicitud y en su historial.
  const referredId = await t.run(async (ctx) => {
    const requestId = await ctx.db.insert("requests", {
      studentId: student,
      status: "referred",
      accessNeeds: "Necesidad de acceso ficticia",
      createdAt: 6,
    });
    await ctx.db.insert("requestTransitions", {
      requestId,
      from: "under_review",
      to: "referred",
      actorId: pro,
      reason: "Motivo ficticio",
      occurredAt: 7,
    });
    return requestId;
  });
  expect((await t.run(async (ctx) => await ctx.db.get(referredId)))?.status).toBe("referred");

  // Un literal fuera del dominio se sigue rechazando.
  await expect(
    t.run(async (ctx) => {
      await ctx.db.insert("requests", {
        studentId: student,
        status: "derivada" as unknown as "received",
        accessNeeds: "Necesidad de acceso ficticia",
        createdAt: 8,
      });
    }),
  ).rejects.toThrow("Validator error");
});

/**
 * Repositorio de disponibilidad (TI2-95): lecturas por profesional y rango
 * con el adaptador real sobre las semillas de TI2-83. Declarar el adaptador
 * como `AvailabilityReader` comprueba que cumple el puerto de Aplicación sin
 * que Infraestructura lo importe.
 */

const TI95_DAY_MS = 86_400_000;

const TI95_CONFLICT = {
  status: "error",
  error: { code: "conflict", message: "La solicitud entra en conflicto con el estado actual." },
} as const;

async function seedTi95Professionals(t: ReturnType<typeof convexTest>) {
  const proA = await seedUser(t, {
    subject: "ti95-pro-a",
    email: "ti95.proa@uct.cl",
    role: "professional",
  });
  const proB = await seedUser(t, {
    subject: "ti95-pro-b",
    email: "ti95.prob@uct.cl",
    role: "professional",
  });
  return { proA, proB };
}

test("repositorio de disponibilidad TI2-95: bloques vigentes en el contrato de TI2-81", async () => {
  const t = convexTest(schema, modules);
  const { proA, proB } = await seedTi95Professionals(t);
  const room = await seedTi83Space(t, {
    campus: "Norte",
    building: "C",
    floor: "2",
    room: "C-204",
  });
  const monday = await seedTi83Block(t, { professionalId: proA, weekday: 1, spaceId: room });
  const tuesday = await seedTi83Block(t, {
    professionalId: proA,
    weekday: 2,
    modality: "online",
    slotMinutes: 30,
  });
  const retired = await seedTi83Block(t, {
    professionalId: proA,
    weekday: 3,
    modality: "online",
    isActive: false,
  });
  await seedTi83Block(t, { professionalId: proB, weekday: 1, modality: "online" });
  const deleted = await seedTi83Block(t, { professionalId: proA, weekday: 4, modality: "online" });
  await t.run(async (ctx) => {
    await ctx.db.delete(deleted);
  });

  await t.run(async (ctx) => {
    const reader: AvailabilityReader = availabilityReader(ctx);
    const blocks = await reader.listActiveBlocks(proA);
    expect(blocks).toEqual({
      status: "ok",
      data: [
        {
          id: monday,
          professionalId: proA,
          weekday: 1,
          startMinute: 540,
          endMinute: 720,
          slotMinutes: 60,
          modality: "inPerson",
          spaceId: room,
          isActive: true,
          version: "v1",
        },
        {
          id: tuesday,
          professionalId: proA,
          weekday: 2,
          startMinute: 540,
          endMinute: 720,
          slotMinutes: 30,
          modality: "online",
          isActive: true,
          version: "v1",
        },
      ],
    });
    // El bloque en línea no arrastra una referencia a sala.
    expect(blocks.status === "ok" && "spaceId" in blocks.data[1]!).toBe(false);
    // El retirado no se lista, pero se lee por id para poder reactivarlo.
    expect(await reader.getBlock(retired)).toMatchObject({ id: retired, isActive: false });
    // Id borrado, de otra tabla o sin forma de id: igual que sin datos.
    expect(await reader.getBlock(deleted)).toBe(null);
    expect(await reader.getBlock(room)).toBe(null);
    expect(await reader.getBlock("no-es-un-id")).toBe(null);
    expect(await reader.listActiveBlocks(room)).toEqual({ status: "ok", data: [] });
  });
});

test("repositorio de disponibilidad TI2-95: excepciones por rango civil inclusivo", async () => {
  const t = convexTest(schema, modules);
  const { proA, proB } = await seedTi95Professionals(t);
  const room = await seedTi83Space(t, {
    campus: "Norte",
    building: "C",
    floor: "2",
    room: "C-204",
  });
  const block = await seedTi83Block(t, { professionalId: proA, weekday: 1, spaceId: room });
  const cancelled = await seedTi83Exception(t, {
    professionalId: proA,
    date: TI83_MONDAY,
    blockId: block,
  });
  const added = await seedTi83Exception(t, {
    professionalId: proA,
    date: TI83_TUESDAY,
    kind: "added",
    startMinute: 600,
    endMinute: 660,
    slotMinutes: 30,
    modality: "inPerson",
    spaceId: room,
  });
  // Fuera del rango (miércoles) y de otro profesional: no se leen.
  await seedTi83Exception(t, { professionalId: proA, date: TI83_TUESDAY + TI95_DAY_MS });
  await seedTi83Exception(t, { professionalId: proB, date: TI83_MONDAY });

  await t.run(async (ctx) => {
    const reader: AvailabilityReader = availabilityReader(ctx);
    const addedException = {
      id: added,
      professionalId: proA,
      date: "2026-10-13",
      kind: "added",
      windows: [
        { startMinute: 600, endMinute: 660, slotMinutes: 30, modality: "inPerson", spaceId: room },
      ],
      version: "v1",
    };
    expect(
      await reader.listExceptions({ professionalId: proA, from: "2026-10-12", to: "2026-10-13" }),
    ).toEqual({
      status: "ok",
      data: [
        {
          id: cancelled,
          professionalId: proA,
          date: "2026-10-12",
          kind: "cancelled",
          blockId: block,
          version: "v1",
        },
        addedException,
      ],
    });
    // Un solo día: el rango incluye sus dos extremos.
    expect(
      await reader.listExceptions({ professionalId: proA, from: "2026-10-13", to: "2026-10-13" }),
    ).toEqual({ status: "ok", data: [addedException] });
    expect(await reader.getException(added)).toEqual(addedException);
    expect(await reader.getException(block)).toBe(null);
    expect(
      await reader.listExceptions({ professionalId: room, from: "2026-10-12", to: "2026-10-13" }),
    ).toEqual({ status: "ok", data: [] });
  });
});

test("repositorio de disponibilidad TI2-95: rangos inválidos o mayores a 92 días responden conflict", async () => {
  const t = convexTest(schema, modules);
  const { proA } = await seedTi95Professionals(t);

  await t.run(async (ctx) => {
    const reader: AvailabilityReader = availabilityReader(ctx);
    const read = (from: string, to: string, professionalId: string = proA) =>
      reader.listExceptions({ professionalId, from, to });
    expect(await read("2026-10-13", "2026-10-12")).toEqual(TI95_CONFLICT);
    expect(await read("2026-02-30", "2026-03-01")).toEqual(TI95_CONFLICT);
    expect(await read("12-10-2026", "2026-10-13")).toEqual(TI95_CONFLICT);
    // 92 días exactos se leen; 93 no.
    expect(await read("2026-10-12", "2027-01-11")).toEqual({ status: "ok", data: [] });
    expect(await read("2026-10-12", "2027-01-12")).toEqual(TI95_CONFLICT);
    // Con un id inválido el rango se valida igual.
    expect(await read("2026-10-13", "2026-10-12", "no-es-un-id")).toEqual(TI95_CONFLICT);
  });
});

test("repositorio de disponibilidad TI2-95: los topes de lectura fallan en vez de cortar la lista", async () => {
  const t = convexTest(schema, modules);
  const { proA, proB } = await seedTi95Professionals(t);
  await t.run(async (ctx) => {
    for (let index = 0; index < MAX_ACTIVE_BLOCKS; index += 1) {
      await ctx.db.insert("availabilityBlocks", {
        professionalId: proA,
        weekday: index % 7,
        startMinute: 540,
        endMinute: 720,
        slotMinutes: 60,
        modality: "online",
        isActive: true,
      });
    }
    // Los retirados no se leen ni consumen el tope.
    for (let index = 0; index < 20; index += 1) {
      await ctx.db.insert("availabilityBlocks", {
        professionalId: proA,
        weekday: index % 7,
        startMinute: 540,
        endMinute: 720,
        slotMinutes: 60,
        modality: "online",
        isActive: false,
      });
    }
    for (let index = 0; index < MAX_EXCEPTIONS_IN_RANGE; index += 1) {
      await ctx.db.insert("availabilityExceptions", {
        professionalId: proB,
        date: TI83_MONDAY + (index % 92) * TI95_DAY_MS,
        kind: "cancelled",
      });
    }
  });
  const range = { professionalId: proB, from: "2026-10-12", to: "2027-01-11" };

  await t.run(async (ctx) => {
    const reader = availabilityReader(ctx);
    const blocks = await reader.listActiveBlocks(proA);
    expect(blocks.status === "ok" && blocks.data.length).toBe(MAX_ACTIVE_BLOCKS);
    const exceptions = await reader.listExceptions(range);
    expect(exceptions.status === "ok" && exceptions.data.length).toBe(MAX_EXCEPTIONS_IN_RANGE);
  });

  await seedTi83Block(t, { professionalId: proA, weekday: 6, modality: "online" });
  await seedTi83Exception(t, { professionalId: proB, date: TI83_TUESDAY });
  await t.run(async (ctx) => {
    const reader = availabilityReader(ctx);
    expect(await reader.listActiveBlocks(proA)).toEqual(TI95_CONFLICT);
    expect(await reader.listExceptions(range)).toEqual(TI95_CONFLICT);
  });
});

test("repositorio de disponibilidad TI2-95: una fila incompleta se entrega tal cual y la expansión la rechaza", async () => {
  const t = convexTest(schema, modules);
  const { proA } = await seedTi95Professionals(t);
  const broken = await seedTi83Exception(t, {
    professionalId: proA,
    date: TI83_MONDAY,
    kind: "added",
    startMinute: 600,
  });

  const exceptions = await t.run(async (ctx) => {
    const reader = availabilityReader(ctx);
    const exception = await reader.getException(broken);
    expect(exception).toMatchObject({ id: broken, kind: "added" });
    expect(exception?.windows).toBeUndefined();
    return await reader.listExceptions({
      professionalId: proA,
      from: "2026-10-12",
      to: "2026-10-12",
    });
  });
  // Si se descartara en silencio, con una cancelación se ofrecerían cupos
  // retirados. Las reglas de validez son de TI2-81 y no se repiten aquí.
  expect(exceptions.status === "ok" && exceptions.data.map((item) => item.id)).toEqual([broken]);
  expect(() =>
    expandAvailabilitySlots({
      professionalId: proA,
      blocks: [],
      exceptions: exceptions.status === "ok" ? exceptions.data : [],
      from: "2026-10-12",
      to: "2026-10-12",
      timeZone: "UTC",
    }),
  ).toThrow("el agregado de un día requiere al menos una ventana");
});

test("repositorio de disponibilidad TI2-95: lo leído alimenta la expansión de TI2-81", async () => {
  const t = convexTest(schema, modules);
  const { proA } = await seedTi95Professionals(t);
  const room = await seedTi83Space(t, {
    campus: "Norte",
    building: "C",
    floor: "2",
    room: "C-204",
  });
  const block = await seedTi83Block(t, { professionalId: proA, weekday: 1, spaceId: room });
  // La cancelación del lunes solo aplica si la fecha guardada vuelve como
  // "2026-10-12"; si la conversión corriera un día, aparecerían sus cupos.
  await seedTi83Exception(t, { professionalId: proA, date: TI83_MONDAY, blockId: block });
  await seedTi83Exception(t, {
    professionalId: proA,
    date: TI83_TUESDAY,
    kind: "added",
    startMinute: 600,
    endMinute: 660,
    slotMinutes: 30,
    modality: "online",
  });

  const slots = await t.run(async (ctx) => {
    const reader = availabilityReader(ctx);
    const blocks = await reader.listActiveBlocks(proA);
    const exceptions = await reader.listExceptions({
      professionalId: proA,
      from: "2026-10-12",
      to: "2026-10-13",
    });
    if (blocks.status !== "ok" || exceptions.status !== "ok") {
      throw new Error("Lectura de disponibilidad rechazada.");
    }
    return expandAvailabilitySlots({
      professionalId: proA,
      blocks: blocks.data,
      exceptions: exceptions.data,
      from: "2026-10-12",
      to: "2026-10-13",
      timeZone: "UTC",
    });
  });
  expect(slots.map((slot) => [slot.date, slot.startAt, slot.modality])).toEqual([
    ["2026-10-13", TI83_TUESDAY + 600 * 60_000, "online"],
    ["2026-10-13", TI83_TUESDAY + 630 * 60_000, "online"],
  ]);
});

async function countTi95Rows(
  t: ReturnType<typeof convexTest>,
  table: "availabilityBlocks" | "availabilityExceptions",
) {
  return await t.run(async (ctx) => (await ctx.db.query(table).collect()).length);
}

test("repositorio de disponibilidad TI2-95: guarda bloques que la expansión acepta y rechaza el resto sin escribir", async () => {
  const t = convexTest(schema, modules);
  const { proA, proB } = await seedTi95Professionals(t);
  const room = await seedTi83Space(t, {
    campus: "Norte",
    building: "C",
    floor: "2",
    room: "C-204",
  });
  const retiredRoom = await seedTi83Space(t, {
    campus: "Norte",
    building: "C",
    floor: "1",
    room: "C-101",
    isActive: false,
  });

  await t.run(async (ctx) => {
    const writer: AvailabilityWriter = availabilityWriter(ctx);
    const reader = availabilityReader(ctx);
    const valid = {
      professionalId: proA,
      weekday: 1,
      startMinute: 540,
      endMinute: 720,
      slotMinutes: 60,
      modality: "inPerson" as const,
      spaceId: room,
    };
    const inPerson = await writer.insertBlock(valid);
    const online = await writer.insertBlock({
      professionalId: proA,
      weekday: 2,
      startMinute: 600,
      endMinute: 660,
      slotMinutes: 30,
      modality: "online",
    });
    if (inPerson.status !== "ok" || online.status !== "ok") {
      throw new Error("Escritura válida rechazada.");
    }
    expect(await reader.getBlock(inPerson.data.blockId)).toEqual({
      id: inPerson.data.blockId,
      ...valid,
      isActive: true,
      version: "v1",
    });
    expect("spaceId" in (await reader.getBlock(online.data.blockId))!).toBe(false);

    const rejected = [
      { ...valid, spaceId: undefined },
      { ...valid, modality: "online" as const },
      { ...valid, spaceId: retiredRoom },
      { ...valid, spaceId: proB },
      { ...valid, weekday: 7 },
      { ...valid, startMinute: 720, endMinute: 540 },
      { ...valid, slotMinutes: 240 },
      { ...valid, professionalId: room },
    ];
    for (const block of rejected) {
      expect(await writer.insertBlock(block)).toEqual(TI95_CONFLICT);
    }
  });
  expect(await countTi95Rows(t, "availabilityBlocks")).toBe(2);
});

test("repositorio de disponibilidad TI2-95: editar, retirar y reactivar un bloque conserva a su dueño", async () => {
  const t = convexTest(schema, modules);
  const { proA, proB } = await seedTi95Professionals(t);
  const room = await seedTi83Space(t, {
    campus: "Norte",
    building: "C",
    floor: "2",
    room: "C-204",
  });
  const retiredRoom = await seedTi83Space(t, {
    campus: "Norte",
    building: "C",
    floor: "1",
    room: "C-101",
    isActive: false,
  });
  const inPerson = {
    professionalId: proA,
    weekday: 1,
    startMinute: 540,
    endMinute: 720,
    slotMinutes: 60,
    modality: "inPerson" as const,
    spaceId: room,
  };
  const ids = await t.run(async (ctx) => {
    const writer = availabilityWriter(ctx);
    const first = await writer.insertBlock(inPerson);
    const second = await writer.insertBlock({ ...inPerson, weekday: 3 });
    if (first.status !== "ok" || second.status !== "ok") {
      throw new Error("Escritura válida rechazada.");
    }
    return { first: first.data.blockId, second: second.data.blockId };
  });

  await t.run(async (ctx) => {
    const writer = availabilityWriter(ctx);
    const reader = availabilityReader(ctx);
    // Pasar a en línea quita la sala; el dueño guardado no cambia.
    expect(
      await writer.updateBlock(ids.first, {
        weekday: 2,
        startMinute: 600,
        endMinute: 720,
        slotMinutes: 30,
        modality: "online",
      }),
    ).toEqual({ status: "ok", data: null });
    const updated = await reader.getBlock(ids.first);
    expect(updated).toMatchObject({
      professionalId: proA,
      weekday: 2,
      startMinute: 600,
      endMinute: 720,
      slotMinutes: 30,
      modality: "online",
    });
    expect("spaceId" in updated!).toBe(false);
    // Una edición inválida no toca la fila: en línea con sala, sala retirada
    // o un id que no es de sala.
    for (const spaceId of [room, retiredRoom, proA]) {
      expect(
        await writer.updateBlock(ids.first, {
          weekday: 2,
          startMinute: 600,
          endMinute: 720,
          slotMinutes: 30,
          modality: spaceId === room ? "online" : "inPerson",
          spaceId,
        }),
      ).toEqual(TI95_CONFLICT);
    }
    expect(await reader.getBlock(ids.first)).toEqual(updated);
    expect(await writer.updateBlock(room, { ...inPerson, weekday: 2 })).toEqual(TI95_CONFLICT);
    // Un `professionalId` que llegue junto a la ventana no cambia al dueño.
    const withOtherOwner = { ...inPerson, weekday: 4, professionalId: proB };
    expect(await writer.updateBlock(ids.first, withOtherOwner)).toEqual({
      status: "ok",
      data: null,
    });
    expect(await reader.getBlock(ids.first)).toMatchObject({ professionalId: proA, weekday: 4 });

    expect(await writer.setBlockActive(ids.first, false)).toEqual({ status: "ok", data: null });
    expect(await reader.getBlock(ids.first)).toMatchObject({ isActive: false });
    expect(await writer.setBlockActive(ids.first, true)).toEqual({ status: "ok", data: null });
    expect(await reader.getBlock(ids.first)).toMatchObject({ isActive: true });
    expect(await writer.setBlockActive(room, false)).toEqual(TI95_CONFLICT);

    // Con la sala vigente el bloque presencial vuelve; con la sala retirada
    // del catálogo, no.
    expect(await writer.setBlockActive(ids.second, false)).toEqual({ status: "ok", data: null });
    expect(await writer.setBlockActive(ids.second, true)).toEqual({ status: "ok", data: null });
    expect(await reader.getBlock(ids.second)).toMatchObject({ isActive: true });
    expect(await writer.setBlockActive(ids.second, false)).toEqual({ status: "ok", data: null });
    await ctx.db.patch(room, { isActive: false });
    expect(await writer.setBlockActive(ids.second, true)).toEqual(TI95_CONFLICT);
    expect(await reader.getBlock(ids.second)).toMatchObject({ isActive: false });
  });
});

test("repositorio de disponibilidad TI2-95: guarda excepciones válidas y rechaza el resto sin escribir", async () => {
  const t = convexTest(schema, modules);
  const { proA, proB } = await seedTi95Professionals(t);
  const room = await seedTi83Space(t, {
    campus: "Norte",
    building: "C",
    floor: "2",
    room: "C-204",
  });
  const retiredRoom = await seedTi83Space(t, {
    campus: "Norte",
    building: "C",
    floor: "1",
    room: "C-101",
    isActive: false,
  });
  const window = {
    startMinute: 600,
    endMinute: 660,
    slotMinutes: 30,
    modality: "inPerson" as const,
    spaceId: room,
  };

  const ids = await t.run(async (ctx) => {
    const writer: AvailabilityWriter = availabilityWriter(ctx);
    const own = await writer.insertBlock({ professionalId: proA, weekday: 1, ...window });
    const foreign = await writer.insertBlock({
      professionalId: proB,
      weekday: 1,
      startMinute: 600,
      endMinute: 660,
      slotMinutes: 30,
      modality: "online",
    });
    const dayCancel = await writer.insertException({
      professionalId: proA,
      date: "2026-10-12",
      kind: "cancelled",
    });
    if (own.status !== "ok" || foreign.status !== "ok" || dayCancel.status !== "ok") {
      throw new Error("Escritura válida rechazada.");
    }
    const blockCancel = await writer.insertException({
      professionalId: proA,
      date: "2026-10-19",
      kind: "cancelled",
      blockId: own.data.blockId,
    });
    const added = await writer.insertException({
      professionalId: proA,
      date: "2026-10-13",
      kind: "added",
      windows: [window],
    });
    expect(blockCancel.status).toBe("ok");
    expect(added.status).toBe("ok");

    const base = { professionalId: proA, date: "2026-10-14" };
    const rejected = [
      // Repite la cancelación del día completo ya guardada.
      { ...base, date: "2026-10-12", kind: "cancelled" as const },
      { ...base, kind: "cancelled" as const, blockId: foreign.data.blockId },
      { ...base, kind: "cancelled" as const, blockId: room },
      { ...base, kind: "cancelled" as const, windows: [window] },
      { ...base, kind: "added" as const },
      // Dos ventanas válidas: se rechaza por traer más de una, no por ellas.
      {
        ...base,
        kind: "added" as const,
        windows: [window, { ...window, startMinute: 700, endMinute: 760 }],
      },
      { ...base, kind: "added" as const, blockId: own.data.blockId, windows: [window] },
      { ...base, kind: "added" as const, windows: [{ ...window, spaceId: undefined }] },
      { ...base, kind: "added" as const, windows: [{ ...window, spaceId: retiredRoom }] },
      { ...base, date: "2026-02-30", kind: "cancelled" as const },
      { ...base, professionalId: room, kind: "cancelled" as const },
    ];
    for (const exception of rejected) {
      expect(await writer.insertException(exception)).toEqual(TI95_CONFLICT);
    }
    return { dayCancel: dayCancel.data.exceptionId, own: own.data.blockId };
  });
  expect(await countTi95Rows(t, "availabilityExceptions")).toBe(3);

  await t.run(async (ctx) => {
    const reader = availabilityReader(ctx);
    const blocks = await reader.listActiveBlocks(proA);
    const exceptions = await reader.listExceptions({
      professionalId: proA,
      from: "2026-10-12",
      to: "2026-10-19",
    });
    if (blocks.status !== "ok" || exceptions.status !== "ok") {
      throw new Error("Lectura de disponibilidad rechazada.");
    }
    expect(exceptions.data.map((item) => [item.date, item.kind])).toEqual([
      ["2026-10-12", "cancelled"],
      ["2026-10-13", "added"],
      ["2026-10-19", "cancelled"],
    ]);
    // EXCEPCIONES_DISPONIBILIDAD del MER no tiene motivo (TI2-165).
    expect(exceptions.data[0]).not.toHaveProperty("reason");
    // Lo escrito siempre se puede expandir.
    const slots = expandAvailabilitySlots({
      professionalId: proA,
      blocks: blocks.data,
      exceptions: exceptions.data,
      from: "2026-10-12",
      to: "2026-10-19",
      timeZone: "UTC",
    });
    expect(slots.map((slot) => slot.date)).toEqual(["2026-10-13", "2026-10-13"]);

    const writer = availabilityWriter(ctx);
    expect(await writer.removeException(ids.dayCancel)).toEqual({ status: "ok", data: null });
    expect(await writer.removeException(ids.dayCancel)).toEqual(TI95_CONFLICT);
    expect(await writer.removeException(ids.own)).toEqual(TI95_CONFLICT);
  });
  expect(await countTi95Rows(t, "availabilityExceptions")).toBe(2);
});

test("repositorio de disponibilidad TI2-95: las escrituras respetan los topes que después permiten leer", async () => {
  const t = convexTest(schema, modules);
  const { proA, proB } = await seedTi95Professionals(t);
  const online = {
    startMinute: 540,
    endMinute: 600,
    slotMinutes: 30,
    modality: "online" as const,
  };
  const retired = await t.run(async (ctx) => {
    for (let index = 0; index < MAX_ACTIVE_BLOCKS - 1; index += 1) {
      await ctx.db.insert("availabilityBlocks", {
        professionalId: proA,
        weekday: index % 7,
        ...online,
        isActive: true,
      });
    }
    // 299 excepciones en los 90 días anteriores a la fecha que se escribe.
    for (let index = 0; index < MAX_EXCEPTIONS_IN_RANGE - 1; index += 1) {
      await ctx.db.insert("availabilityExceptions", {
        professionalId: proB,
        date: TI83_MONDAY + (index % 90) * TI95_DAY_MS,
        kind: "cancelled",
      });
    }
    return await ctx.db.insert("availabilityBlocks", {
      professionalId: proA,
      weekday: 0,
      ...online,
      isActive: false,
    });
  });

  await t.run(async (ctx) => {
    const writer = availabilityWriter(ctx);
    const reader = availabilityReader(ctx);
    // Bloques: el que completa el tope entra; el siguiente y la reactivación no.
    expect((await writer.insertBlock({ professionalId: proA, weekday: 1, ...online })).status).toBe(
      "ok",
    );
    expect(await writer.insertBlock({ professionalId: proA, weekday: 2, ...online })).toEqual(
      TI95_CONFLICT,
    );
    expect(await writer.setBlockActive(retired, true)).toEqual(TI95_CONFLICT);
    const blocks = await reader.listActiveBlocks(proA);
    expect(blocks.status === "ok" && blocks.data.length).toBe(MAX_ACTIVE_BLOCKS);

    // Excepciones: la que completa el tope en 92 días entra y se sigue leyendo;
    // la siguiente, a un día de distancia, no.
    const day90 = { professionalId: proB, date: "2027-01-10", kind: "cancelled" as const };
    expect((await writer.insertException(day90)).status).toBe("ok");
    expect(await writer.insertException({ ...day90, date: "2027-01-11" })).toEqual(TI95_CONFLICT);
    const exceptions = await reader.listExceptions({
      professionalId: proB,
      from: "2026-10-12",
      to: "2027-01-11",
    });
    expect(exceptions.status === "ok" && exceptions.data.length).toBe(MAX_EXCEPTIONS_IN_RANGE);
  });
});

/**
 * Repositorio de espacios (TI2-95): lecturas técnicas que usa disponibilidad,
 * el puerto que las entrega con el contrato `Space` y creación de salas sin
 * repetir la ubicación. El catálogo publicado es de TI2-99.
 */

const TI95_C204 = { campus: "Norte", building: "C", floor: "2", room: "C-204" };

test("repositorio de espacios TI2-95: lecturas técnicas con el catálogo vacío y con una sala retirada", async () => {
  const t = convexTest(schema, modules);
  const { proA } = await seedTi95Professionals(t);

  await t.run(async (ctx) => {
    // Con el catálogo vacío ninguna lectura inventa una sala.
    expect(await getSpaceRow(ctx, proA)).toBe(null);
    expect(await getSpaceRow(ctx, "no-es-un-id")).toBe(null);
    expect(await findSpaceRowByLocation(ctx, TI95_C204)).toBe(null);
  });

  const retired = await seedTi83Space(t, { ...TI95_C204, isActive: false });
  const deleted = await seedTi83Space(t, { ...TI95_C204, room: "C-205" });
  await t.run(async (ctx) => {
    await ctx.db.delete(deleted);
  });

  await t.run(async (ctx) => {
    // La lectura técnica también ve la sala retirada: disponibilidad decide
    // con `isActive` que no sirve para un bloque.
    expect(await getSpaceRow(ctx, retired)).toMatchObject({ _id: retired, isActive: false });
    expect(await findSpaceRowByLocation(ctx, TI95_C204)).toMatchObject({ _id: retired });
    expect(await getSpaceRow(ctx, deleted)).toBe(null);
    expect(await findSpaceRowByLocation(ctx, { ...TI95_C204, room: "C-205" })).toBe(null);
  });
});

test("repositorio de espacios TI2-95: crea salas vigentes sin repetir la ubicación", async () => {
  const t = convexTest(schema, modules);
  const retired = await seedTi83Space(t, { ...TI95_C204, room: "C-101", isActive: false });

  await t.run(async (ctx) => {
    const created = await insertSpace(ctx, {
      ...TI95_C204,
      accessConditions: "Rampa ficticia",
      arrivalInstructions: "Instrucción de llegada ficticia",
    });
    if (created.status !== "ok") {
      throw new Error("Creación válida rechazada.");
    }
    // El vocabulario del contrato se guarda con el del esquema.
    expect(await getSpaceRow(ctx, created.data.spaceId)).toMatchObject({
      ...TI95_C204,
      accessConditions: "Rampa ficticia",
      accessInstructions: "Instrucción de llegada ficticia",
      isActive: true,
    });

    const sameRoom = {
      ...TI95_C204,
      accessConditions: "Otra condición ficticia",
      arrivalInstructions: "Otra instrucción ficticia",
    };
    // Misma ubicación con otras condiciones, o la de una sala retirada: es la
    // misma sala.
    expect(await insertSpace(ctx, sameRoom)).toEqual(TI95_CONFLICT);
    expect(await insertSpace(ctx, { ...sameRoom, room: "C-101" })).toEqual(TI95_CONFLICT);
    // El rechazo no sobrescribe las salas que ya estaban.
    expect(await getSpaceRow(ctx, created.data.spaceId)).toMatchObject({
      accessConditions: "Rampa ficticia",
      accessInstructions: "Instrucción de llegada ficticia",
    });
    expect(await getSpaceRow(ctx, retired)).toMatchObject({
      accessConditions: "Condición de acceso ficticia",
      accessInstructions: "Instrucción de llegada ficticia",
      isActive: false,
    });
    // Otro piso es otra sala.
    expect((await insertSpace(ctx, { ...sameRoom, floor: "3" })).status).toBe("ok");
  });
  expect(await t.run(async (ctx) => (await ctx.db.query("spaces").collect()).length)).toBe(3);
});

test("repositorio de espacios TI2-95: el puerto técnico entrega el contrato Space con su vigencia", async () => {
  const t = convexTest(schema, modules);
  const { proA } = await seedTi95Professionals(t);
  const active = await seedTi83Space(t, TI95_C204);
  const retired = await seedTi83Space(t, { ...TI95_C204, room: "C-205", isActive: false });
  const deleted = await seedTi83Space(t, { ...TI95_C204, room: "C-206" });
  await t.run(async (ctx) => {
    await ctx.db.delete(deleted);
  });
  const contract = {
    campus: "Norte",
    building: "C",
    floor: "2",
    accessConditions: "Condición de acceso ficticia",
    arrivalInstructions: "Instrucción de llegada ficticia",
    version: SPACE_CATALOG_CONTRACT_VERSION,
  };

  await t.run(async (ctx) => {
    const reader: SpaceReader = spaceReader(ctx);
    // Claves exactas: el contrato de TI2-87 más `isActive`, sin `_id`,
    // `_creationTime` ni el `accessInstructions` del esquema.
    expect(await reader.getSpace(active)).toStrictEqual({
      ...contract,
      id: active,
      room: "C-204",
      isActive: true,
    });
    expect(await reader.findSpaceByLocation(TI95_C204)).toStrictEqual({
      ...contract,
      id: active,
      room: "C-204",
      isActive: true,
    });
    // La lectura técnica también ve la sala retirada.
    const retiredSpace = { ...contract, id: retired, room: "C-205", isActive: false };
    expect(await reader.getSpace(retired)).toStrictEqual(retiredSpace);
    expect(await reader.findSpaceByLocation({ ...TI95_C204, room: "C-205" })).toStrictEqual(
      retiredSpace,
    );
    // Borrada, de otra tabla o sin forma de id responde como una inexistente.
    expect(await reader.getSpace(deleted)).toBe(null);
    expect(await reader.getSpace(proA)).toBe(null);
    expect(await reader.getSpace("no-es-un-id")).toBe(null);
    expect(await reader.findSpaceByLocation({ ...TI95_C204, room: "C-206" })).toBe(null);
  });
});

// ── TI2-111: necesidades y condiciones como líneas de texto ──────────────────
//
// Decisión provisional de TI2-111: cada línea guardada es una necesidad con
// su texto como identificador, y una sala cubre solo las líneas que repite.
// Estas pruebas fijan esa traducción y que nunca rebaja una necesidad.

test("TI2-111: cada línea del texto guardado es una necesidad, sin vacías ni repetidas", () => {
  expect(accessNeedsFromLines("  Sala físicamente accesible \n\nPersona de apoyo\r\n")).toEqual([
    { id: "Sala físicamente accesible", label: "Sala físicamente accesible" },
    { id: "Persona de apoyo", label: "Persona de apoyo" },
  ]);
  expect(accessNeedsFromLines("Persona de apoyo\nPersona de apoyo")).toHaveLength(1);
  expect(accessNeedsFromLines("   \n")).toEqual([]);
  // El texto libre de la solicitud también es una necesidad: no se descarta.
  expect(accessNeedsFromLines("Necesidad descrita con palabras propias")).toEqual([
    {
      id: "Necesidad descrita con palabras propias",
      label: "Necesidad descrita con palabras propias",
    },
  ]);
});

test("TI2-111: los adaptadores entregan necesidades y salas vigentes con la misma traducción", async () => {
  const t = convexTest(schema, modules);
  const studentId = await seedUser(t, {
    subject: "ti111-db-est-1",
    email: "ti111-db-est-1@alu.uct.cl",
    role: "student",
  });
  const accompanimentId = await t.run(async (ctx) => {
    return await ctx.db.insert("accompaniments", {
      studentId,
      status: "active",
      objective: "Objetivo ficticio",
      accessNeeds: "Sala físicamente accesible\nPersona de apoyo",
    });
  });
  const roomFields = {
    campus: "Campus ficticio",
    building: "B",
    floor: "1",
    accessInstructions: "Instrucción de llegada ficticia",
  };
  const coveringRoom = await t.run(async (ctx) => {
    return await ctx.db.insert("spaces", {
      ...roomFields,
      room: "Cubre todo",
      accessConditions: "Persona de apoyo\nSala físicamente accesible\nReducción de estímulos",
      isActive: true,
    });
  });
  const partialRoom = await t.run(async (ctx) => {
    return await ctx.db.insert("spaces", {
      ...roomFields,
      room: "Cubre una",
      accessConditions: "Sala físicamente accesible",
      isActive: true,
    });
  });
  const retiredRoom = await t.run(async (ctx) => {
    return await ctx.db.insert("spaces", {
      ...roomFields,
      room: "Retirada",
      accessConditions: "Sala físicamente accesible\nPersona de apoyo",
      isActive: false,
    });
  });

  const result = await t.run(async (ctx) => {
    const needsReader: AccompanimentNeedsReader = accompanimentNeedsReader(ctx);
    const spaces: CompatibilitySpaceSource = compatibilitySpaceSource(ctx);
    const entry = await needsReader.findAccompanimentNeeds(accompanimentId);
    if (entry === null) throw new Error("Se esperaban necesidades");
    const decide = async (spaceId: string) => {
      const space = await spaces.findCompatibilitySpace(spaceId);
      return space === null
        ? "sin sala"
        : assessCompatibility(entry.needs, { modality: "inPerson", space }).compatible;
    };
    return {
      entry,
      ajena: await needsReader.findAccompanimentNeeds(studentId),
      inexistente: await needsReader.findAccompanimentNeeds("no-existe"),
      cubreTodo: await decide(coveringRoom),
      cubreUna: await decide(partialRoom),
      retirada: await decide(retiredRoom),
      otraTabla: await decide(accompanimentId),
      enLinea: assessCompatibility(entry.needs, {
        modality: "online",
        onlineSupports: await spaces.listOnlineSupports(),
      }).compatible,
      enLineaSinNecesidades: assessCompatibility([], {
        modality: "online",
        onlineSupports: await spaces.listOnlineSupports(),
      }).compatible,
    };
  });

  expect(result.entry).toEqual({
    _id: accompanimentId,
    needs: [
      { id: "Sala físicamente accesible", label: "Sala físicamente accesible" },
      { id: "Persona de apoyo", label: "Persona de apoyo" },
    ],
  });
  expect(result).toMatchObject({
    ajena: null,
    inexistente: null,
    cubreTodo: true,
    cubreUna: false,
    retirada: "sin sala",
    otraTabla: "sin sala",
    enLinea: false,
    enLineaSinNecesidades: true,
  });
});

// ── TI2-118: eventos de notificación y registro de seguimiento ──────────────

/** Estudiante, profesional y atención ficticios para TI2-118. */
async function seedTi118Appointment(
  t: ReturnType<typeof convexTest>,
  suffix: string,
  status: "scheduled" | "completed" | "no_show" = "completed",
) {
  const student = await seedUser(t, {
    subject: `ti118-est-${suffix}`,
    email: `ti118est${suffix}@alu.uct.cl`,
    role: "student",
  });
  const professional = await seedUser(t, {
    subject: `ti118-pro-${suffix}`,
    email: `ti118pro${suffix}@uct.cl`,
    role: "professional",
  });
  const accompanimentId = await seedAccompaniment(t, student);
  const appointmentId = await seedTi83Appointment(t, {
    accompanimentId,
    studentId: student,
    professionalId: professional,
    modality: "online",
    startsAt: TI83_MONDAY_9H,
    endsAt: TI83_MONDAY_10H,
    status,
  });
  return { student, professional, accompanimentId, appointmentId };
}

/** Todas las filas de seguimiento y notas, para comprobar qué se escribió. */
async function readTi118FollowUpTables(t: ReturnType<typeof convexTest>) {
  return await t.run(async (ctx) => ({
    records: await ctx.db.query("followUpRecords").take(10),
    agreements: await ctx.db.query("followUpAgreements").take(10),
    tasks: await ctx.db.query("followUpTasks").take(10),
    notes: await ctx.db.query("followUpNotes").take(10),
  }));
}

test("TI2-118: el evento guarda solo sus referencias mínimas y el reintento no lo duplica", async () => {
  const t = convexTest(schema, modules);
  const { student, professional, appointmentId } = await seedTi118Appointment(t, "a");
  const [event] = notificationEventsForCreation(
    { appointmentId, studentId: student, professionalId: professional },
    TI83_MONDAY,
    student,
  );

  const first = await t.run(async (ctx) => await recordNotificationEvent(ctx, event));
  const retry = await t.run(async (ctx) => await recordNotificationEvent(ctx, event));
  expect(first.status).toBe("recorded");
  expect(retry).toEqual({
    status: "duplicate",
    eventId: first.status === "recorded" ? first.eventId : null,
  });

  const rows = await t.run(async (ctx) => await ctx.db.query("notificationEvents").take(10));
  expect(rows).toHaveLength(1);
  const { _id, _creationTime, ...stored } = rows[0];
  expect(stored).toEqual({
    kind: "appointment_scheduled",
    appointmentId,
    recipientId: student,
    occurredAt: TI83_MONDAY,
    version: "v1",
    idempotencyKey: notificationIdempotencyKey(event),
  });
});

test("TI2-118: un campo extra con texto libre no llega a la fila del evento", async () => {
  const t = convexTest(schema, modules);
  const { student, appointmentId } = await seedTi118Appointment(t, "b");
  const smuggled = {
    kind: "appointment_cancelled",
    appointmentId,
    recipientId: student,
    occurredAt: TI83_MONDAY,
    version: "v1",
    cancelReason: "Motivo libre ficticio",
    body: "Nota interna ficticia",
  } as NotificationEvent;

  await t.run(async (ctx) => await recordNotificationEvent(ctx, smuggled));
  const rows = await t.run(async (ctx) => await ctx.db.query("notificationEvents").take(10));
  expect(rows).toHaveLength(1);
  expect(Object.keys(rows[0]).sort()).toEqual(
    [
      "_creationTime",
      "_id",
      "appointmentId",
      "idempotencyKey",
      "kind",
      "occurredAt",
      "recipientId",
      "version",
    ].sort(),
  );
  expect(JSON.stringify(rows[0])).not.toMatch(/Motivo libre|Nota interna/);

  // El esquema tampoco acepta un texto libre insertado por otra vía.
  const { _id, _creationTime, ...fields } = rows[0];
  await expect(
    t.run(async (ctx) => {
      await ctx.db.insert("notificationEvents", {
        ...fields,
        idempotencyKey: "otra-clave",
        reason: "Motivo libre ficticio",
      } as never);
    }),
  ).rejects.toThrow(/reason/);
});

test("TI2-118: cada destinatario y cada cambio tienen su propio evento", async () => {
  const t = convexTest(schema, modules);
  const { student, professional, appointmentId } = await seedTi118Appointment(t, "c");
  const subject = { appointmentId, studentId: student, professionalId: professional };
  const coordinated = notificationEventsForTransition(subject, {
    from: "scheduled",
    to: "rescheduled",
    actorId: "actor-ficticio",
    occurredAt: TI83_MONDAY,
  });
  expect(coordinated).toHaveLength(2);

  await t.run(async (ctx) => await recordNotificationEvents(ctx, coordinated));
  const retried = await t.run(async (ctx) => await recordNotificationEvents(ctx, coordinated));
  expect(retried.map((result) => result.status)).toEqual(["duplicate", "duplicate"]);
  // Otro instante es otro cambio, aunque la clase y el destinatario coincidan.
  const later = await t.run(
    async (ctx) =>
      await recordNotificationEvent(ctx, { ...coordinated[0], occurredAt: TI83_MONDAY + 1 }),
  );
  expect(later.status).toBe("recorded");

  const studentPage = await t.run(
    async (ctx) =>
      await paginateNotificationEventsForRecipient(ctx, student, { numItems: 10, cursor: null }),
  );
  expect(studentPage.page.map((event) => event.occurredAt)).toEqual([TI83_MONDAY + 1, TI83_MONDAY]);
  expect(studentPage.page[0]).not.toHaveProperty("idempotencyKey");

  const appointmentPage = await t.run(
    async (ctx) =>
      await paginateNotificationEventsForAppointment(ctx, appointmentId, {
        numItems: 10,
        cursor: null,
      }),
  );
  expect(appointmentPage.page).toHaveLength(3);
  expect(new Set(appointmentPage.page.map((event) => event.recipientId))).toEqual(
    new Set([student, professional]),
  );
});

test("TI2-118: referencias inválidas del evento no escriben", async () => {
  const t = convexTest(schema, modules);
  const { student, appointmentId } = await seedTi118Appointment(t, "d");
  const outsider = await seedUser(t, {
    subject: "ti118-ajeno",
    email: "ti118ajeno@alu.uct.cl",
    role: "student",
  });
  const gone = await seedTi118Appointment(t, "e");
  await t.run(async (ctx) => {
    await ctx.db.delete(gone.appointmentId);
  });
  const base = {
    kind: "appointment_no_show",
    appointmentId,
    recipientId: student,
    occurredAt: TI83_MONDAY,
    version: "v1",
  } as const;

  const results = await t.run(async (ctx) => [
    // El destinatario no participa de la atención.
    await recordNotificationEvent(ctx, { ...base, recipientId: outsider }),
    // La atención ya no existe.
    await recordNotificationEvent(ctx, {
      ...base,
      appointmentId: gone.appointmentId,
      recipientId: gone.student,
    }),
    // Identificadores de otra tabla.
    await recordNotificationEvent(ctx, { ...base, appointmentId: student }),
    await recordNotificationEvent(ctx, { ...base, recipientId: appointmentId }),
  ]);
  expect(results).toEqual(Array(4).fill({ status: "invalid_reference" }));
  const rows = await t.run(async (ctx) => await ctx.db.query("notificationEvents").take(10));
  expect(rows).toHaveLength(0);
});

// ── Avisos, entregas, push y Calendar (TI2-145) ─────────────────────────────

test("TI2-145: el aviso de solicitud guarda su recurso y el reintento no lo duplica", async () => {
  const t = convexTest(schema, modules);
  const student = await seedUser(t, {
    subject: "ti145-sol-est",
    email: "ti145sol@alu.uct.cl",
    role: "student",
  });
  const requestId = await seedRequest(t, student, "received");
  const [event] = notificationEventsForRequestReceived(
    { requestId, studentId: student },
    TI83_MONDAY,
  );

  const first = await t.run(async (ctx) => await recordNotificationEvent(ctx, event));
  const retry = await t.run(async (ctx) => await recordNotificationEvent(ctx, event));
  expect(first.status).toBe("recorded");
  expect(retry).toEqual({
    status: "duplicate",
    eventId: first.status === "recorded" ? first.eventId : null,
  });

  const rows = await t.run(async (ctx) => await ctx.db.query("notificationEvents").take(10));
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({
    kind: "request_received",
    requestId,
    recipientId: student,
    occurredAt: TI83_MONDAY,
    version: "v1",
  });
  expect(rows[0]).not.toHaveProperty("appointmentId");
  expect(rows[0]).not.toHaveProperty("readAt");

  const page = await t.run(
    async (ctx) =>
      await paginateNotificationEventsForRequest(ctx, requestId, {
        numItems: 10,
        cursor: null,
      }),
  );
  expect(page.page).toHaveLength(1);
  expect(page.page[0]).toMatchObject({
    kind: "request_received",
    requestId,
    recipientId: student,
    readStatus: "pending",
  });
  expect(page.page[0]).not.toHaveProperty("idempotencyKey");
});

test("TI2-145: el aviso de solicitud solo acepta destinatarios vinculados a ella", async () => {
  const t = convexTest(schema, modules);
  const student = await seedUser(t, {
    subject: "ti145-ref-est",
    email: "ti145refest@alu.uct.cl",
    role: "student",
  });
  const professional = await seedUser(t, {
    subject: "ti145-ref-pro",
    email: "ti145refpro@uct.cl",
    role: "professional",
  });
  const outsider = await seedUser(t, {
    subject: "ti145-ref-ajeno",
    email: "ti145refajeno@alu.uct.cl",
    role: "student",
  });
  const requestId = await seedRequest(t, student, "received");
  await t.run(async (ctx) => {
    await ctx.db.patch(requestId, { takenBy: professional });
  });

  // El constructor admite cualquier destinatario: el repositorio es quien
  // rechaza al que no está vinculado a la solicitud.
  const toRecipient = (recipientId: Id<"users">, occurredAt: number) =>
    toNotificationEvent({ kind: "request_received", requestId, recipientId, occurredAt });
  const toStudent = toRecipient(student, TI83_MONDAY);
  const toProfessional = toRecipient(professional, TI83_MONDAY + 1);
  const toOutsider = toRecipient(outsider, TI83_MONDAY + 2);
  const results = await t.run(async (ctx) => [
    await recordNotificationEvent(ctx, toStudent),
    await recordNotificationEvent(ctx, toProfessional),
    await recordNotificationEvent(ctx, toOutsider),
    // El identificador de una solicitud no se acepta como atención.
    await recordNotificationEvent(ctx, {
      kind: "appointment_scheduled",
      appointmentId: requestId,
      recipientId: student,
      occurredAt: TI83_MONDAY,
    } as never),
  ]);
  expect(results.map((result) => result.status)).toEqual([
    "recorded",
    "recorded",
    "invalid_reference",
    "invalid_reference",
  ]);
});

test("TI2-145: cada destinatario marca leído y los pendientes no se mezclan", async () => {
  const t = convexTest(schema, modules);
  const { student, professional, appointmentId } = await seedTi118Appointment(t, "lectura");
  const subjectForRead = { appointmentId, studentId: student, professionalId: professional };
  const [created] = notificationEventsForCreation(subjectForRead, TI83_MONDAY, student);
  const [noShow] = notificationEventsForTransition(subjectForRead, {
    from: "scheduled",
    to: "no_show",
    actorId: professional,
    occurredAt: TI83_MONDAY + 1,
  });
  const [cancelled] = notificationEventsForTransition(subjectForRead, {
    from: "scheduled",
    to: "cancelled_by_cereti",
    actorId: professional,
    occurredAt: TI83_MONDAY + 2,
  });

  const recorded = await t.run(async (ctx) => ({
    created: await recordNotificationEvent(ctx, created),
    noShow: await recordNotificationEvent(ctx, noShow),
    cancelled: await recordNotificationEvent(ctx, cancelled),
  }));
  const createdResult = recorded.created;
  const noShowResult = recorded.noShow;
  const cancelledResult = recorded.cancelled;
  if (
    createdResult.status !== "recorded" ||
    noShowResult.status !== "recorded" ||
    cancelledResult.status !== "recorded"
  ) {
    throw new Error("Los tres avisos ficticios deben registrarse.");
  }

  const read = await t.run(
    async (ctx) =>
      await markNotificationEventRead(ctx, student, createdResult.eventId, TI83_MONDAY + 10),
  );
  expect(read).toEqual({
    status: "marked",
    eventId: createdResult.eventId,
    readAt: TI83_MONDAY + 10,
  });
  const repeated = await t.run(
    async (ctx) =>
      await markNotificationEventRead(ctx, student, createdResult.eventId, TI83_MONDAY + 20),
  );
  expect(repeated).toEqual({
    status: "already_read",
    eventId: createdResult.eventId,
    readAt: TI83_MONDAY + 10,
  });
  // Otro destinatario no puede marcar el aviso ajeno ni cambia su instante.
  const foreign = await t.run(
    async (ctx) =>
      await markNotificationEventRead(ctx, professional, createdResult.eventId, TI83_MONDAY + 30),
  );
  expect(foreign).toEqual({ status: "not_found" });

  const pendingFirst = await t.run(
    async (ctx) =>
      await paginateNotificationEventsForRecipientByReadStatus(ctx, student, "pending", {
        numItems: 1,
        cursor: null,
      }),
  );
  const pendingSecond = await t.run(
    async (ctx) =>
      await paginateNotificationEventsForRecipientByReadStatus(ctx, student, "pending", {
        numItems: 1,
        cursor: pendingFirst.continueCursor,
      }),
  );
  const readPage = await t.run(
    async (ctx) =>
      await paginateNotificationEventsForRecipientByReadStatus(ctx, student, "read", {
        numItems: 10,
        cursor: null,
      }),
  );
  // El índice de pendientes recorre solo las filas sin `readAt`, incluso al
  // paginar: el aviso leído queda fuera de las dos páginas.
  expect(pendingFirst.page.map((event) => event.occurredAt)).toEqual([TI83_MONDAY + 2]);
  expect(pendingFirst.isDone).toBe(false);
  expect(pendingSecond.page.map((event) => event.occurredAt)).toEqual([TI83_MONDAY + 1]);
  expect(pendingSecond.isDone).toBe(true);
  expect(pendingFirst.page[0]).toMatchObject({ readStatus: "pending" });
  expect(readPage.page.map((event) => event.occurredAt)).toEqual([TI83_MONDAY]);
  expect(readPage.page[0]).toMatchObject({
    readStatus: "read",
    readAt: TI83_MONDAY + 10,
  });
});

test("TI2-145: la entrega se registra por canal y los reintentos no duplican el aviso", async () => {
  const t = convexTest(schema, modules);
  const { student, professional, appointmentId } = await seedTi118Appointment(t, "entrega");
  const [event] = notificationEventsForCreation(
    { appointmentId, studentId: student, professionalId: professional },
    TI83_MONDAY,
    student,
  );
  const recorded = await t.run(async (ctx) => await recordNotificationEvent(ctx, event));
  if (recorded.status !== "recorded") throw new Error("El aviso ficticio debe registrarse.");
  const eventId = recorded.eventId;

  const queue = await t.run(async (ctx) => ({
    first: await ensureNotificationDelivery(ctx, eventId, "email"),
    retry: await ensureNotificationDelivery(ctx, eventId, "email"),
  }));
  expect(queue.first).toMatchObject({ status: "queued", attempts: 0 });
  expect(queue.retry).toMatchObject({ status: "exists", attempts: 0, deliveryStatus: "pending" });

  const attempts = await t.run(async (ctx) => ({
    sent: await recordNotificationDeliveryAttempt(ctx, eventId, {
      channel: "email",
      status: "sent",
      attemptedAt: TI83_MONDAY + 10,
    }),
    failed: await recordNotificationDeliveryAttempt(ctx, eventId, {
      channel: "email",
      status: "failed",
      attemptedAt: TI83_MONDAY + 20,
      errorCode: "provider_unavailable",
    }),
    push: await recordNotificationDeliveryAttempt(ctx, eventId, {
      channel: "push",
      status: "sent",
      attemptedAt: TI83_MONDAY + 30,
    }),
  }));
  expect(attempts.sent).toMatchObject({ status: "recorded", attempts: 1 });
  expect(attempts.failed).toMatchObject({ status: "recorded", attempts: 2 });
  expect(attempts.push).toMatchObject({ status: "recorded", attempts: 1 });

  const stored = await t.run(async (ctx) => ({
    email: await findNotificationDelivery(ctx, eventId, "email"),
    push: await findNotificationDelivery(ctx, eventId, "push"),
    deliveries: await ctx.db.query("notificationDeliveries").take(10),
    events: await ctx.db.query("notificationEvents").take(10),
  }));
  expect(stored.deliveries).toHaveLength(2);
  expect(stored.events).toHaveLength(1);
  expect(stored.email).toEqual({
    id: stored.deliveries.find((row) => row.channel === "email")?._id,
    eventId,
    channel: "email",
    status: "failed",
    attempts: 2,
    lastAttemptAt: TI83_MONDAY + 20,
    sentAt: TI83_MONDAY + 10,
    errorCode: "provider_unavailable",
  });
  expect(stored.push).toMatchObject({ status: "sent", attempts: 1, sentAt: TI83_MONDAY + 30 });

  await expect(
    t.run(async (ctx) =>
      recordNotificationDeliveryAttempt(ctx, student as never, {
        channel: "email",
        status: "sent",
        attemptedAt: TI83_MONDAY,
      }),
    ),
  ).resolves.toEqual({ status: "invalid_reference" });
  await expect(
    t.run(async (ctx) =>
      recordNotificationDeliveryAttempt(ctx, eventId, {
        channel: "email",
        status: "sent",
        attemptedAt: TI83_MONDAY,
        errorCode: "provider_unavailable",
      }),
    ),
  ).rejects.toThrow("no lleva código de error");
});

test("TI2-145: la suscripción push es propia y el endpoint no se duplica", async () => {
  const t = convexTest(schema, modules);
  const student = await seedUser(t, {
    subject: "ti145-push-est",
    email: "ti145push@alu.uct.cl",
    role: "student",
  });
  const professional = await seedUser(t, {
    subject: "ti145-push-pro",
    email: "ti145pushpro@uct.cl",
    role: "professional",
  });
  const endpointA = "https://fcm.googleapis.com/fcm/send/subscription-a";
  const endpointB = "https://updates.push.services.mozilla.com/wpush/v2/subscription-b";

  const saved = await t.run(async (ctx) => ({
    first: await savePushSubscription(
      ctx,
      student,
      { endpoint: endpointA, p256dh: "clave-publica-a", auth: "secreto-a" },
      TI83_MONDAY,
    ),
    moved: await savePushSubscription(
      ctx,
      professional,
      {
        endpoint: endpointA,
        p256dh: "clave-publica-b",
        auth: "secreto-b",
        expirationTime: TI83_MONDAY + 1000,
      },
      TI83_MONDAY + 1,
    ),
    second: await savePushSubscription(
      ctx,
      professional,
      { endpoint: endpointB, p256dh: "clave-publica-c", auth: "secreto-c" },
      TI83_MONDAY + 2,
    ),
    invalid: await savePushSubscription(
      ctx,
      student,
      { endpoint: "  ", p256dh: "", auth: "" },
      TI83_MONDAY + 3,
    ),
  }));
  expect(saved.first).toMatchObject({ status: "saved", created: true });
  expect(saved.moved).toMatchObject({ status: "saved", created: false });
  expect(saved.second).toMatchObject({ status: "saved", created: true });
  expect(saved.invalid).toEqual({ status: "invalid_subscription" });

  const beforeDelete = await t.run(async (ctx) => ({
    student: await findPushSubscriptionsForUser(ctx, student),
    professional: await findPushSubscriptionsForUser(ctx, professional),
  }));
  expect(beforeDelete.student).toHaveLength(0);
  expect(beforeDelete.professional).toHaveLength(2);
  expect(beforeDelete.professional.find((row) => row.endpoint === endpointA)).toMatchObject({
    userId: professional,
    p256dh: "clave-publica-b",
    auth: "secreto-b",
    expirationTime: TI83_MONDAY + 1000,
  });

  const deleted = await t.run(async (ctx) => ({
    foreign: await deletePushSubscription(ctx, student, endpointA),
    own: await deletePushSubscription(ctx, professional, endpointA),
  }));
  expect(deleted).toEqual({ foreign: false, own: true });
  const remaining = await t.run(
    async (ctx) => await findPushSubscriptionsForUser(ctx, professional),
  );
  expect(remaining.map((row) => row.endpoint)).toEqual([endpointB]);
});

test("TI2-145: el vínculo de Calendar guarda solo metadatos y no copia credenciales", async () => {
  const t = convexTest(schema, modules);
  const student = await seedUser(t, {
    subject: "ti145-cal-est",
    email: "ti145cal@alu.uct.cl",
    role: "student",
  });
  const other = await seedUser(t, {
    subject: "ti145-cal-otro",
    email: "ti145calotro@alu.uct.cl",
    role: "student",
  });

  const linked = await t.run(async (ctx) => ({
    before: await readCalendarConnectionMetadata(ctx, student),
    first: await connectCalendar(ctx, student, "cuenta-cifrada-a", TI83_MONDAY),
    retry: await connectCalendar(ctx, student, "cuenta-cifrada-a", TI83_MONDAY + 1),
    other: await readCalendarConnectionMetadata(ctx, other),
  }));
  expect(linked.before).toBeNull();
  expect(linked.first.status).toBe("linked");
  expect(linked.retry.status).toBe("already_linked");
  expect(linked.other).toBeNull();

  const visible = await t.run(async (ctx) => await readCalendarConnectionMetadata(ctx, student));
  expect(visible).toEqual({ linkedAt: TI83_MONDAY });
  expect(visible).not.toHaveProperty("accountReference");
  expect(visible).not.toHaveProperty("status");

  const rows = await t.run(async (ctx) => await ctx.db.query("calendarConnections").take(10));
  expect(rows).toHaveLength(1);
  expect(rows[0]).toMatchObject({
    userId: student,
    accountReference: "cuenta-cifrada-a",
    linkedAt: TI83_MONDAY,
    updatedAt: TI83_MONDAY + 1,
  });
  // La fila no declara «conectado»: esa lectura sale solo de Better Auth.
  expect(rows[0]).not.toHaveProperty("status");
  expect(JSON.stringify(rows)).not.toMatch(/token|secret|refresh/i);

  const disconnected = await t.run(async (ctx) => ({
    revoked: await disconnectCalendar(ctx, student, TI83_MONDAY + 10),
    retry: await disconnectCalendar(ctx, student, TI83_MONDAY + 20),
    other: await disconnectCalendar(ctx, other, TI83_MONDAY + 30),
  }));
  expect(disconnected.revoked.status).toBe("unlinked");
  expect(disconnected.retry.status).toBe("already_unlinked");
  expect(disconnected.other.status).toBe("not_found");
  expect(await t.run(async (ctx) => await readCalendarConnectionMetadata(ctx, student))).toEqual({
    linkedAt: TI83_MONDAY,
    revokedAt: TI83_MONDAY + 10,
  });
});

test("TI2-145: la atención guarda pendiente, sincronizado o error con sus intentos", async () => {
  const t = convexTest(schema, modules);
  const { student, appointmentId } = await seedTi118Appointment(t, "sync", "scheduled");

  expect(await t.run(async (ctx) => await readCalendarSyncState(ctx, appointmentId))).toBeNull();

  const pending = await t.run(
    async (ctx) => await markCalendarSyncPending(ctx, appointmentId, TI83_MONDAY),
  );
  expect(pending).toEqual({ status: "recorded", attempts: 0 });
  expect(await t.run(async (ctx) => await readCalendarSyncState(ctx, appointmentId))).toEqual({
    status: "pending",
    attempts: 0,
  });

  const error = await t.run(
    async (ctx) =>
      await recordCalendarSyncAttempt(ctx, appointmentId, {
        status: "error",
        attemptedAt: TI83_MONDAY + 10,
        errorCode: "not_connected",
      }),
  );
  expect(error).toEqual({ status: "recorded", attempts: 1 });
  expect(await t.run(async (ctx) => await readCalendarSyncState(ctx, appointmentId))).toEqual({
    status: "error",
    attempts: 1,
    lastAttemptAt: TI83_MONDAY + 10,
    errorCode: "not_connected",
  });

  // Volver a encolar no cuenta un intento y limpia el error anterior.
  await t.run(async (ctx) => await markCalendarSyncPending(ctx, appointmentId, TI83_MONDAY + 15));
  expect(await t.run(async (ctx) => await readCalendarSyncState(ctx, appointmentId))).toEqual({
    status: "pending",
    attempts: 1,
    lastAttemptAt: TI83_MONDAY + 10,
  });

  const synced = await t.run(
    async (ctx) =>
      await recordCalendarSyncAttempt(ctx, appointmentId, {
        status: "synced",
        attemptedAt: TI83_MONDAY + 20,
      }),
  );
  expect(synced).toEqual({ status: "recorded", attempts: 2 });
  expect(await t.run(async (ctx) => await readCalendarSyncState(ctx, appointmentId))).toEqual({
    status: "synced",
    attempts: 2,
    lastAttemptAt: TI83_MONDAY + 20,
  });

  // La sincronización no cambia el estado de la atención.
  const appointment = await t.run(async (ctx) => await ctx.db.get(appointmentId));
  expect(appointment?.status).toBe("scheduled");
  await expect(
    t.run(async (ctx) =>
      recordCalendarSyncAttempt(ctx, student as never, {
        status: "synced",
        attemptedAt: TI83_MONDAY + 30,
      }),
    ),
  ).resolves.toEqual({ status: "invalid_reference" });
});

/** Registro ficticio válido de TI2-106 para una atención. */
function ti118RecordInput(
  appointmentId: Id<"appointments">,
  accompanimentId: Id<"accompaniments">,
  authorId: Id<"users">,
) {
  return {
    appointmentId,
    accompanimentId,
    authorId,
    agreements: [{ description: "Usar lector de pantalla en la próxima sesión" }],
    tasks: [
      {
        description: "Enviar el material en formato accesible",
        responsible: "professional",
        status: "pending",
      },
      {
        description: "Probar el material antes de la sesión",
        responsible: "student",
        status: "in_progress",
      },
    ],
    nextSteps: "Revisar el avance en la próxima atención",
    suggestedNextAppointmentDate: "2026-10-19",
    internalNote: "Nota interna ficticia del profesional",
  };
}

test("TI2-118: el seguimiento guarda acuerdos y tareas en filas propias y la nota solo en followUpNotes", async () => {
  const t = convexTest(schema, modules);
  const { professional, accompanimentId, appointmentId } = await seedTi118Appointment(t, "f");
  const input = ti118RecordInput(appointmentId, accompanimentId, professional);

  const saved = await t.run(async (ctx) => await saveFollowUpRecord(ctx, input));
  expect(saved).toMatchObject({ status: "saved", created: true });

  const tables = await readTi118FollowUpTables(t);
  expect(tables.records).toHaveLength(1);
  expect(tables.agreements).toHaveLength(1);
  expect(tables.tasks).toHaveLength(2);
  expect(tables.notes).toHaveLength(1);
  expect(tables.notes[0]).toMatchObject({
    accompanimentId,
    authorId: professional,
    body: input.internalNote,
  });
  expect(tables.records[0].internalNoteId).toBe(tables.notes[0]._id);
  // El texto de la nota no se copia al registro ni a sus filas.
  const shared = JSON.stringify([tables.records, tables.agreements, tables.tasks]);
  expect(shared).not.toContain(input.internalNote);

  const stored = await t.run(
    async (ctx) => await findFollowUpRecordByAppointment(ctx, appointmentId),
  );
  if (stored === null) throw new Error("El registro guardado debe leerse.");
  expect(stored.record).not.toHaveProperty("internalNote");
  expect(stored.internalNoteId).toBe(tables.notes[0]._id);
  expect(stored.appointmentStartsAt).toBe(TI83_MONDAY_9H);
  expect(
    toSharedFollowUpProjection(stored.record, {
      status: stored.appointmentStatus,
      startsAt: stored.appointmentStartsAt,
    }),
  ).toEqual({
    appointmentId,
    accompanimentId,
    appointmentStatus: "completed",
    appointmentStartsAt: TI83_MONDAY_9H,
    agreements: input.agreements,
    tasks: input.tasks,
    nextSteps: input.nextSteps,
    suggestedNextAppointmentDate: input.suggestedNextAppointmentDate,
    version: "v1",
  });

  // La nota se sigue leyendo por la vía existente de notas internas.
  const notes = await t.run(
    async (ctx) =>
      await paginateInternalNotes(ctx, accompanimentId, { numItems: 10, cursor: null }),
  );
  expect(notes.page.map((note) => note.body)).toEqual([input.internalNote]);
});

test("TI2-146: el registro confirmado no se reemplaza: el reintento no duplica y otro contenido se rechaza", async () => {
  const t = convexTest(schema, modules);
  const { professional, accompanimentId, appointmentId } = await seedTi118Appointment(t, "g");
  const input = ti118RecordInput(appointmentId, accompanimentId, professional);
  const first = await t.run(async (ctx) => await saveFollowUpRecord(ctx, input));
  const before = await readTi118FollowUpTables(t);

  // Los espacios que el validador recorta no cuentan como cambio.
  const retry = await t.run(
    async (ctx) => await saveFollowUpRecord(ctx, { ...input, nextSteps: ` ${input.nextSteps} ` }),
  );
  expect(retry).toEqual({
    status: "saved",
    recordId: first.status === "saved" ? first.recordId : null,
    created: false,
  });

  const edits = await t.run(async (ctx) => ({
    agreements: await saveFollowUpRecord(ctx, { ...input, agreements: [] }),
    taskStatus: await saveFollowUpRecord(ctx, {
      ...input,
      tasks: [{ ...input.tasks[0], status: "done" }, input.tasks[1]],
    }),
    date: await saveFollowUpRecord(ctx, { ...input, suggestedNextAppointmentDate: undefined }),
    note: await saveFollowUpRecord(ctx, {
      ...input,
      internalNote: "Nota interna ficticia corregida",
    }),
    withoutNote: await saveFollowUpRecord(ctx, { ...input, internalNote: undefined }),
  }));
  expect(Object.values(edits)).toEqual(Array(5).fill({ status: "already_confirmed" }));

  // Ni el reintento ni los intentos de edición escriben filas ni notas.
  expect(await readTi118FollowUpTables(t)).toEqual(before);
});

test("TI2-118: el seguimiento rechaza diagnósticos, atenciones pendientes y referencias inválidas sin escribir", async () => {
  const t = convexTest(schema, modules);
  const { professional, accompanimentId, appointmentId } = await seedTi118Appointment(t, "h");
  const pending = await seedTi118Appointment(t, "i", "scheduled");
  const input = ti118RecordInput(appointmentId, accompanimentId, professional);
  const gone = await seedTi118Appointment(t, "j");
  await t.run(async (ctx) => {
    await ctx.db.delete(gone.professional);
  });

  const results = await t.run(async (ctx) => ({
    clinical: await saveFollowUpRecord(ctx, { ...input, nextSteps: "Diagnóstico: ficticio" }),
    pending: await saveFollowUpRecord(
      ctx,
      ti118RecordInput(pending.appointmentId, pending.accompanimentId, pending.professional),
    ),
    foreignAccompaniment: await saveFollowUpRecord(ctx, {
      ...input,
      accompanimentId: pending.accompanimentId,
    }),
    missingAppointment: await saveFollowUpRecord(ctx, { ...input, appointmentId: professional }),
    missingAuthor: await saveFollowUpRecord(
      ctx,
      ti118RecordInput(gone.appointmentId, gone.accompanimentId, gone.professional),
    ),
  }));
  expect(results).toEqual({
    clinical: { status: "invalid", causes: ["clinical_content_not_allowed"] },
    pending: { status: "invalid", causes: ["follow_up_not_admissible"] },
    foreignAccompaniment: { status: "invalid_reference" },
    missingAppointment: { status: "invalid_reference" },
    missingAuthor: { status: "invalid_reference" },
  });

  expect(await readTi118FollowUpTables(t)).toEqual({
    records: [],
    agreements: [],
    tasks: [],
    notes: [],
  });
  expect(
    await t.run(async (ctx) => await findFollowUpRecordByAppointment(ctx, appointmentId)),
  ).toBeNull();
});

// ── Auditoría de agenda (TI2-128) ───────────────────────────────────────────

test("TI2-128: la bitácora guarda cinco campos y sus índices responden en orden", async () => {
  const t = convexTest(schema, modules);
  const { student, professional, appointmentId } = await seedTi118Appointment(t, "audit-a");
  const other = await seedTi118Appointment(t, "audit-b");

  await t.run(async (ctx) => {
    await recordAppointmentAuditEvent(ctx, {
      action: "booked",
      actorId: student,
      appointmentId,
      result: "scheduled",
      occurredAt: TI83_MONDAY,
    });
    await recordAppointmentAuditEvent(ctx, {
      action: "attendance_recorded",
      actorId: professional,
      appointmentId,
      result: "completed",
      occurredAt: TI83_MONDAY_10H,
    });
    await recordAppointmentAuditEvent(ctx, {
      action: "booked",
      actorId: other.student,
      appointmentId: other.appointmentId,
      result: "scheduled",
      occurredAt: TI83_MONDAY_9H,
    });
  });

  const rows = await t.run(async (ctx) => await ctx.db.query("appointmentAuditEvents").take(10));
  expect(rows).toHaveLength(3);
  for (const row of rows) {
    expect(Object.keys(row).sort()).toEqual(
      ["_creationTime", "_id", "action", "actorId", "appointmentId", "occurredAt", "result"].sort(),
    );
  }

  const history = await t.run(
    async (ctx) =>
      await paginateAppointmentAuditEvents(ctx, appointmentId, { numItems: 10, cursor: null }),
  );
  expect(history.page.map(({ action, actorId }) => ({ action, actorId }))).toEqual([
    { action: "booked", actorId: student },
    { action: "attendance_recorded", actorId: professional },
  ]);

  const byActor = await t.run(
    async (ctx) =>
      await paginateAppointmentAuditEventsByActor(ctx, other.student, {
        numItems: 10,
        cursor: null,
      }),
  );
  expect(byActor.page).toHaveLength(1);
  expect(byActor.page[0]).toMatchObject({
    appointmentId: other.appointmentId,
    result: "scheduled",
    occurredAt: TI83_MONDAY_9H,
  });
});

test("TI2-128: texto extra, literales desconocidos y referencias inválidas no se escriben", async () => {
  const t = convexTest(schema, modules);
  const { student, appointmentId } = await seedTi118Appointment(t, "audit-c");

  const smuggled = {
    action: "cancelled",
    actorId: student,
    appointmentId,
    result: "cancelled_by_student",
    occurredAt: TI83_MONDAY,
    reason: "Motivo libre ficticio",
  } as AppointmentAuditEvent;
  await t.run(async (ctx) => await recordAppointmentAuditEvent(ctx, smuggled));
  const rows = await t.run(async (ctx) => await ctx.db.query("appointmentAuditEvents").take(10));
  expect(rows).toHaveLength(1);
  expect(JSON.stringify(rows[0])).not.toContain("Motivo libre");

  const { _id, _creationTime, ...fields } = rows[0];
  await expect(
    t.run(async (ctx) => {
      await ctx.db.insert("appointmentAuditEvents", {
        ...fields,
        reason: "Motivo libre ficticio",
      } as never);
    }),
  ).rejects.toThrow(/reason/);
  await expect(
    t.run(async (ctx) => {
      await ctx.db.insert("appointmentAuditEvents", { ...fields, action: "deleted" } as never);
    }),
  ).rejects.toThrow("Validator error");

  const missing = await t.run(async (ctx) => {
    const id = await ctx.db.insert("users", {
      email: "ti128-borrado@uct.cl",
      fullName: "Ficticio",
      role: "professional",
      institutionalStatus: "enabled",
      accountStatus: "active",
      tokenIdentifier: `${ISSUER}|ti128-borrado`,
    });
    await ctx.db.delete(id);
    return id;
  });
  for (const invalid of [
    { actorId: missing },
    { actorId: appointmentId as unknown as string },
    { appointmentId: student as unknown as string },
  ]) {
    await expect(
      t.run(async (ctx) => await recordAppointmentAuditEvent(ctx, { ...smuggled, ...invalid })),
    ).rejects.toThrow("El evento de auditoría tiene una referencia inválida.");
  }
  expect(
    await t.run(async (ctx) => await ctx.db.query("appointmentAuditEvents").take(10)),
  ).toHaveLength(1);
});

/**
 * Esquema de solicitudes (TI2-135): necesidades, preferencias, procedencia y
 * derivación.
 *
 * Cada prueba parte de una base vacía y usa solo datos ficticios. Demuestran
 * que las filas anteriores se leen igual, que la solicitud completa conserva
 * todos sus campos sin cambiar lo que entrega la API vigente, que el esquema
 * rechaza RUT, diagnóstico, certificados y área interna y que la migración
 * solo escribe lo que la fila ya sabe. Casos de uso, API y pantallas no se tocan.
 */

/** Texto unido de las necesidades, tal como lo entrega la API vigente. */
const TI135_ACCESS_NEEDS_TEXT =
  "Comunicación escrita\nMás tiempo para comunicarme\nMaterial enviado con anticipación";

/** Contenido completo ficticio de una solicitud, sin datos clínicos. */
const TI135_CONTENT = {
  needSummary: "Necesito apoyo para seguir las clases en línea",
  expectedOutcome: "Acordar ajustes de comunicación con mis docentes",
  accessNeedSelections: [
    { id: "written-communication", label: "Comunicación escrita" },
    { id: "extended-communication-time", label: "Más tiempo para comunicarme" },
  ],
  otherAccessNeed: "Material enviado con anticipación",
  modalityPreference: "online",
  generalAvailability: {
    preferredWeekdays: [1, 3],
    preferredTimeRange: { from: "09:00", to: "12:00" },
  },
  preferredAccessibleInformationChannel: "Correo con letra grande",
} satisfies ReceivedRequestExtras;

/** Fila de `requests` por id; falla si no existe. */
async function ti135Row(t: ReturnType<typeof convexTest>, requestId: Id<"requests">) {
  const row = await t.run(async (ctx) => await getRequestById(ctx, requestId));
  if (row === null) throw new Error("La solicitud ficticia debería existir");
  return row;
}

test("TI2-135: una solicitud anterior sin campos nuevos se lee sin error", async () => {
  const t = convexTest(schema, modules);
  const student = await seedUser(t, {
    subject: "ti135-legacy-est",
    email: "ti135legacy@alu.uct.cl",
    role: "student",
  });
  const legacyId = await seedRequest(t, student, "received");

  // La fila anterior conserva exactamente los campos de siempre.
  const row = await ti135Row(t, legacyId);
  expect(Object.keys(row).sort()).toEqual([
    "_creationTime",
    "_id",
    "accessNeeds",
    "createdAt",
    "status",
    "studentId",
  ]);
  expect(toAccompanimentRequest(row)).toMatchObject({ _id: legacyId, status: "received" });
  // Sin procedencia declarada se lee como la del Estudiante.
  expect(requestProvenanceChannelOf(row)).toBe(LEGACY_REQUEST_PROVENANCE_CHANNEL);

  // La API vigente la entrega igual que antes, en el detalle y en el listado propio.
  const asStudent = t.withIdentity(identityFor("ti135-legacy-est", "ti135legacy@alu.uct.cl"));
  const detail = await asStudent.query(api.presentation.requests.getRequest, {
    requestId: legacyId,
  });
  const legacyEntity = {
    _id: legacyId,
    studentId: student,
    status: "received",
    accessNeeds: "Necesidad de acceso ficticia",
    createdAt: 1,
  };
  // Desde TI2-143 el detalle suma el canal: una fila anterior es del Estudiante.
  expect(detail).toEqual({ ...legacyEntity, provenanceChannel: "student" });
  const listed = await asStudent.query(api.presentation.requests.listOwnRequests, {
    paginationOpts: { numItems: 10, cursor: null },
  });
  expect(listed.page).toEqual([legacyEntity]);

  // El índice de solicitudes propias la sigue encontrando.
  const own = await t.run(async (ctx) => {
    return await ctx.db
      .query("requests")
      .withIndex("by_student", (q) => q.eq("studentId", student))
      .take(10);
  });
  expect(own.map((request) => request._id)).toEqual([legacyId]);
});

test("TI2-135: una solicitud completa conserva sus campos, el detalle entrega el formulario y la bandeja solo la logística", async () => {
  const t = convexTest(schema, modules);
  const student = await seedUser(t, {
    subject: "ti135-full-est",
    email: "ti135full@alu.uct.cl",
    role: "student",
  });
  const staff = await seedUser(t, {
    subject: "ti135-full-pro",
    email: "ti135fullpro@uct.cl",
    role: "professional",
  });
  // Sin truncar: 2000 caracteres, el tope del texto de necesidades de acceso.
  const content = {
    ...TI135_CONTENT,
    expectedOutcome: "Resultado ficticio. ".repeat(100),
  } satisfies ReceivedRequestExtras;
  const provenance: NonNullable<Doc<"requests">["provenance"]> = {
    channel: "official_channel",
    registeredBy: staff,
    receivedAt: 1000,
  };
  const incomingReferral: NonNullable<Doc<"requests">["incomingReferral"]> = {
    originUnit: "Unidad ficticia de la Universidad",
    referredAt: 500,
    contactedAt: 1500,
    contactedBy: staff,
    acceptedAt: 2000,
  };
  const outgoingReferral: NonNullable<Doc<"requests">["outgoingReferral"]> = {
    destinationUnit: "Otra unidad ficticia",
    referredAt: 3000,
    referredBy: staff,
    reason: "Tu necesidad corresponde a otra unidad",
  };
  const requestId = await t.run(async (ctx) => {
    return await insertReceivedRequest(ctx, {
      ...content,
      studentId: student,
      provenance,
      incomingReferral,
    });
  });
  // La derivación de salida se escribe al derivar. La razón de cierre queda
  // solo en `requestTransitions`, como en el MER (TI2-165).
  await t.run(async (ctx) => {
    await ctx.db.patch(requestId, { outgoingReferral });
  });

  const row = await ti135Row(t, requestId);
  expect(row).toMatchObject({
    ...content,
    studentId: student,
    status: "received",
    accessNeeds: TI135_ACCESS_NEEDS_TEXT,
    provenance,
    incomingReferral,
    outgoingReferral,
  });
  expect(row).not.toHaveProperty("closureReason");
  expect(row.expectedOutcome).toHaveLength(2000);
  expect(requestProvenanceChannelOf(row)).toBe("official_channel");

  // El detalle suma, desde TI2-143, el canal y las derivaciones sin
  // identificadores de personal; la razón de cierre solo aparece en una
  // solicitud cerrada (TI2-141, TI2-165). Del contenido viaja lo que el
  // Profesional lee para decidir: la descripción de la necesidad, el
  // resultado esperado, la modalidad, la disponibilidad y el medio accesible.
  // Las condiciones elegidas viajan unidas en `accessNeeds`.
  const asStudent = t.withIdentity(identityFor("ti135-full-est", "ti135full@alu.uct.cl"));
  const detail = await asStudent.query(api.presentation.requests.getRequest, { requestId });
  expect(Object.keys(detail).sort()).toEqual([
    "_id",
    "accessNeeds",
    "createdAt",
    "expectedOutcome",
    "generalAvailability",
    "incomingReferral",
    "modalityPreference",
    "needSummary",
    "outgoingReferral",
    "preferredAccessibleInformationChannel",
    "provenanceChannel",
    "status",
    "studentId",
  ]);
  expect(detail.needSummary).toBe(content.needSummary);
  expect(detail.expectedOutcome).toBe(content.expectedOutcome);
  expect(detail.modalityPreference).toBe("online");
  expect(detail.generalAvailability).toEqual(content.generalAvailability);
  expect(detail.preferredAccessibleInformationChannel).toBe(
    content.preferredAccessibleInformationChannel,
  );
  expect(detail.provenanceChannel).toBe("official_channel");
  expect(detail.incomingReferral).toEqual({
    originUnit: incomingReferral.originUnit,
    referredAt: incomingReferral.referredAt,
    contactedAt: incomingReferral.contactedAt,
    acceptedAt: incomingReferral.acceptedAt,
  });
  expect(detail.outgoingReferral).toEqual({
    destinationUnit: outgoingReferral.destinationUnit,
    referredAt: outgoingReferral.referredAt,
    reason: outgoingReferral.reason,
  });
  expect(detail.accessNeeds).toBe(TI135_ACCESS_NEEDS_TEXT);

  // La bandeja, que ven todos los Profesionales antes de tomarla, trae solo la
  // logística y la procedencia: ni textos libres ni necesidades de acceso.
  const queue = await t
    .withIdentity(identityFor("ti135-full-pro", "ti135fullpro@uct.cl"))
    .query(api.presentation.requests.listOpenRequests, {
      paginationOpts: { numItems: 10, cursor: null },
    });
  expect(queue.page).toHaveLength(1);
  expect(Object.keys(queue.page[0] ?? {}).sort()).toEqual([
    "_id",
    "createdAt",
    "generalAvailability",
    "modalityPreference",
    "provenanceChannel",
    "status",
    "studentId",
  ]);
  expect(queue.page[0]).toMatchObject({
    modalityPreference: "online",
    generalAvailability: content.generalAvailability,
    provenanceChannel: "official_channel",
  });
});

test("TI2-135: el esquema rechaza RUT, diagnóstico, certificados y área interna", async () => {
  const t = convexTest(schema, modules);
  const student = await seedUser(t, {
    subject: "ti135-schema-est",
    email: "ti135schema@alu.uct.cl",
    role: "student",
  });
  const base = {
    studentId: student,
    status: "received",
    accessNeeds: "Necesidad ficticia",
    createdAt: 1,
  };

  for (const field of ["rut", "diagnosis", "certificate", "internalArea"]) {
    await expect(
      t.run(async (ctx) => {
        await ctx.db.insert("requests", { ...base, [field]: "dato ficticio" } as never);
      }),
    ).rejects.toThrow(new RegExp(field));
  }

  // Valores fuera del contrato y formas incompletas tampoco se persisten.
  const invalid = [
    { modalityPreference: "hybrid" },
    { provenance: { channel: "email" } },
    // El canal oficial exige autor y fecha de recepción.
    { provenance: { channel: "official_channel" } },
    { provenance: { channel: "official_channel", registeredBy: student } },
    { incomingReferral: { referredAt: 1 } },
    { outgoingReferral: { destinationUnit: "Unidad ficticia", referredAt: 1, reason: "Motivo" } },
    { generalAvailability: { preferredWeekdays: ["lunes"] } },
  ];
  for (const fields of invalid) {
    await expect(
      t.run(async (ctx) => {
        await ctx.db.insert("requests", { ...base, ...fields } as never);
      }),
    ).rejects.toThrow("Validator error");
  }
  expect(await t.run(async (ctx) => await ctx.db.query("requests").take(10))).toHaveLength(0);
});

test("TI2-165: sin clave de idempotencia, repetir el envío crea otra solicitud y la clave no se guarda", async () => {
  const t = convexTest(schema, modules);
  const student = await seedUser(t, {
    subject: "ti135-spread-est",
    email: "ti135spread@alu.uct.cl",
    role: "student",
  });
  // `args` llega como el payload de un cliente anterior: el spread evita la
  // revisión de propiedades extra de TypeScript y la fila no debe guardar la
  // clave, que SOLICITUDES del MER no tiene.
  const args = { accessNeeds: "Necesidad ficticia", idempotencyKey: "ti135-clave-spread" };
  for (let attempt = 0; attempt < 2; attempt++) {
    await t.run(async (ctx) => await insertReceivedRequest(ctx, { ...args, studentId: student }));
  }

  const rows = await t.run(async (ctx) => await ctx.db.query("requests").take(10));
  expect(rows).toHaveLength(2);
  for (const row of rows) {
    expect(row).not.toHaveProperty("idempotencyKey");
  }
});

test("TI2-135: la auditoría y la migración escriben la procedencia sin inventar contenido", async () => {
  const t = convexTest(schema, modules);
  await t.mutation(internal.operations.accounts.ensureBootstrapAdmin, {
    email: "ti135admin@uct.cl",
    fullName: "Administrador Ficticio",
    tokenIdentifier: `${ISSUER}|ti135-mig-adm`,
  });
  const student = await seedUser(t, {
    subject: "ti135-mig-est",
    email: "ti135mig@alu.uct.cl",
    role: "student",
  });
  const staff = await seedUser(t, {
    subject: "ti135-mig-pro",
    email: "ti135migpro@uct.cl",
    role: "professional",
  });
  const legacy = await t.run(async (ctx) => {
    const first = await ctx.db.insert("requests", {
      studentId: student,
      status: "received",
      accessNeeds: "Necesidad ficticia A",
      createdAt: 11,
    });
    const second = await ctx.db.insert("requests", {
      studentId: student,
      status: "under_review",
      accessNeeds: "Necesidad ficticia B",
      createdAt: 22,
    });
    return { first, second };
  });
  const completeId = await t.run(async (ctx) => {
    return await insertReceivedRequest(ctx, {
      ...TI135_CONTENT,
      studentId: student,
      provenance: { channel: "official_channel", registeredBy: staff, receivedAt: 33 },
    });
  });

  // La auditoría solo lee: cuenta las filas sin procedencia y las sin contenido ampliado.
  const audit = await t.query(internal.operations.migrations.auditRequestProvenance, {
    paginationOpts: { numItems: 10, cursor: null },
  });
  expect(audit).toMatchObject({
    scanned: 3,
    missingProvenance: 2,
    withoutExtendedContent: 2,
    isDone: true,
  });
  expect([...audit.sampleLegacyIds].sort()).toEqual([legacy.first, legacy.second].sort());

  // Solo un Administrador vigente migra, y un intento rechazado no escribe.
  const input = { paginationOpts: { numItems: 10, cursor: null } };
  await expect(
    t.mutation(internal.operations.migrations.migrateLegacyRequests, {
      operatorId: await operatorIdOf(t, "ti135-mig-est"),
      ...input,
    }),
  ).rejects.toThrow("No autorizado");
  expect((await ti135Row(t, legacy.first)).provenance).toBeUndefined();

  const before = {
    first: await ti135Row(t, legacy.first),
    second: await ti135Row(t, legacy.second),
    complete: await ti135Row(t, completeId),
  };
  const migrated = await t.mutation(internal.operations.migrations.migrateLegacyRequests, {
    operatorId: await operatorIdOf(t, "ti135-mig-adm"),
    ...input,
  });
  expect(migrated).toMatchObject({ scanned: 3, migrated: 2, isDone: true });

  // Solo escribe lo que la fila ya sabe: el canal del Estudiante y su fecha de creación.
  expect(await ti135Row(t, legacy.first)).toEqual({
    ...before.first,
    provenance: { channel: LEGACY_REQUEST_PROVENANCE_CHANNEL, receivedAt: 11 },
  });
  expect(await ti135Row(t, legacy.second)).toEqual({
    ...before.second,
    provenance: { channel: LEGACY_REQUEST_PROVENANCE_CHANNEL, receivedAt: 22 },
  });
  // La que ya tenía procedencia no se toca.
  expect(await ti135Row(t, completeId)).toEqual(before.complete);

  // Repetirla no cambia nada y la auditoría queda en cero.
  const repeated = await t.mutation(internal.operations.migrations.migrateLegacyRequests, {
    operatorId: await operatorIdOf(t, "ti135-mig-adm"),
    ...input,
  });
  expect(repeated).toMatchObject({ scanned: 3, migrated: 0, isDone: true });
  const clean = await t.query(internal.operations.migrations.auditRequestProvenance, {
    paginationOpts: { numItems: 10, cursor: null },
  });
  expect(clean.missingProvenance).toBe(0);
  expect(requestProvenanceChannelOf(await ti135Row(t, legacy.first))).toBe("student");
});

test("TI2-135: la migración de solicitudes avanza por páginas hasta agotar las filas", async () => {
  const t = convexTest(schema, modules);
  await t.mutation(internal.operations.accounts.ensureBootstrapAdmin, {
    email: "ti135pag@uct.cl",
    fullName: "Administrador Ficticio",
    tokenIdentifier: `${ISSUER}|ti135-mig-pag`,
  });
  const student = await seedUser(t, {
    subject: "ti135-pag-est",
    email: "ti135pagest@alu.uct.cl",
    role: "student",
  });
  for (let round = 0; round < 3; round++) {
    await seedRequest(t, student, "received");
  }

  const first = await t.mutation(internal.operations.migrations.migrateLegacyRequests, {
    operatorId: await operatorIdOf(t, "ti135-mig-pag"),
    paginationOpts: { numItems: 2, cursor: null },
  });
  expect(first.migrated).toBe(2);
  expect(first.isDone).toBe(false);

  const second = await t.mutation(internal.operations.migrations.migrateLegacyRequests, {
    operatorId: await operatorIdOf(t, "ti135-mig-pag"),
    paginationOpts: { numItems: 2, cursor: first.continueCursor },
  });
  expect(second.migrated).toBe(1);
  expect(second.isDone).toBe(true);
});

/**
 * Ciclo completo de la atención (TI2-138): participantes, referencia privada y
 * migración de las filas anteriores.
 *
 * Cada prueba parte de una base vacía y usa solo datos ficticios. Demuestran
 * que reservar registra a los participantes sin copiar las necesidades (el MER
 * las versiona en NECESIDADES_ACCESO, TI2-165), que mover la atención con otro
 * responsable reemplaza al anterior entre los participantes y que la
 * migración completa las filas anteriores sin inventar la referencia privada.
 */

const TI138_NEEDS = ["Necesidad ficticia A", "Necesidad ficticia B"] as const;

test("TI2-138: reservar registra a los participantes y no copia las necesidades", async () => {
  const t = convexTest(schema, modules);
  const student = await seedUser(t, {
    subject: "ti138-book-est",
    email: "ti138book@alu.uct.cl",
    role: "student",
  });
  const professional = await seedUser(t, {
    subject: "ti138-book-pro",
    email: "ti138bookpro@uct.cl",
    role: "professional",
  });
  const accompaniment = await t.run(async (ctx) => {
    return await ctx.db.insert("accompaniments", {
      studentId: student,
      status: "active",
      objective: "Objetivo ficticio",
      accessNeeds: TI138_NEEDS.join("\n"),
    });
  });

  const occupied = await t.run(async (ctx) => {
    return await occupySlotAtomically(ctx, {
      accompanimentId: accompaniment,
      studentId: student,
      professionalId: professional,
      modality: "online",
      startsAt: TI83_MONDAY_9H,
      endsAt: TI83_MONDAY_10H,
      privateAccessReference: "https://acceso.example/ficticio",
    });
  });
  expect(occupied.status).toBe("ok");
  if (occupied.status !== "ok") return;
  const appointmentId = occupied.data.appointmentId;

  const row = await t.run(async (ctx) => await ctx.db.get(appointmentId));
  expect(row).toMatchObject({ privateAccessReference: "https://acceso.example/ficticio" });
  expect(row).not.toHaveProperty("appliedAccessNeeds");
  expect(row).not.toHaveProperty("onlineSupports");

  // La fila del profesional no copia el horario: ATENCION_PROFESIONALES del
  // MER no lo tiene y los cruces se leen de la atención (TI2-165).
  const participants = await t.run(async (ctx) => {
    return await ctx.db
      .query("appointmentProfessionals")
      .withIndex("by_appointmentId_and_professionalId", (q) => q.eq("appointmentId", appointmentId))
      .take(10);
  });
  expect(participants).toHaveLength(1);
  expect(participants[0]).toMatchObject({ appointmentId, professionalId: professional });
  expect(participants[0]).not.toHaveProperty("startsAt");
  expect(participants[0]).not.toHaveProperty("endsAt");
});

test("TI2-138: mover la atención cambia al responsable entre los participantes", async () => {
  const t = convexTest(schema, modules);
  const student = await seedUser(t, {
    subject: "ti138-move-est",
    email: "ti138move@alu.uct.cl",
    role: "student",
  });
  const otherStudent = await seedUser(t, {
    subject: "ti138-move-otro-est",
    email: "ti138moveotro@alu.uct.cl",
    role: "student",
  });
  const firstProfessional = await seedUser(t, {
    subject: "ti138-move-pro-1",
    email: "ti138movepro1@uct.cl",
    role: "professional",
  });
  const secondProfessional = await seedUser(t, {
    subject: "ti138-move-pro-2",
    email: "ti138movepro2@uct.cl",
    role: "professional",
  });
  const accompaniment = await t.run(async (ctx) => {
    return await ctx.db.insert("accompaniments", {
      studentId: student,
      status: "active",
      objective: "Objetivo ficticio",
      accessNeeds: TI138_NEEDS.join("\n"),
    });
  });
  const otherAccompaniment = await t.run(async (ctx) => {
    return await ctx.db.insert("accompaniments", {
      studentId: otherStudent,
      status: "active",
      objective: "Otro objetivo ficticio",
      accessNeeds: TI138_NEEDS.join("\n"),
    });
  });

  const created = await t.run(async (ctx) => {
    return await occupySlotAtomically(ctx, {
      accompanimentId: accompaniment,
      studentId: student,
      professionalId: firstProfessional,
      modality: "inPerson",
      startsAt: TI83_MONDAY_9H,
      endsAt: TI83_MONDAY_10H,
    });
  });
  expect(created.status).toBe("ok");
  if (created.status !== "ok") return;

  // Otra atención del responsable anterior a la hora del destino: si su fila
  // se conservara con el horario nuevo, aparecería ocupado dos veces.
  const otherAttention = await t.run(async (ctx) => {
    return await occupySlotAtomically(ctx, {
      accompanimentId: otherAccompaniment,
      studentId: otherStudent,
      professionalId: firstProfessional,
      modality: "inPerson",
      startsAt: TI83_MONDAY_10H,
      endsAt: TI83_MONDAY_10H + 3_600_000,
    });
  });
  expect(otherAttention.status).toBe("ok");
  if (otherAttention.status !== "ok") return;

  const moved = await t.run(async (ctx) => {
    return await occupySlotAtomically(ctx, {
      accompanimentId: accompaniment,
      studentId: student,
      professionalId: secondProfessional,
      modality: "inPerson",
      startsAt: TI83_MONDAY_10H,
      endsAt: TI83_MONDAY_10H + 3_600_000,
      movedAppointmentId: created.data.appointmentId,
    });
  });
  expect(moved).toEqual({ status: "ok", data: { appointmentId: created.data.appointmentId } });

  const participants = await t.run(async (ctx) => {
    return await ctx.db
      .query("appointmentProfessionals")
      .withIndex("by_appointmentId_and_professionalId", (q) =>
        q.eq("appointmentId", created.data.appointmentId),
      )
      .take(10);
  });
  // El responsable anterior deja de participar: la fila pasa a ser la del
  // nuevo y la atención sigue teniendo una sola fila por responsable.
  expect(participants.map((row) => row.professionalId)).toEqual([secondProfessional]);

  // El anterior solo participa en su otra atención de las 10:00, no en la que
  // ya no le pertenece.
  const previousRows = await t.run(async (ctx) => {
    return (await ctx.db.query("appointmentProfessionals").take(10)).filter(
      (row) => row.professionalId === firstProfessional,
    );
  });
  expect(previousRows.map((row) => row.appointmentId)).toEqual([otherAttention.data.appointmentId]);
});

test("TI2-138: la migración completa las atenciones anteriores sin inventar contenido", async () => {
  const t = convexTest(schema, modules);
  await t.mutation(internal.operations.accounts.ensureBootstrapAdmin, {
    email: "ti138admin@uct.cl",
    fullName: "Administrador Ficticio",
    tokenIdentifier: `${ISSUER}|ti138-mig-adm`,
  });
  const student = await seedUser(t, {
    subject: "ti138-mig-est",
    email: "ti138mig@alu.uct.cl",
    role: "student",
  });
  const professional = await seedUser(t, {
    subject: "ti138-mig-pro",
    email: "ti138migpro@uct.cl",
    role: "professional",
  });
  const accompaniment = await t.run(async (ctx) => {
    return await ctx.db.insert("accompaniments", {
      studentId: student,
      status: "active",
      objective: "Objetivo ficticio",
      accessNeeds: TI138_NEEDS.join("\n"),
    });
  });
  const first = await seedTi83Appointment(t, {
    accompanimentId: accompaniment,
    studentId: student,
    professionalId: professional,
    startsAt: TI83_MONDAY_9H,
    endsAt: TI83_MONDAY_10H,
  });
  const second = await seedTi83Appointment(t, {
    accompanimentId: accompaniment,
    studentId: student,
    professionalId: professional,
    startsAt: TI83_MONDAY_10H,
    endsAt: TI83_MONDAY_10H + 3_600_000,
    modality: "online",
  });

  // Las filas anteriores se leen sin error por la agenda vigente.
  const legacyRead = await t.run(async (ctx) => {
    return await appointmentAgendaReader(ctx).listByAccompaniment(accompaniment, {
      startAt: TI83_MONDAY_9H,
      endAt: TI83_TUESDAY,
    });
  });
  expect(legacyRead.status).toBe("ok");
  if (legacyRead.status !== "ok") return;
  expect(legacyRead.data).toHaveLength(2);

  const audit = await t.query(internal.operations.migrations.auditAppointmentParticipants, {
    paginationOpts: { numItems: 10, cursor: null },
  });
  expect(audit).toMatchObject({
    scanned: 2,
    missingParticipants: 2,
    isDone: true,
  });
  expect([...audit.sampleLegacyIds].sort()).toEqual([first, second].sort());

  // Solo un Administrador vigente migra, y un intento rechazado no escribe.
  await expect(
    t.mutation(internal.operations.migrations.migrateLegacyAppointments, {
      operatorId: await operatorIdOf(t, "ti138-mig-est"),
      paginationOpts: { numItems: 10, cursor: null },
    }),
  ).rejects.toThrow("No autorizado");
  expect(
    await t.run(async (ctx) => await ctx.db.query("appointmentProfessionals").take(10)),
  ).toHaveLength(0);

  const firstPage = await t.mutation(internal.operations.migrations.migrateLegacyAppointments, {
    operatorId: await operatorIdOf(t, "ti138-mig-adm"),
    paginationOpts: { numItems: 1, cursor: null },
  });
  expect(firstPage).toMatchObject({
    scanned: 1,
    createdParticipants: 1,
    isDone: false,
  });
  const secondPage = await t.mutation(internal.operations.migrations.migrateLegacyAppointments, {
    operatorId: await operatorIdOf(t, "ti138-mig-adm"),
    paginationOpts: { numItems: 1, cursor: firstPage.continueCursor },
  });
  expect(secondPage).toMatchObject({
    scanned: 1,
    createdParticipants: 1,
    isDone: true,
  });

  // No copia necesidades, no guarda apoyos y no inventa la referencia privada.
  for (const appointmentId of [first, second]) {
    const row = await t.run(async (ctx) => await ctx.db.get(appointmentId));
    expect(row).not.toHaveProperty("appliedAccessNeeds");
    expect(row).not.toHaveProperty("onlineSupports");
    expect(row?.privateAccessReference).toBeUndefined();
  }
  const participantRows = await t.run(async (ctx) => {
    return await ctx.db.query("appointmentProfessionals").take(10);
  });
  expect(participantRows).toHaveLength(2);
  expect(participantRows.map((row) => row.appointmentId).sort()).toEqual([first, second].sort());

  // Repetirla no escribe de nuevo.
  const repeated = await t.mutation(internal.operations.migrations.migrateLegacyAppointments, {
    operatorId: await operatorIdOf(t, "ti138-mig-adm"),
    paginationOpts: { numItems: 10, cursor: null },
  });
  expect(repeated).toMatchObject({
    scanned: 2,
    createdParticipants: 0,
    isDone: true,
  });
  const clean = await t.query(internal.operations.migrations.auditAppointmentParticipants, {
    paginationOpts: { numItems: 10, cursor: null },
  });
  expect(clean).toMatchObject({ missingParticipants: 0 });
});

test("TI2-165: la migración vacía los campos retirados sin perder el cierre ni su motivo", async () => {
  const t = convexTest(schema, modules);
  await t.mutation(internal.operations.accounts.ensureBootstrapAdmin, {
    email: "ti165admin@uct.cl",
    fullName: "Administrador Ficticio",
    tokenIdentifier: `${ISSUER}|ti165-mig-adm`,
  });
  const student = await seedUser(t, {
    subject: "ti165-mig-est",
    email: "ti165mig@alu.uct.cl",
    role: "student",
  });
  const professional = await seedUser(t, {
    subject: "ti165-mig-pro",
    email: "ti165migpro@uct.cl",
    role: "professional",
  });
  const need = { id: "written", label: "Comunicación escrita" };

  // Filas como las dejaron las versiones anteriores a TI2-165, con datos ficticios.
  const seeded = await t.run(async (ctx) => {
    const closed = await ctx.db.insert("accompaniments", {
      studentId: student,
      status: "closed",
      objective: "Objetivo ficticio cerrado",
      accessNeeds: "Necesidad ficticia",
    });
    const open = await ctx.db.insert("accompaniments", {
      studentId: student,
      status: "active",
      objective: "Objetivo ficticio abierto",
      accessNeeds: "Necesidad ficticia",
    });
    await ctx.db.insert("accompanimentTransitions", {
      accompanimentId: closed,
      from: "active",
      to: "paused",
      actorId: professional,
      occurredAt: TI83_MONDAY,
    });
    await ctx.db.insert("accompanimentTransitions", {
      accompanimentId: closed,
      from: "paused",
      to: "closed",
      actorId: professional,
      reason: "Motivo ficticio del cierre",
      occurredAt: TI83_MONDAY + 1,
    });
    await ctx.db.insert("accompanimentTransitions", {
      accompanimentId: open,
      from: "active",
      to: "paused",
      actorId: professional,
      occurredAt: TI83_MONDAY,
    });
    const closedRequest = await ctx.db.insert("requests", {
      studentId: student,
      status: "closed_without_accompaniment",
      accessNeeds: "Necesidad ficticia",
      createdAt: TI83_MONDAY,
      closureReason: "Motivo ficticio de la solicitud",
      idempotencyKey: "clave-ficticia-1",
    });
    const closingTransition = await ctx.db.insert("requestTransitions", {
      requestId: closedRequest,
      from: "under_review",
      to: "closed_without_accompaniment",
      actorId: professional,
      occurredAt: TI83_MONDAY + 1,
    });
    const orphanRequest = await ctx.db.insert("requests", {
      studentId: student,
      status: "closed_without_accompaniment",
      accessNeeds: "Necesidad ficticia",
      createdAt: TI83_MONDAY,
      closureReason: "Motivo ficticio sin transición",
    });
    const sentRequest = await ctx.db.insert("requests", {
      studentId: student,
      status: "received",
      accessNeeds: "Necesidad ficticia",
      createdAt: TI83_MONDAY,
      idempotencyKey: "clave-ficticia-2",
    });
    const exception = await ctx.db.insert("availabilityExceptions", {
      professionalId: professional,
      date: TI83_MONDAY,
      kind: "cancelled",
      reason: "Motivo ficticio de la excepción",
    });
    return {
      closed,
      open,
      closedRequest,
      closingTransition,
      orphanRequest,
      sentRequest,
      exception,
    };
  });
  const appointmentId = await seedTi83Appointment(t, {
    accompanimentId: seeded.open,
    studentId: student,
    professionalId: professional,
    startsAt: TI83_MONDAY_9H,
    endsAt: TI83_MONDAY_10H,
    status: "completed",
  });
  const followUp = await t.run(async (ctx) => {
    await ctx.db.patch(appointmentId, { appliedAccessNeeds: [need], onlineSupports: [need] });
    const participant = await ctx.db.insert("appointmentProfessionals", {
      appointmentId,
      professionalId: professional,
      startsAt: TI83_MONDAY_9H,
      endsAt: TI83_MONDAY_10H,
    });
    const record = await ctx.db.insert("followUpRecords", {
      appointmentId,
      authorId: professional,
      nextSteps: "Próximos pasos ficticios",
      updatedAt: TI83_MONDAY_10H,
      version: "v1",
    });
    const agreement = await ctx.db.insert("followUpAgreements", {
      recordId: record,
      description: "Acuerdo ficticio",
      entryId: "acuerdo-1",
    });
    const task = await ctx.db.insert("followUpTasks", {
      recordId: record,
      description: "Tarea ficticia",
      responsible: "student",
      status: "pending",
      entryId: "tarea-1",
    });
    return { participant, record, agreement, task };
  });

  const page = { numItems: 10, cursor: null };
  async function audit(
    table:
      | "accompaniments"
      | "accompanimentTransitions"
      | "requests"
      | "appointments"
      | "appointmentProfessionals"
      | "followUpRecords"
      | "followUpAgreements"
      | "followUpTasks"
      | "availabilityExceptions",
  ) {
    return await t.query(internal.operations.migrations.auditRetiredFields, {
      table,
      paginationOpts: page,
    });
  }
  expect(await audit("accompaniments")).toMatchObject({
    pending: 1,
    samplePendingIds: [seeded.closed],
  });
  expect(await audit("accompanimentTransitions")).toMatchObject({ pending: 3 });
  expect(await audit("requests")).toMatchObject({ pending: 3 });
  for (const table of [
    "appointments",
    "appointmentProfessionals",
    "followUpRecords",
    "followUpAgreements",
    "followUpTasks",
    "availabilityExceptions",
  ] as const) {
    expect(await audit(table)).toMatchObject({ pending: 1 });
  }

  // Solo un Administrador vigente migra, y un intento rechazado no escribe.
  await expect(
    t.mutation(internal.operations.migrations.migrateRetiredFields, {
      operatorId: await operatorIdOf(t, "ti165-mig-est"),
      table: "requests",
      paginationOpts: page,
    }),
  ).rejects.toThrow("No autorizado");
  expect(await audit("requests")).toMatchObject({ pending: 3 });

  const migrate = async (table: Parameters<typeof audit>[0]) =>
    await t.mutation(internal.operations.migrations.migrateRetiredFields, {
      operatorId: await operatorIdOf(t, "ti165-mig-adm"),
      table,
      paginationOpts: page,
    });

  // Antes de copiar el cierre, sus transiciones no se borran.
  expect(await migrate("accompanimentTransitions")).toMatchObject({ migrated: 1, kept: 2 });
  expect(await migrate("accompaniments")).toMatchObject({ migrated: 1, kept: 0 });
  expect(await migrate("accompanimentTransitions")).toMatchObject({ migrated: 2, kept: 0 });
  expect(await migrate("requests")).toMatchObject({ migrated: 2, kept: 1 });
  for (const table of [
    "appointments",
    "appointmentProfessionals",
    "followUpRecords",
    "followUpAgreements",
    "followUpTasks",
    "availabilityExceptions",
  ] as const) {
    expect(await migrate(table)).toMatchObject({ migrated: 1, kept: 0 });
  }

  const rows = await t.run(async (ctx) => ({
    closed: await ctx.db.get(seeded.closed),
    open: await ctx.db.get(seeded.open),
    transitions: await ctx.db.query("accompanimentTransitions").take(10),
    closedRequest: await ctx.db.get(seeded.closedRequest),
    closingTransition: await ctx.db.get(seeded.closingTransition),
    orphanRequest: await ctx.db.get(seeded.orphanRequest),
    sentRequest: await ctx.db.get(seeded.sentRequest),
    appointment: await ctx.db.get(appointmentId),
    participant: await ctx.db.get(followUp.participant),
    record: await ctx.db.get(followUp.record),
    agreement: await ctx.db.get(followUp.agreement),
    task: await ctx.db.get(followUp.task),
    exception: await ctx.db.get(seeded.exception),
  }));
  // El cierre de TI2-152 queda en el acompañamiento, como pide el MER.
  expect(rows.closed).toMatchObject({
    closedById: professional,
    closedAt: TI83_MONDAY + 1,
    closureReason: "Motivo ficticio del cierre",
  });
  expect(rows.open).not.toHaveProperty("closedAt");
  expect(rows.transitions).toHaveLength(0);
  // El motivo de la solicitud pasa a la transición del cierre, de donde lo lee el detalle.
  expect(rows.closingTransition?.reason).toBe("Motivo ficticio de la solicitud");
  expect(rows.closedRequest).not.toHaveProperty("closureReason");
  expect(rows.closedRequest).not.toHaveProperty("idempotencyKey");
  expect(rows.sentRequest).not.toHaveProperty("idempotencyKey");
  // Sin transición donde copiarlo, el motivo se conserva y la auditoría lo sigue contando.
  expect(rows.orphanRequest?.closureReason).toBe("Motivo ficticio sin transición");
  expect(rows.appointment).not.toHaveProperty("appliedAccessNeeds");
  expect(rows.appointment).not.toHaveProperty("onlineSupports");
  expect(rows.participant).not.toHaveProperty("startsAt");
  expect(rows.participant).not.toHaveProperty("endsAt");
  expect(rows.record).not.toHaveProperty("version");
  expect(rows.agreement).not.toHaveProperty("entryId");
  expect(rows.task).not.toHaveProperty("entryId");
  expect(rows.exception).not.toHaveProperty("reason");

  expect(await audit("requests")).toMatchObject({
    pending: 1,
    samplePendingIds: [seeded.orphanRequest],
  });
  for (const table of [
    "accompaniments",
    "accompanimentTransitions",
    "appointments",
    "appointmentProfessionals",
    "followUpRecords",
    "followUpAgreements",
    "followUpTasks",
    "availabilityExceptions",
  ] as const) {
    expect(await audit(table)).toMatchObject({ pending: 0 });
  }

  // Repetirla no escribe de nuevo.
  expect(await migrate("accompaniments")).toMatchObject({ migrated: 0, kept: 0 });
  expect(await migrate("requests")).toMatchObject({ migrated: 0, kept: 1 });
});

test("TI2-152: el cierre queda en el propio acompañamiento y pausar solo cambia el estado", async () => {
  const t = convexTest(schema, modules);
  const { professional, accompanimentId } = await seedTi118Appointment(t, "estado-a");
  const other = await seedTi118Appointment(t, "estado-b");

  await t.run(async (ctx) => {
    await accompanimentStatusWriter(ctx).persistStatusChange(accompanimentId, { to: "paused" });
  });
  const paused = await t.run(async (ctx) => await ctx.db.get(accompanimentId));
  expect(paused?.status).toBe("paused");
  for (const field of ["closedById", "closedAt", "closureReason"]) {
    expect(paused).not.toHaveProperty(field);
  }

  await t.run(async (ctx) => {
    const writer = accompanimentStatusWriter(ctx);
    await writer.persistStatusChange(accompanimentId, {
      to: "closed",
      closure: {
        closedById: professional,
        closedAt: TI83_MONDAY_10H,
        closureReason: "Objetivo ficticio cumplido",
      },
    });
    await writer.persistStatusChange(other.accompanimentId, {
      to: "closed",
      closure: { closedById: other.professional, closedAt: TI83_MONDAY_9H },
    });
  });
  const closed = await t.run(async (ctx) => [
    await ctx.db.get(accompanimentId),
    await ctx.db.get(other.accompanimentId),
  ]);
  expect(closed[0]).toMatchObject({
    status: "closed",
    closedById: professional,
    closedAt: TI83_MONDAY_10H,
    closureReason: "Objetivo ficticio cumplido",
  });
  // Sin motivo, el campo no se escribe.
  expect(closed[1]).toMatchObject({
    status: "closed",
    closedById: other.professional,
    closedAt: TI83_MONDAY_9H,
  });
  expect(closed[1]).not.toHaveProperty("closureReason");
});

const TI151_TIME_ZONE = "America/Santiago";
const TI151_RECEIVED_AT = Date.UTC(2026, 10, 4, 15, 0, 0); // 2026-11-04 12:00 America/Santiago
const TI151_DAY_MS = 24 * 60 * 60 * 1000;

test("TI2-151: solicitudes de derechos persisten índices por titular, estado y plazo, prórroga, respuesta y constancia de envío", async () => {
  const t = convexTest(schema, modules);
  const student = await seedUser(t, {
    subject: "ti151-est",
    email: "ti151.est@alu.uct.cl",
    role: "student",
  });
  const professional = await seedUser(t, {
    subject: "ti151-prof",
    email: "ti151.prof@uct.cl",
    role: "professional",
  });
  const admin = await seedUser(t, {
    subject: "ti151-admin",
    email: "ti151.admin@uct.cl",
    role: "admin",
  });

  const accessCreated = await t.run(
    async (ctx) =>
      await createPrivacyRequest(ctx, {
        kind: "access",
        requesterId: student,
        receivedAt: TI151_RECEIVED_AT,
        timeZone: TI151_TIME_ZONE,
      }),
  );
  expect(accessCreated.status).toBe("created");
  if (accessCreated.status !== "created") throw new Error("expected created");
  expect(accessCreated.request).toMatchObject({
    kind: "access",
    status: "received",
    requesterId: student,
    requesterRole: "student",
    channel: "student_app",
    responseRule: "calendar_30",
    receivedDate: "2026-11-04",
    initialDueDate: "2026-12-04",
  });

  const blockingCreated = await t.run(
    async (ctx) =>
      await createPrivacyRequest(ctx, {
        kind: "blocking",
        requesterId: professional,
        receivedAt: TI151_RECEIVED_AT + 1000,
        timeZone: TI151_TIME_ZONE,
      }),
  );
  expect(blockingCreated.status).toBe("created");
  if (blockingCreated.status !== "created") throw new Error("expected created");
  expect(blockingCreated.request).toMatchObject({
    kind: "blocking",
    channel: "institutional_channel",
    responseRule: "business_2",
    initialDueDate: "2026-11-06",
  });

  // Índices por titular, estado y plazo ordenan correctamente.
  const byStudent = await t.run(
    async (ctx) =>
      await paginatePrivacyRequestsByRequester(ctx, student, { numItems: 10, cursor: null }),
  );
  expect(byStudent.page.map((item) => item.id)).toEqual([accessCreated.requestId]);

  const byReceived = await t.run(
    async (ctx) =>
      await paginatePrivacyRequestsByStatus(ctx, "received", { numItems: 10, cursor: null }),
  );
  // Bloqueo (2 días hábiles) vence antes que acceso (30 días corridos).
  expect(byReceived.page.map((item) => item.id)).toEqual([
    blockingCreated.requestId,
    accessCreated.requestId,
  ]);

  const dueSoon = await t.run(
    async (ctx) =>
      await paginatePrivacyRequestsByDeadline(
        ctx,
        { numItems: 10, cursor: null },
        { dueBefore: accessCreated.request.dueAt },
      ),
  );
  expect(dueSoon.page.map((item) => item.id)).toEqual([blockingCreated.requestId]);

  // Prórroga única: funciona en acceso, actualiza dueAt, y se rechaza en bloqueo o repetición.
  const extended = await t.run(
    async (ctx) =>
      await extendPrivacyRequestDeadline(ctx, {
        requestId: accessCreated.requestId,
        days: 15,
        extendedBy: admin,
        extendedAt: TI151_RECEIVED_AT + TI151_DAY_MS,
        reason: "Verificación de antecedentes en curso",
      }),
  );
  expect(extended.status).toBe("applied");
  if (extended.status !== "applied") throw new Error("expected applied");
  expect(extended.request.extension).toMatchObject({
    days: 15,
    extendedUntilDate: "2026-12-19",
    extendedBy: admin,
  });
  expect(extended.request.dueAt).toBe(extended.request.extension?.extendedUntilAt);
  expect(extended.request.dueAt).toBeGreaterThan(extended.request.initialDueAt);

  const duplicateExtension = await t.run(
    async (ctx) =>
      await extendPrivacyRequestDeadline(ctx, {
        requestId: accessCreated.requestId,
        days: 5,
        extendedBy: admin,
        extendedAt: TI151_RECEIVED_AT + 2 * TI151_DAY_MS,
        reason: "Segunda prórroga no permitida",
      }),
  );
  expect(duplicateExtension).toEqual({ status: "rejected", cause: "extension_already_applied" });

  const blockingExtension = await t.run(
    async (ctx) =>
      await extendPrivacyRequestDeadline(ctx, {
        requestId: blockingCreated.requestId,
        days: 5,
        extendedBy: admin,
        extendedAt: TI151_RECEIVED_AT + TI151_DAY_MS,
        reason: "Bloqueo no admite prórroga",
      }),
  );
  expect(blockingExtension).toEqual({ status: "rejected", cause: "extension_not_allowed" });

  // Transiciones, respuesta fundada y constancia de envío inmutable.
  const beforeResolvedDelivery = await t.run(
    async (ctx) =>
      await recordPrivacyResponseDelivery(ctx, {
        requestId: accessCreated.requestId,
        channel: "student_app",
        sentAt: TI151_RECEIVED_AT + 2 * TI151_DAY_MS,
        recordedBy: admin,
        reference: "FOLIO-0001",
      }),
  );
  expect(beforeResolvedDelivery).toEqual({ status: "not_resolved" });

  const inReview = await t.run(
    async (ctx) =>
      await applyPrivacyRequestTransition(ctx, {
        requestId: accessCreated.requestId,
        to: "in_review",
        actorId: admin,
        occurredAt: TI151_RECEIVED_AT + 2 * TI151_DAY_MS,
      }),
  );
  expect(inReview.status).toBe("applied");
  if (inReview.status !== "applied") throw new Error("expected applied");
  expect(inReview.request.responsibleId).toBe(admin);

  const respondedAt = TI151_RECEIVED_AT + 3 * TI151_DAY_MS;
  const resolved = await t.run(
    async (ctx) =>
      await applyPrivacyRequestTransition(ctx, {
        requestId: accessCreated.requestId,
        to: "resolved",
        actorId: admin,
        occurredAt: respondedAt,
        response: {
          outcome: "granted",
          reasons: "Se entrega copia resumida de los datos propios registrados en el prototipo.",
          responsibleId: admin,
        },
      }),
  );
  expect(resolved.status).toBe("applied");

  // Una solicitud resuelta no se reabre ni sobrescribe su respuesta.
  const reopenAttempt = await t.run(
    async (ctx) =>
      await applyPrivacyRequestTransition(ctx, {
        requestId: accessCreated.requestId,
        to: "in_review",
        actorId: admin,
        occurredAt: respondedAt + 1000,
      }),
  );
  expect(reopenAttempt).toEqual({ status: "rejected", cause: "transition_not_allowed" });

  const sentAt = Date.UTC(2026, 10, 10, 13, 0, 0); // 2026-11-10 10:00 America/Santiago
  const delivery = await t.run(
    async (ctx) =>
      await recordPrivacyResponseDelivery(ctx, {
        requestId: accessCreated.requestId,
        channel: "student_app",
        sentAt,
        recordedBy: admin,
        reference: "FOLIO-2026-0001",
      }),
  );
  expect(delivery.status).toBe("recorded");
  if (delivery.status !== "recorded") throw new Error("expected recorded");
  expect(delivery.receipt).toMatchObject({
    channel: "student_app",
    sentAt,
    recordedBy: admin,
    reference: "FOLIO-2026-0001",
    agencyClaimDueDate: "2026-12-22",
  });

  // La constancia de envío no se sobrescribe.
  const duplicateDelivery = await t.run(
    async (ctx) =>
      await recordPrivacyResponseDelivery(ctx, {
        requestId: accessCreated.requestId,
        channel: "email",
        sentAt: sentAt + 1000,
        recordedBy: admin,
        reference: "FOLIO-2026-0002",
      }),
  );
  expect(duplicateDelivery).toEqual({ status: "already_recorded" });

  const stored = await t.run(async (ctx) => await getPrivacyRequest(ctx, accessCreated.requestId));
  expect(stored?.response).toMatchObject({
    outcome: "granted",
    responsibleId: admin,
    respondedAt,
  });
  expect(stored?.deliveryReceipt).toMatchObject({
    channel: "student_app",
    reference: "FOLIO-2026-0001",
  });
});

test("TI2-151: bloqueos temporales conservan alcance, coherencia con temporaryBlockUntil y consulta activa por índice", async () => {
  const t = convexTest(schema, modules);
  const student = await seedUser(t, {
    subject: "ti151-blk-est",
    email: "ti151.blk.est@alu.uct.cl",
    role: "student",
  });
  const admin = await seedUser(t, {
    subject: "ti151-blk-admin",
    email: "ti151.blk.admin@uct.cl",
    role: "admin",
  });

  const created = await t.run(
    async (ctx) =>
      await createPrivacyRequest(ctx, {
        kind: "blocking",
        requesterId: student,
        receivedAt: TI151_RECEIVED_AT,
        timeZone: TI151_TIME_ZONE,
      }),
  );
  if (created.status !== "created") throw new Error("expected created");

  await t.run(
    async (ctx) =>
      await applyPrivacyRequestTransition(ctx, {
        requestId: created.requestId,
        to: "in_review",
        actorId: admin,
        occurredAt: TI151_RECEIVED_AT + 1000,
      }),
  );

  const blockStartsAt = TI151_RECEIVED_AT + 2000;
  const blockEndsAt = blockStartsAt + 10 * TI151_DAY_MS;
  const resolved = await t.run(
    async (ctx) =>
      await applyPrivacyRequestTransition(ctx, {
        requestId: created.requestId,
        to: "resolved",
        actorId: admin,
        occurredAt: blockStartsAt,
        response: {
          outcome: "granted",
          reasons: "Se concede bloqueo temporal mientras se revisa la rectificación.",
          responsibleId: admin,
          temporaryBlockUntil: blockEndsAt,
        },
      }),
  );
  expect(resolved.status).toBe("applied");

  // Un bloqueo vinculado a la solicitud rechaza un vencimiento distinto al de la respuesta.
  const mismatch = await t.run(
    async (ctx) =>
      await createPrivacyBlock(ctx, {
        subjectId: student,
        requestId: created.requestId,
        scope: "all_personal_data",
        startsAt: blockStartsAt,
        endsAt: blockEndsAt + TI151_DAY_MS,
        createdBy: admin,
        createdAt: blockStartsAt,
        reason: "Bloqueo temporal concedido en resolución",
      }),
  );
  expect(mismatch).toEqual({ status: "deadline_mismatch" });

  const fullBlock = await t.run(
    async (ctx) =>
      await createPrivacyBlock(ctx, {
        subjectId: student,
        requestId: created.requestId,
        scope: "all_personal_data",
        startsAt: blockStartsAt,
        endsAt: blockEndsAt,
        createdBy: admin,
        createdAt: blockStartsAt,
        reason: "Bloqueo temporal concedido en resolución",
      }),
  );
  expect(fullBlock.status).toBe("created");
  if (fullBlock.status !== "created") throw new Error("expected created");

  const scopedBlock = await t.run(
    async (ctx) =>
      await createPrivacyBlock(ctx, {
        subjectId: student,
        scope: "appointments",
        startsAt: blockStartsAt,
        endsAt: blockStartsAt + 3 * TI151_DAY_MS,
        createdBy: admin,
        createdAt: blockStartsAt,
        reason: "Suspensión acotada a agenda durante revisión",
      }),
  );
  expect(scopedBlock.status).toBe("created");
  if (scopedBlock.status !== "created") throw new Error("expected created");

  // Consulta por índice activo: antes de los 3 días aparecen ambos; a los 4 días solo el más largo.
  const activeEarly = await t.run(
    async (ctx) =>
      await listActivePrivacyBlocksForSubject(ctx, student, blockStartsAt + TI151_DAY_MS),
  );
  expect(activeEarly.map((b) => b.scope)).toEqual(["appointments", "all_personal_data"]);

  const activeLater = await t.run(
    async (ctx) =>
      await listActivePrivacyBlocksForSubject(ctx, student, blockStartsAt + 4 * TI151_DAY_MS),
  );
  expect(activeLater.map((b) => b.scope)).toEqual(["all_personal_data"]);

  const byRequest = await t.run(
    async (ctx) => await listPrivacyBlocksByRequest(ctx, created.requestId),
  );
  expect(byRequest.map((b) => b.id)).toEqual([fullBlock.blockId]);

  // Levantar el bloqueo lo saca de los activos y es idempotente.
  const lifted = await t.run(
    async (ctx) =>
      await liftPrivacyBlock(ctx, {
        blockId: fullBlock.blockId,
        liftedBy: admin,
        liftedAt: blockStartsAt + 5 * TI151_DAY_MS,
        liftReason: "Rectificación completada antes del vencimiento",
      }),
  );
  expect(lifted).toEqual({ status: "lifted", blockId: fullBlock.blockId });

  const liftedAgain = await t.run(
    async (ctx) =>
      await liftPrivacyBlock(ctx, {
        blockId: fullBlock.blockId,
        liftedBy: admin,
        liftedAt: blockStartsAt + 6 * TI151_DAY_MS,
        liftReason: "Reintento",
      }),
  );
  expect(liftedAgain).toEqual({ status: "already_lifted", blockId: fullBlock.blockId });

  const globalActive = await t.run(
    async (ctx) =>
      await paginateActivePrivacyBlocks(ctx, blockStartsAt + 5 * TI151_DAY_MS, {
        numItems: 10,
        cursor: null,
      }),
  );
  expect(globalActive.page).toEqual([]);
});

test("TI2-151: reglas de conservación sin plazos inventados y excepciones por obligación o procedimiento abierto", async () => {
  const t = convexTest(schema, modules);
  const student = await seedUser(t, {
    subject: "ti151-ret-est",
    email: "ti151.ret.est@alu.uct.cl",
    role: "student",
  });
  const admin = await seedUser(t, {
    subject: "ti151-ret-admin",
    email: "ti151.ret.admin@uct.cl",
    role: "admin",
  });

  // Regla inicial sin plazo inventado (`retentionDays` ausente = pendiente de UCT).
  const initialRule = await t.run(
    async (ctx) =>
      await upsertPrivacyRetentionRule(ctx, {
        category: "accompaniments",
        disposition: "anonymize",
        legalBasisNote: "Pendiente de definición institucional (ADR-0003)",
        updatedBy: admin,
        updatedAt: TI151_RECEIVED_AT,
      }),
  );
  expect(initialRule.status).toBe("saved");
  if (initialRule.status !== "saved") throw new Error("expected saved");
  expect(initialRule.rule.retentionDays).toBeUndefined();

  // Actualizar la misma categoría no duplica filas.
  const configuredRule = await t.run(
    async (ctx) =>
      await upsertPrivacyRetentionRule(ctx, {
        category: "accompaniments",
        retentionDays: 365,
        disposition: "anonymize",
        legalBasisNote: "Acuerdo ficticio de prueba UCT",
        updatedBy: admin,
        updatedAt: TI151_RECEIVED_AT + 1000,
      }),
  );
  expect(configuredRule.status).toBe("saved");
  if (configuredRule.status !== "saved") throw new Error("expected saved");
  expect(configuredRule.ruleId).toBe(initialRule.ruleId);

  const readRule = await t.run(
    async (ctx) => await readPrivacyRetentionRule(ctx, "accompaniments"),
  );
  expect(readRule).toMatchObject({
    category: "accompaniments",
    retentionDays: 365,
    disposition: "anonymize",
  });
  const allRules = await t.run(async (ctx) => await listPrivacyRetentionRules(ctx));
  expect(allRules).toHaveLength(1);

  // Excepción por obligación legal (toda la categoría) y por procedimiento abierto (titular + solicitud).
  const privacyReq = await t.run(
    async (ctx) =>
      await createPrivacyRequest(ctx, {
        kind: "erasure",
        requesterId: student,
        receivedAt: TI151_RECEIVED_AT,
        timeZone: TI151_TIME_ZONE,
      }),
  );
  if (privacyReq.status !== "created") throw new Error("expected created");

  const legalHold = await t.run(
    async (ctx) =>
      await createPrivacyRetentionException(ctx, {
        kind: "legal_obligation",
        category: "accompaniments",
        reference: "RES-UCT-FICTICIA-01",
        startsAt: TI151_RECEIVED_AT,
        createdBy: admin,
        createdAt: TI151_RECEIVED_AT,
      }),
  );
  expect(legalHold.status).toBe("created");

  const procedureHold = await t.run(
    async (ctx) =>
      await createPrivacyRetentionException(ctx, {
        kind: "open_procedure",
        category: "accompaniments",
        subjectId: student,
        privacyRequestId: privacyReq.requestId,
        reference: "SOL-DERECHOS-FICTICIA-01",
        startsAt: TI151_RECEIVED_AT,
        expiresAt: TI151_RECEIVED_AT + 30 * TI151_DAY_MS,
        createdBy: admin,
        createdAt: TI151_RECEIVED_AT,
      }),
  );
  expect(procedureHold.status).toBe("created");
  if (procedureHold.status !== "created") throw new Error("expected created");

  const activeByCategory = await t.run(
    async (ctx) =>
      await listActiveRetentionExceptionsForCategory(
        ctx,
        "accompaniments",
        TI151_RECEIVED_AT + TI151_DAY_MS,
      ),
  );
  expect(activeByCategory).toHaveLength(2);

  const activeBySubject = await t.run(
    async (ctx) =>
      await listActiveRetentionExceptionsForSubject(ctx, student, TI151_RECEIVED_AT + TI151_DAY_MS),
  );
  expect(activeBySubject.map((item) => item.id)).toEqual([procedureHold.exceptionId]);

  const byPrivacyReq = await t.run(
    async (ctx) => await listRetentionExceptionsByPrivacyRequest(ctx, privacyReq.requestId),
  );
  expect(byPrivacyReq.map((item) => item.id)).toEqual([procedureHold.exceptionId]);

  const liftedException = await t.run(
    async (ctx) =>
      await liftPrivacyRetentionException(ctx, {
        exceptionId: procedureHold.exceptionId,
        liftedBy: admin,
        liftedAt: TI151_RECEIVED_AT + 2 * TI151_DAY_MS,
        liftReason: "Solicitud resuelta y cerrada",
      }),
  );
  expect(liftedException).toEqual({
    status: "lifted",
    exceptionId: procedureHold.exceptionId,
  });

  const remainingBySubject = await t.run(
    async (ctx) =>
      await listActiveRetentionExceptionsForSubject(
        ctx,
        student,
        TI151_RECEIVED_AT + 3 * TI151_DAY_MS,
      ),
  );
  expect(remainingBySubject).toEqual([]);
});

test("TI2-151: el esquema rechaza contenido sensible en campos de control y no agrega otra bitácora", async () => {
  const t = convexTest(schema, modules);
  const student = await seedUser(t, {
    subject: "ti151-sens-est",
    email: "ti151.sens.est@alu.uct.cl",
    role: "student",
  });
  const admin = await seedUser(t, {
    subject: "ti151-sens-admin",
    email: "ti151.sens.admin@uct.cl",
    role: "admin",
  });

  await expect(
    t.run(async (ctx) => {
      await ctx.db.insert("privacyRequests", {
        kind: "access",
        status: "received",
        requesterId: student,
        requesterRole: "student",
        channel: "student_app",
        receivedAt: TI151_RECEIVED_AT,
        version: "v1",
        responseRule: "calendar_30",
        receivedDate: "2026-11-04",
        initialDueDate: "2026-12-04",
        initialDueAt: TI151_RECEIVED_AT + 30 * TI151_DAY_MS,
        dueAt: TI151_RECEIVED_AT + 30 * TI151_DAY_MS,
        deadlineTimeZone: TI151_TIME_ZONE,
        deadlineHolidays: [],
        updatedAt: TI151_RECEIVED_AT,
        accessNeeds: "No permitido en campos de control",
      } as never);
    }),
  ).rejects.toThrow(/Validator error/i);

  await expect(
    t.run(async (ctx) => {
      await ctx.db.insert("privacyBlocks", {
        subjectId: student,
        scope: "appointments",
        startsAt: TI151_RECEIVED_AT,
        endsAt: TI151_RECEIVED_AT + TI151_DAY_MS,
        createdBy: admin,
        createdAt: TI151_RECEIVED_AT,
        reason: "Control",
        clinicalNotes: "No permitido",
      } as never);
    }),
  ).rejects.toThrow(/Validator error/i);

  await expect(
    t.run(async (ctx) => {
      await ctx.db.insert("privacyRetentionRules", {
        category: "follow_up",
        disposition: "delete",
        updatedBy: admin,
        updatedAt: TI151_RECEIVED_AT,
        diagnosis: "No permitido",
      } as never);
    }),
  ).rejects.toThrow(/Validator error/i);

  await expect(
    t.run(async (ctx) => {
      await ctx.db.insert("privacyRetentionExceptions", {
        kind: "legal_obligation",
        category: "follow_up",
        reference: "RES-01",
        startsAt: TI151_RECEIVED_AT,
        createdBy: admin,
        createdAt: TI151_RECEIVED_AT,
        rut: "No permitido",
      } as never);
    }),
  ).rejects.toThrow(/Validator error/i);

  // No se crea otra tabla de bitácora: solo existe la auditoría de TI2-128.
  const auditTables = Object.keys(schema.tables).filter((name) => /audit/i.test(name));
  expect(auditTables).toEqual(["appointmentAuditEvents"]);
});

test("TI2-151: un bloqueo vinculado no se crea sobre solicitud de bloqueo abierta ni denegada, y un bloqueo futuro no figura como vigente", async () => {
  const t = convexTest(schema, modules);
  const student = await seedUser(t, {
    subject: "ti151-blk-edge-est",
    email: "ti151.blk.edge.est@alu.uct.cl",
    role: "student",
  });
  const admin = await seedUser(t, {
    subject: "ti151-blk-edge-admin",
    email: "ti151.blk.edge.admin@uct.cl",
    role: "admin",
  });

  const openBlocking = await t.run(
    async (ctx) =>
      await createPrivacyRequest(ctx, {
        kind: "blocking",
        requesterId: student,
        receivedAt: TI151_RECEIVED_AT,
        timeZone: TI151_TIME_ZONE,
      }),
  );
  if (openBlocking.status !== "created") throw new Error("expected created");

  await t.run(
    async (ctx) =>
      await applyPrivacyRequestTransition(ctx, {
        requestId: openBlocking.requestId,
        to: "in_review",
        actorId: admin,
        occurredAt: TI151_RECEIVED_AT + 1000,
      }),
  );

  // Escenario 1: no se puede vincular un bloqueo mientras la solicitud está en revisión.
  const beforeResolution = await t.run(
    async (ctx) =>
      await createPrivacyBlock(ctx, {
        subjectId: student,
        requestId: openBlocking.requestId,
        scope: "all_personal_data",
        startsAt: TI151_RECEIVED_AT + 1000,
        endsAt: TI151_RECEIVED_AT + 5 * TI151_DAY_MS,
        createdBy: admin,
        createdAt: TI151_RECEIVED_AT + 1000,
        reason: "Intento previo a resolver",
      }),
  );
  expect(beforeResolution).toEqual({ status: "request_not_granted" });

  // Escenario 2: una solicitud de bloqueo denegada tampoco admite un bloqueo vinculado.
  const denied = await t.run(
    async (ctx) =>
      await applyPrivacyRequestTransition(ctx, {
        requestId: openBlocking.requestId,
        to: "resolved",
        actorId: admin,
        occurredAt: TI151_RECEIVED_AT + 2000,
        response: {
          outcome: "denied",
          reasons: "No corresponde bloqueo temporal en el caso ficticio.",
          responsibleId: admin,
        },
      }),
  );
  expect(denied.status).toBe("applied");

  const onDenied = await t.run(
    async (ctx) =>
      await createPrivacyBlock(ctx, {
        subjectId: student,
        requestId: openBlocking.requestId,
        scope: "all_personal_data",
        startsAt: TI151_RECEIVED_AT + 2000,
        endsAt: TI151_RECEIVED_AT + 10 * TI151_DAY_MS,
        createdBy: admin,
        createdAt: TI151_RECEIVED_AT + 2000,
        reason: "Intento sobre solicitud denegada",
      }),
  );
  expect(onDenied).toEqual({ status: "request_not_granted" });
  expect(
    await t.run(async (ctx) => await listPrivacyBlocksByRequest(ctx, openBlocking.requestId)),
  ).toEqual([]);

  // Escenario 3: un bloqueo con inicio futuro no aparece como vigente antes de startsAt.
  const futureStartsAt = TI151_RECEIVED_AT + 7 * TI151_DAY_MS;
  const futureEndsAt = TI151_RECEIVED_AT + 14 * TI151_DAY_MS;
  const scheduled = await t.run(
    async (ctx) =>
      await createPrivacyBlock(ctx, {
        subjectId: student,
        scope: "follow_up",
        startsAt: futureStartsAt,
        endsAt: futureEndsAt,
        createdBy: admin,
        createdAt: TI151_RECEIVED_AT + 3000,
        reason: "Bloqueo programado para fecha futura",
      }),
  );
  expect(scheduled.status).toBe("created");
  if (scheduled.status !== "created") throw new Error("expected created");

  const day1 = TI151_RECEIVED_AT + TI151_DAY_MS;
  expect(
    await t.run(async (ctx) => await listActivePrivacyBlocksForSubject(ctx, student, day1)),
  ).toEqual([]);
  expect(
    (
      await t.run(
        async (ctx) => await paginateActivePrivacyBlocks(ctx, day1, { numItems: 10, cursor: null }),
      )
    ).page,
  ).toEqual([]);

  expect(
    (
      await t.run(
        async (ctx) => await listActivePrivacyBlocksForSubject(ctx, student, futureStartsAt),
      )
    ).map((b) => b.id),
  ).toEqual([scheduled.blockId]);
  expect(
    (
      await t.run(
        async (ctx) =>
          await paginateActivePrivacyBlocks(ctx, futureStartsAt, { numItems: 10, cursor: null }),
      )
    ).page.map((b) => b.id),
  ).toEqual([scheduled.blockId]);
});

test("TI2-151: 50 excepciones vencidas sin levantar no ocultan una obligación legal vigente por categoría ni por titular", async () => {
  const t = convexTest(schema, modules);
  const student = await seedUser(t, {
    subject: "ti151-exp-est",
    email: "ti151.exp.est@alu.uct.cl",
    role: "student",
  });
  const admin = await seedUser(t, {
    subject: "ti151-exp-admin",
    email: "ti151.exp.admin@uct.cl",
    role: "admin",
  });

  // 50 excepciones vencidas sin levantar en la misma categoría y para el mismo titular.
  await t.run(async (ctx) => {
    for (let i = 0; i < 50; i += 1) {
      await createPrivacyRetentionException(ctx, {
        kind: "open_procedure",
        category: "accompaniments",
        subjectId: student,
        reference: `EXP-VENCIDA-${i + 1}`,
        startsAt: TI151_RECEIVED_AT,
        expiresAt: TI151_RECEIVED_AT + TI151_DAY_MS + i,
        createdBy: admin,
        createdAt: TI151_RECEIVED_AT + i,
      });
    }
  });

  // Una obligación legal vigente (sin vencimiento) creada después de las 50 vencidas.
  const activeLegal = await t.run(
    async (ctx) =>
      await createPrivacyRetentionException(ctx, {
        kind: "legal_obligation",
        category: "accompaniments",
        subjectId: student,
        reference: "OBL-LEGAL-VIGENTE",
        startsAt: TI151_RECEIVED_AT + 2 * TI151_DAY_MS,
        createdBy: admin,
        createdAt: TI151_RECEIVED_AT + 2 * TI151_DAY_MS,
      }),
  );
  expect(activeLegal.status).toBe("created");
  if (activeLegal.status !== "created") throw new Error("expected created");

  // Una excepción con vencimiento futuro también debe aparecer.
  const activeFutureExpiry = await t.run(
    async (ctx) =>
      await createPrivacyRetentionException(ctx, {
        kind: "open_procedure",
        category: "accompaniments",
        subjectId: student,
        reference: "PROC-VIGENTE-FUTURO",
        startsAt: TI151_RECEIVED_AT + 2 * TI151_DAY_MS,
        expiresAt: TI151_RECEIVED_AT + 20 * TI151_DAY_MS,
        createdBy: admin,
        createdAt: TI151_RECEIVED_AT + 2 * TI151_DAY_MS,
      }),
  );
  expect(activeFutureExpiry.status).toBe("created");
  if (activeFutureExpiry.status !== "created") throw new Error("expected created");

  const now = TI151_RECEIVED_AT + 5 * TI151_DAY_MS;
  const byCategory = await t.run(
    async (ctx) => await listActiveRetentionExceptionsForCategory(ctx, "accompaniments", now),
  );
  expect(byCategory.map((e) => e.id).sort()).toEqual(
    [activeLegal.exceptionId, activeFutureExpiry.exceptionId].sort(),
  );

  const bySubject = await t.run(
    async (ctx) => await listActiveRetentionExceptionsForSubject(ctx, student, now),
  );
  expect(bySubject.map((e) => e.id).sort()).toEqual(
    [activeLegal.exceptionId, activeFutureExpiry.exceptionId].sort(),
  );
});

// ── Auditoría extendida sobre la única bitácora (TI2-176) ───────────────────

test("TI2-176: la bitácora única persiste eventos extendidos, rechazos anónimos y pagina con filas heredadas", async () => {
  const t = convexTest(schema, modules);
  const { student, professional, appointmentId } = await seedTi118Appointment(t, "ti176-repo");
  const admin = await seedUser(t, {
    subject: "ti176-repo-admin",
    email: "ti176.repo.admin@uct.cl",
    role: "admin",
  });

  await t.run(async (ctx) => {
    // Fila heredada de TI2-128 (sin resourceType ni actorRole).
    await recordAppointmentAuditEvent(ctx, {
      action: "booked",
      actorId: student,
      appointmentId,
      result: "scheduled",
      occurredAt: TI83_MONDAY,
    });
    // Exportación de reporte por Administrador.
    await recordAuditEvent(ctx, {
      action: "report:exported",
      actorId: admin,
      actorRole: "admin",
      resourceType: "report",
      resourceId: "export-1",
      result: "succeeded",
      occurredAt: TI83_MONDAY_9H,
    });
    // Eliminación de excepción de disponibilidad.
    await recordAuditEvent(ctx, {
      action: "availability:exception_deleted",
      actorId: professional,
      actorRole: "professional",
      resourceType: "availability",
      resourceId: "exc-1",
      result: "deleted",
      occurredAt: TI83_MONDAY_10H,
    });
    // Rechazo anónimo sin contenido sensible.
    await recordAuditEvent(ctx, {
      action: "audit:read",
      actorRole: "anonymous",
      resourceType: "audit_log",
      resourceId: "texto libre sensible que debe descartarse",
      result: "denied",
      occurredAt: TI83_MONDAY_10H + 60_000,
    });
  });

  // Paginación keyset de 2 en 2 en orden descendente, sin duplicar ni omitir.
  const page1 = await t.run(async (ctx) => await paginateAuditLog(ctx, { limit: 2, cursor: null }));
  expect(page1.items.map((item) => item.action)).toEqual([
    "audit:read",
    "availability:exception_deleted",
  ]);
  expect(page1.items[0]).toMatchObject({
    actorId: null,
    actorRole: "anonymous",
    category: "rejection",
    outcome: "denied",
    resourceType: "audit_log",
    resourceId: null,
  });
  expect(page1.hasMore).toBe(true);
  expect(page1.nextCursor).not.toBeNull();

  const page2 = await t.run(
    async (ctx) => await paginateAuditLog(ctx, { limit: 2, cursor: page1.nextCursor }),
  );
  expect(page2.items.map((item) => item.action)).toEqual(["report:exported", "booked"]);
  expect(page2.items[1]).toMatchObject({
    actorId: student,
    actorRole: "student",
    resourceType: "appointment",
    resourceId: appointmentId,
    category: "change",
    outcome: "allowed",
  });
  expect(page2.hasMore).toBe(false);
  expect(page2.nextCursor).toBeNull();

  // Filtrar por `resourceType: "appointment"` incluye la fila heredada de TI2-128.
  const onlyAppointments = await t.run(
    async (ctx) =>
      await paginateAuditLog(ctx, { limit: 10, cursor: null, resourceType: "appointment" }),
  );
  expect(onlyAppointments.items.map((item) => item.action)).toEqual(["booked"]);

  // Filtrar rechazos usa el índice por resultado y no filtra contenido sensible.
  const onlyDenied = await t.run(
    async (ctx) => await paginateAuditLog(ctx, { limit: 10, cursor: null, outcome: "denied" }),
  );
  expect(onlyDenied.items).toHaveLength(1);
  expect(JSON.stringify(onlyDenied.items[0])).not.toContain("texto libre");

  // Sigue existiendo una sola tabla de auditoría en el esquema.
  const auditTables = Object.keys(schema.tables).filter((name) => /audit/i.test(name));
  expect(auditTables).toEqual(["appointmentAuditEvents"]);
});
