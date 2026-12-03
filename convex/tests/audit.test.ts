/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { describe, expect, test } from "vitest";
import { api } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { AUDIT_CONTRACT_VERSION, type PublicAuditLogEntry } from "../domain/audit/audit";
import { APPOINTMENT_CONTRACT_VERSION } from "../domain/appointments/appointment";
import { AVAILABILITY_CONTRACT_VERSION } from "../domain/availability/availability";
import { FOLLOW_UP_CONTRACT_VERSION } from "../domain/follow_up/follow_up";
import { PRIVACY_REQUEST_CONTRACT_VERSION } from "../domain/privacy/privacy_request";
import { SPACE_CATALOG_CONTRACT_VERSION } from "../domain/spaces/space";
import schema from "../schema";
import { fictitiousRequestSubmission } from "../operations/fictitiousSubmission";

const modules = import.meta.glob("../**/*.ts");

/**
 * Pruebas de integración de la auditoría extendida y su consulta por rol (TI2-176).
 *
 * Verifica de punta a punta con `convex-test`:
 * - Solo el Administrador con cuenta habilitada y vigente consulta la bitácora.
 * - Todo rechazo en la consulta o en acciones sensibles devuelve `unauthorized`
 *   y queda persistido en `appointmentAuditEvents`.
 * - La paginación por cursor es estable, incluye filas heredadas de TI2-128 y
 *   soporta filtros de periodo, categoría, recurso, desenlace, rol y acción.
 * - Accesos sensibles, cambios, exportaciones y eliminaciones quedan registrados
 *   sin copiar texto libre ni contenido sensible (notas internas, necesidades de
 *   acceso, motivos, correos, nombres ni cuerpos exportados).
 * - Inmutabilidad estructural: una sola tabla de auditoría y cero operaciones de
 *   edición o borrado.
 */

const ADMIN_IDENTITY = {
  issuer: "test",
  subject: "admin-audit",
  tokenIdentifier: "test|admin-audit",
  email: "admin.auditoria@uct.cl",
  name: "Admin Auditoria Ficticio",
};

const DISABLED_ADMIN_IDENTITY = {
  issuer: "test",
  subject: "admin-disabled-audit",
  tokenIdentifier: "test|admin-disabled-audit",
  email: "admin.deshabilitado@uct.cl",
  name: "Admin Deshabilitado Ficticio",
};

const INACTIVE_ADMIN_IDENTITY = {
  issuer: "test",
  subject: "admin-inactive-audit",
  tokenIdentifier: "test|admin-inactive-audit",
  email: "admin.inactivo@uct.cl",
  name: "Admin Inactivo Ficticio",
};

const PROFESSIONAL_IDENTITY = {
  issuer: "test",
  subject: "pro-audit",
  tokenIdentifier: "test|pro-audit",
  email: "profesional.auditoria@uct.cl",
  name: "Profesional Auditoria Ficticio",
};

const OTHER_PROFESSIONAL_IDENTITY = {
  issuer: "test",
  subject: "other-pro-audit",
  tokenIdentifier: "test|other-pro-audit",
  email: "otro.profesional@uct.cl",
  name: "Otro Profesional Ficticio",
};

const INTERN_IDENTITY = {
  issuer: "test",
  subject: "intern-audit",
  tokenIdentifier: "test|intern-audit",
  email: "practicante.auditoria@uct.cl",
  name: "Practicante Auditoria Ficticio",
};

const STUDENT_IDENTITY = {
  issuer: "test",
  subject: "student-audit",
  tokenIdentifier: "test|student-audit",
  email: "estudiante.auditoria@alu.uct.cl",
  name: "Estudiante Auditoria Ficticio",
};

const SENSITIVE_SENTINELS = [
  "necesidad-confidencial-176",
  "nota-clinica-interna-176",
  "motivo-privado-176",
  "respuesta-sensible-176",
  "objetivo-clinico-176",
  "acuerdo-confidencial-176",
  "tarea-confidencial-176",
  "siguiente-paso-privado-176",
  "https://fcm.googleapis.com/fcm/send/secret-endpoint-176",
  "admin.auditoria@uct.cl",
  "profesional.auditoria@uct.cl",
  "estudiante.auditoria@alu.uct.cl",
  "Estudiante Auditoria Ficticio",
  "Profesional Auditoria Ficticio",
];

async function seedUsers(t: ReturnType<typeof convexTest>) {
  return await t.run(async (ctx) => {
    const adminId = await ctx.db.insert("users", {
      email: ADMIN_IDENTITY.email,
      fullName: ADMIN_IDENTITY.name,
      role: "admin",
      institutionalStatus: "enabled",
      accountStatus: "active",
      tokenIdentifier: ADMIN_IDENTITY.tokenIdentifier,
    });
    const disabledAdminId = await ctx.db.insert("users", {
      email: DISABLED_ADMIN_IDENTITY.email,
      fullName: DISABLED_ADMIN_IDENTITY.name,
      role: "admin",
      institutionalStatus: "disabled",
      accountStatus: "active",
      tokenIdentifier: DISABLED_ADMIN_IDENTITY.tokenIdentifier,
    });
    const inactiveAdminId = await ctx.db.insert("users", {
      email: INACTIVE_ADMIN_IDENTITY.email,
      fullName: INACTIVE_ADMIN_IDENTITY.name,
      role: "admin",
      institutionalStatus: "enabled",
      accountStatus: "inactive",
      tokenIdentifier: INACTIVE_ADMIN_IDENTITY.tokenIdentifier,
    });
    const professionalId = await ctx.db.insert("users", {
      email: PROFESSIONAL_IDENTITY.email,
      fullName: PROFESSIONAL_IDENTITY.name,
      role: "professional",
      institutionalStatus: "enabled",
      accountStatus: "active",
      tokenIdentifier: PROFESSIONAL_IDENTITY.tokenIdentifier,
    });
    const otherProfessionalId = await ctx.db.insert("users", {
      email: OTHER_PROFESSIONAL_IDENTITY.email,
      fullName: OTHER_PROFESSIONAL_IDENTITY.name,
      role: "professional",
      institutionalStatus: "enabled",
      accountStatus: "active",
      tokenIdentifier: OTHER_PROFESSIONAL_IDENTITY.tokenIdentifier,
    });
    const internId = await ctx.db.insert("users", {
      email: INTERN_IDENTITY.email,
      fullName: INTERN_IDENTITY.name,
      role: "intern",
      institutionalStatus: "enabled",
      accountStatus: "active",
      tokenIdentifier: INTERN_IDENTITY.tokenIdentifier,
    });
    const studentId = await ctx.db.insert("users", {
      email: STUDENT_IDENTITY.email,
      fullName: STUDENT_IDENTITY.name,
      role: "student",
      institutionalStatus: "enabled",
      accountStatus: "active",
      tokenIdentifier: STUDENT_IDENTITY.tokenIdentifier,
    });
    return {
      adminId,
      disabledAdminId,
      inactiveAdminId,
      professionalId,
      otherProfessionalId,
      internId,
      studentId,
    };
  });
}

async function readAllAuditRows(t: ReturnType<typeof convexTest>) {
  return await t.run(async (ctx) => await ctx.db.query("appointmentAuditEvents").collect());
}

describe("auditoría extendida y consulta por rol (TI2-176)", () => {
  test("un rol sin permiso o cuenta sin vigencia recibe rechazo y el rechazo queda registrado", async () => {
    const t = convexTest(schema, modules);
    const users = await seedUsers(t);

    // 1. Anónimo (sin sesión)
    await expect(
      t.action(api.presentation.audit.listAuditEvents, { version: AUDIT_CONTRACT_VERSION }),
    ).rejects.toThrow("No autorizado");

    // 2. Estudiante, Profesional y Practicante
    await expect(
      t
        .withIdentity(STUDENT_IDENTITY)
        .action(api.presentation.audit.listAuditEvents, { version: AUDIT_CONTRACT_VERSION }),
    ).rejects.toThrow("No autorizado");
    await expect(
      t
        .withIdentity(PROFESSIONAL_IDENTITY)
        .action(api.presentation.audit.listAuditEvents, { version: AUDIT_CONTRACT_VERSION }),
    ).rejects.toThrow("No autorizado");
    await expect(
      t
        .withIdentity(INTERN_IDENTITY)
        .action(api.presentation.audit.listAuditEvents, { version: AUDIT_CONTRACT_VERSION }),
    ).rejects.toThrow("No autorizado");

    // 3. Administrador deshabilitado e inactivo
    await expect(
      t
        .withIdentity(DISABLED_ADMIN_IDENTITY)
        .action(api.presentation.audit.listAuditEvents, { version: AUDIT_CONTRACT_VERSION }),
    ).rejects.toThrow("No autorizado");
    await expect(
      t
        .withIdentity(INACTIVE_ADMIN_IDENTITY)
        .action(api.presentation.audit.listAuditEvents, { version: AUDIT_CONTRACT_VERSION }),
    ).rejects.toThrow("No autorizado");

    // Todos los rechazos deben estar persistidos antes de la consulta del Administrador.
    const rowsBeforeAdmin = await readAllAuditRows(t);
    expect(rowsBeforeAdmin).toHaveLength(6);
    expect(rowsBeforeAdmin.map((row) => row.actorRole)).toEqual([
      "anonymous",
      "student",
      "professional",
      "intern",
      "admin",
      "admin",
    ]);
    for (const row of rowsBeforeAdmin) {
      expect(row).toMatchObject({
        action: "audit:read",
        resourceType: "audit_log",
        result: "denied",
      });
    }
    expect(rowsBeforeAdmin[0]?.actorId).toBeUndefined();
    expect(rowsBeforeAdmin[4]?.actorId).toBe(users.disabledAdminId);
    expect(rowsBeforeAdmin[5]?.actorId).toBe(users.inactiveAdminId);

    // El Administrador vigente consulta y ve los 6 rechazos registrados.
    const page = await t
      .withIdentity(ADMIN_IDENTITY)
      .action(api.presentation.audit.listAuditEvents, {
        category: "rejection",
        limit: 25,
        version: AUDIT_CONTRACT_VERSION,
      });
    expect(page.version).toBe(AUDIT_CONTRACT_VERSION);
    expect(page.items).toHaveLength(6);
    for (const entry of page.items) {
      expect(entry).toMatchObject({
        action: "audit:read",
        category: "rejection",
        resourceType: "audit_log",
        result: "denied",
        outcome: "denied",
      });
      expect(Object.keys(entry).sort()).toEqual([
        "action",
        "actorId",
        "actorRole",
        "category",
        "id",
        "occurredAt",
        "outcome",
        "resourceId",
        "resourceType",
        "result",
      ]);
    }

    // La consulta del Administrador también quedó registrada como acceso permitido.
    const rowsAfterAdmin = await readAllAuditRows(t);
    expect(rowsAfterAdmin).toHaveLength(7);
    expect(rowsAfterAdmin[6]).toMatchObject({
      action: "audit:read",
      actorId: users.adminId,
      actorRole: "admin",
      resourceType: "audit_log",
      result: "allowed",
    });
  });

  test("pagina con cursor estable, normaliza filas heredadas de TI2-128 y valida filtros", async () => {
    const t = convexTest(schema, modules);
    const users = await seedUsers(t);

    const legacyAppointmentId = await t.run(async (ctx) => {
      const requestId = await ctx.db.insert("requests", {
        studentId: users.studentId,
        accessNeeds: "necesidad-confidencial-176",
        status: "accepted",
        createdAt: Date.UTC(2026, 9, 1, 10, 0),
      });
      const accompanimentId = await ctx.db.insert("accompaniments", {
        requestId,
        studentId: users.studentId,
        objective: "objetivo-clinico-176",
        accessNeeds: "necesidad-confidencial-176",
        status: "active",
      });
      const appointmentId = await ctx.db.insert("appointments", {
        accompanimentId,
        studentId: users.studentId,
        professionalId: users.professionalId,
        modality: "online",
        startsAt: Date.UTC(2026, 9, 10, 14, 0),
        endsAt: Date.UTC(2026, 9, 10, 15, 0),
        status: "scheduled",
        createdAt: Date.UTC(2026, 9, 2, 12, 0),
      });

      // Fila heredada exacta de TI2-128 (solo 5 campos, sin actorRole ni resourceType).
      await ctx.db.insert("appointmentAuditEvents", {
        appointmentId,
        actorId: users.studentId,
        action: "booked",
        result: "scheduled",
        occurredAt: Date.UTC(2026, 9, 2, 15, 0),
      });
      // Eventos extendidos en distintos días y categorías.
      await ctx.db.insert("appointmentAuditEvents", {
        actorId: users.adminId,
        actorRole: "admin",
        action: "report:exported",
        resourceType: "report",
        resourceId: "report_export_176",
        result: "succeeded",
        occurredAt: Date.UTC(2026, 9, 3, 15, 0),
      });
      await ctx.db.insert("appointmentAuditEvents", {
        actorId: users.professionalId,
        actorRole: "professional",
        action: "availability:exception_deleted",
        resourceType: "availability",
        resourceId: "exc_176",
        result: "deleted",
        occurredAt: Date.UTC(2026, 9, 4, 15, 0),
      });
      await ctx.db.insert("appointmentAuditEvents", {
        actorId: users.studentId,
        actorRole: "student",
        action: "internal_note:read",
        resourceType: "internal_note",
        resourceId: accompanimentId,
        result: "denied",
        occurredAt: Date.UTC(2026, 9, 5, 15, 0),
      });
      return appointmentId;
    });

    const asAdmin = t.withIdentity(ADMIN_IDENTITY);

    // Recorrido paginado completo de los 4 eventos de octubre con límite 2.
    const page1 = await asAdmin.action(api.presentation.audit.listAuditEvents, {
      from: "2026-10-01",
      to: "2026-10-31",
      limit: 2,
      cursor: null,
      version: AUDIT_CONTRACT_VERSION,
    });
    expect(page1.hasMore).toBe(true);
    expect(page1.nextCursor).not.toBeNull();

    const page2 = await asAdmin.action(api.presentation.audit.listAuditEvents, {
      from: "2026-10-01",
      to: "2026-10-31",
      limit: 2,
      cursor: page1.nextCursor,
      version: AUDIT_CONTRACT_VERSION,
    });
    expect(page2.hasMore).toBe(false);
    expect(page2.nextCursor).toBeNull();

    const collected: PublicAuditLogEntry[] = [...page1.items, ...page2.items];
    expect(collected).toHaveLength(4);
    // Orden estrictamente descendente por fecha.
    expect(collected.map((entry) => entry.action)).toEqual([
      "internal_note:read",
      "availability:exception_deleted",
      "report:exported",
      "booked",
    ]);
    // Sin duplicados entre páginas.
    expect(new Set(collected.map((entry) => entry.id)).size).toBe(4);
    // La fila heredada de TI2-128 aparece normalizada con rol resuelto y recurso `appointment`.
    expect(collected[3]).toMatchObject({
      action: "booked",
      category: "change",
      actorId: users.studentId,
      actorRole: "student",
      resourceType: "appointment",
      resourceId: legacyAppointmentId,
      result: "scheduled",
      outcome: "allowed",
    });

    // Solo la primera página (cursor null) registra `audit:read`; la segunda no duplica lectura.
    const auditReads = (await readAllAuditRows(t)).filter((row) => row.action === "audit:read");
    expect(auditReads).toHaveLength(1);

    // Filtros combinados por categoría, desenlace y rol.
    const exportsOnly = await asAdmin.action(api.presentation.audit.listAuditEvents, {
      from: "2026-10-01",
      to: "2026-10-31",
      category: "export",
      actorRole: "admin",
      version: AUDIT_CONTRACT_VERSION,
    });
    expect(exportsOnly.items.map((entry) => entry.action)).toEqual(["report:exported"]);

    const deletionsOnly = await asAdmin.action(api.presentation.audit.listAuditEvents, {
      from: "2026-10-01",
      to: "2026-10-31",
      category: "deletion",
      resourceType: "availability",
      version: AUDIT_CONTRACT_VERSION,
    });
    expect(deletionsOnly.items.map((entry) => entry.action)).toEqual([
      "availability:exception_deleted",
    ]);

    // Filtros inválidos responden `audit_filters_invalid` sin registrar rechazo falso.
    const beforeInvalid = (await readAllAuditRows(t)).length;
    await expect(
      asAdmin.action(api.presentation.audit.listAuditEvents, {
        from: "2026-02-31",
        to: "2026-03-01",
        version: AUDIT_CONTRACT_VERSION,
      }),
    ).rejects.toThrow("AAAA-MM-DD");
    await expect(
      asAdmin.action(api.presentation.audit.listAuditEvents, {
        from: "2026-10-10",
        to: "2026-10-01",
        version: AUDIT_CONTRACT_VERSION,
      }),
    ).rejects.toThrow("anterior");
    await expect(
      asAdmin.action(api.presentation.audit.listAuditEvents, {
        cursor: "cursor-mal-formado",
        version: AUDIT_CONTRACT_VERSION,
      }),
    ).rejects.toThrow("cursor");
    expect((await readAllAuditRows(t)).length).toBe(beforeInvalid);
  });

  test("registra accesos sensibles permitidos y denegados sin copiar texto libre del cliente", async () => {
    const t = convexTest(schema, modules);
    const users = await seedUsers(t);

    const seeded = await t.run(async (ctx) => {
      const requestId = await ctx.db.insert("requests", {
        studentId: users.studentId,
        accessNeeds: "necesidad-confidencial-176",
        status: "accepted",
        createdAt: Date.now() - 10_000,
      });
      const accompanimentId = await ctx.db.insert("accompaniments", {
        requestId,
        studentId: users.studentId,
        objective: "objetivo-clinico-176",
        accessNeeds: "necesidad-confidencial-176",
        status: "active",
      });
      await ctx.db.insert("accompanimentAssignments", {
        accompanimentId,
        userId: users.professionalId,
        assignedRole: "professional",
        status: "active",
      });
      const appointmentId = await ctx.db.insert("appointments", {
        accompanimentId,
        studentId: users.studentId,
        professionalId: users.professionalId,
        modality: "online",
        privateAccessReference: "https://meet.google.com/abc-defg-hij",
        startsAt: Date.now() - 3_600_000,
        endsAt: Date.now() - 1_800_000,
        status: "completed",
        createdAt: Date.now() - 8_000,
      });
      return { requestId, accompanimentId, appointmentId };
    });

    // Profesional asignado lee acompañamiento, nota interna y acceso en línea -> permitido.
    expect(
      await t
        .withIdentity(PROFESSIONAL_IDENTITY)
        .action(api.presentation.audit.recordSensitiveAccess, {
          target: { kind: "accompaniment", accompanimentId: seeded.accompanimentId },
          version: AUDIT_CONTRACT_VERSION,
        }),
    ).toEqual({ recorded: true });
    expect(
      await t
        .withIdentity(PROFESSIONAL_IDENTITY)
        .action(api.presentation.audit.recordSensitiveAccess, {
          target: { kind: "internal_note", accompanimentId: seeded.accompanimentId },
          version: AUDIT_CONTRACT_VERSION,
        }),
    ).toEqual({ recorded: true });
    expect(
      await t
        .withIdentity(PROFESSIONAL_IDENTITY)
        .action(api.presentation.audit.recordSensitiveAccess, {
          target: { kind: "appointment_online_access", appointmentId: seeded.appointmentId },
          version: AUDIT_CONTRACT_VERSION,
        }),
    ).toEqual({ recorded: true });

    // Estudiante lee su propio acompañamiento -> permitido, pero nota interna -> denegado.
    expect(
      await t.withIdentity(STUDENT_IDENTITY).action(api.presentation.audit.recordSensitiveAccess, {
        target: { kind: "accompaniment", accompanimentId: seeded.accompanimentId },
        version: AUDIT_CONTRACT_VERSION,
      }),
    ).toEqual({ recorded: true });
    await expect(
      t.withIdentity(STUDENT_IDENTITY).action(api.presentation.audit.recordSensitiveAccess, {
        target: { kind: "internal_note", accompanimentId: seeded.accompanimentId },
        version: AUDIT_CONTRACT_VERSION,
      }),
    ).rejects.toThrow("No autorizado");

    // Profesional NO asignado y Administrador reciben rechazo al intentar nota interna o acompañamiento.
    await expect(
      t
        .withIdentity(OTHER_PROFESSIONAL_IDENTITY)
        .action(api.presentation.audit.recordSensitiveAccess, {
          target: { kind: "accompaniment", accompanimentId: seeded.accompanimentId },
          version: AUDIT_CONTRACT_VERSION,
        }),
    ).rejects.toThrow("No autorizado");
    await expect(
      t.withIdentity(ADMIN_IDENTITY).action(api.presentation.audit.recordSensitiveAccess, {
        target: { kind: "internal_note", accompanimentId: seeded.accompanimentId },
        version: AUDIT_CONTRACT_VERSION,
      }),
    ).rejects.toThrow("No autorizado");

    // Administrador lee cuenta de profesional y reportes -> permitido; Estudiante -> denegado.
    expect(
      await t.withIdentity(ADMIN_IDENTITY).action(api.presentation.audit.recordSensitiveAccess, {
        target: { kind: "account", userId: users.professionalId },
        version: AUDIT_CONTRACT_VERSION,
      }),
    ).toEqual({ recorded: true });
    expect(
      await t.withIdentity(ADMIN_IDENTITY).action(api.presentation.audit.recordSensitiveAccess, {
        target: { kind: "report" },
        version: AUDIT_CONTRACT_VERSION,
      }),
    ).toEqual({ recorded: true });
    await expect(
      t.withIdentity(STUDENT_IDENTITY).action(api.presentation.audit.recordSensitiveAccess, {
        target: { kind: "report" },
        version: AUDIT_CONTRACT_VERSION,
      }),
    ).rejects.toThrow("No autorizado");

    // Identificador manipulado con contenido sensible: se rechaza y NO se copia el texto al registro.
    await expect(
      t.withIdentity(STUDENT_IDENTITY).action(api.presentation.audit.recordSensitiveAccess, {
        target: {
          kind: "accompaniment",
          accompanimentId: "nota-clinica-interna-176 estudiante.auditoria@alu.uct.cl",
        },
        version: AUDIT_CONTRACT_VERSION,
      }),
    ).rejects.toThrow("No autorizado");

    const rows = await readAllAuditRows(t);
    expect(rows).toHaveLength(11);
    const serialized = JSON.stringify(rows);
    for (const sentinel of SENSITIVE_SENTINELS) {
      expect(serialized).not.toContain(sentinel);
    }

    const malformedDenial = rows[rows.length - 1];
    expect(malformedDenial).toMatchObject({
      action: "accompaniment:read",
      actorId: users.studentId,
      actorRole: "student",
      resourceType: "accompaniment",
      result: "denied",
    });
    expect(malformedDenial?.resourceId).toBeUndefined();
  });

  test("registra cambios, exportaciones, eliminaciones y rechazos de acciones sin copiar contenido sensible", async () => {
    const t = convexTest(schema, modules);
    const users = await seedUsers(t);
    const asAdmin = t.withIdentity(ADMIN_IDENTITY);
    const asPro = t.withIdentity(PROFESSIONAL_IDENTITY);
    const asStudent = t.withIdentity(STUDENT_IDENTITY);

    // 1. Flujo de solicitud -> acompañamiento -> seguimiento -> cambio de estado
    const createdReq = await asStudent.action(
      api.presentation.requests.createRequest,
      fictitiousRequestSubmission("necesidad-confidencial-176"),
    );
    await asPro.action(api.presentation.requests.takeRequest, { requestId: createdReq._id });
    await asPro.action(api.presentation.requests.requestAdditionalInformation, {
      requestId: createdReq._id,
      reason: "motivo-privado-176",
    });
    await asStudent.action(api.presentation.requests.respondToInformationRequest, {
      requestId: createdReq._id,
      response: "respuesta-sensible-176",
    });
    const accepted = await asPro.action(api.presentation.requests.acceptRequest, {
      requestId: createdReq._id,
      objective: "objetivo-clinico-176",
    });
    await asStudent.action(api.presentation.accompaniments.updateAccompanimentNeeds, {
      accompanimentId: accepted._id,
      accessNeeds: "necesidad-confidencial-176",
    });

    const completedAppointmentId = await t.run(async (ctx) => {
      return await ctx.db.insert("appointments", {
        accompanimentId: accepted._id as Id<"accompaniments">,
        studentId: users.studentId,
        professionalId: users.professionalId,
        modality: "online",
        startsAt: Date.now() - 3_600_000,
        endsAt: Date.now() - 1_800_000,
        status: "completed",
        createdAt: Date.now() - 7_200_000,
      });
    });

    await asPro.action(api.presentation.follow_up.saveFollowUpRecord, {
      appointmentId: completedAppointmentId,
      agreements: [{ description: "acuerdo-confidencial-176" }],
      tasks: [
        {
          description: "tarea-confidencial-176",
          responsible: "professional",
          status: "pending",
        },
      ],
      nextSteps: "siguiente-paso-privado-176",
      internalNote: "nota-clinica-interna-176",
      version: FOLLOW_UP_CONTRACT_VERSION,
    });

    // 2. Exportación de reportes y actualización de umbral (TI2-175)
    await asAdmin.action(api.presentation.reports.exportAggregateReport, {
      from: "2026-10-01",
      to: "2026-10-31",
      modality: "all",
      format: "csv",
    });
    await asAdmin.action(api.presentation.reports.updateMinimumGroupSize, {
      minimumGroupSize: 6,
    });

    // 3. Privacidad y exportación/descarga de datos personales (TI2-167 / TI2-173)
    const privacyReq = await asStudent.action(api.presentation.privacy.submitPrivacyRequest, {
      kind: "access",
      version: PRIVACY_REQUEST_CONTRACT_VERSION,
    });
    await asAdmin.action(api.presentation.privacy.startPrivacyRequestReview, {
      requestId: privacyReq.id,
      version: PRIVACY_REQUEST_CONTRACT_VERSION,
    });
    const personalExport = await asStudent.action(api.presentation.privacy.exportPersonalData, {});
    await asStudent.action(api.presentation.privacy.downloadPersonalData, {
      exportId: personalExport.exportId,
    });

    // 4. Espacios (cambios)
    const space = await asAdmin.action(api.presentation.spaces.createSpace, {
      campus: "Campus San Juan Pablo II",
      building: "Edificio A",
      floor: "1",
      room: "101",
      accessConditions: "Acceso con rampa y puerta ancha",
      arrivalInstructions: "Ingresar por hall principal",
      version: SPACE_CATALOG_CONTRACT_VERSION,
    });
    await asAdmin.action(api.presentation.spaces.setSpaceActive, {
      spaceId: space.space.id,
      isActive: false,
      version: SPACE_CATALOG_CONTRACT_VERSION,
    });

    // 5. Eliminaciones: excepción de disponibilidad y suscripción push
    const exception = await asPro.action(api.presentation.availability.publishException, {
      date: "2026-12-15",
      kind: "cancelled",
      version: AVAILABILITY_CONTRACT_VERSION,
    });
    await asPro.action(api.presentation.availability.removeException, {
      exceptionId: exception.exceptionId,
      version: AVAILABILITY_CONTRACT_VERSION,
    });
    await asStudent.action(api.presentation.notifications.activatePushSubscription, {
      endpoint: "https://fcm.googleapis.com/fcm/send/secret-endpoint-176",
      p256dh: "clave-publica-ficticia-1234567890",
      auth: "secreto-auth-ficticio",
    });
    await asStudent.action(api.presentation.notifications.deactivatePushSubscription, {
      endpoint: "https://fcm.googleapis.com/fcm/send/secret-endpoint-176",
    });

    // 6. Rechazos en acciones públicas (calendario)
    await expect(
      asAdmin.action(api.presentation.appointments.addAppointmentToGoogleCalendar, {
        appointmentId: completedAppointmentId,
      }),
    ).rejects.toThrow("No autorizado");
    await expect(
      asAdmin.action(api.presentation.calendar.disconnectCalendarLink, {}),
    ).rejects.toThrow("No autorizado");
    await expect(t.action(api.presentation.calendar.disconnectCalendarLink, {})).rejects.toThrow(
      "No autorizado",
    );

    const rows = await readAllAuditRows(t);
    const actions = rows.map((row) => row.action);
    expect(actions).toEqual(
      expect.arrayContaining([
        "request:created",
        "request:taken",
        "request:info_requested",
        "request:info_responded",
        "request:accepted",
        "accompaniment:needs_updated",
        "follow_up:saved",
        "report:exported",
        "report:threshold_updated",
        "privacy_request:submitted",
        "privacy_request:review_started",
        "personal_data:exported",
        "personal_data:downloaded",
        "space:created",
        "space:status_changed",
        "availability:exception_created",
        "availability:exception_deleted",
        "push_subscription:activated",
        "push_subscription:deleted",
        "calendar:exported",
        "calendar:disconnected",
      ]),
    );

    // Verifica resultado `deleted` en eliminaciones.
    expect(rows.find((row) => row.action === "availability:exception_deleted")).toMatchObject({
      resourceType: "availability",
      resourceId: exception.exceptionId,
      result: "deleted",
    });
    expect(rows.find((row) => row.action === "push_subscription:deleted")).toMatchObject({
      resourceType: "push_subscription",
      result: "deleted",
    });

    // Verifica resultado `denied` en rechazos de acciones de calendario.
    const calendarDenials = rows.filter(
      (row) =>
        (row.action === "calendar:exported" || row.action === "calendar:disconnected") &&
        row.result === "denied",
    );
    expect(calendarDenials).toHaveLength(3);

    // Ningún contenido sensible, correo, nombre ni endpoint push pasó al registro.
    const serialized = JSON.stringify(rows);
    for (const sentinel of SENSITIVE_SENTINELS) {
      expect(serialized).not.toContain(sentinel);
    }
  });

  test("persiste rechazos (denied) en exportaciones, eliminaciones y cambios cuando un rol no autorizado los intenta", async () => {
    const t = convexTest(schema, modules);
    const users = await seedUsers(t);
    const asStudent = t.withIdentity(STUDENT_IDENTITY);
    const asPro = t.withIdentity(PROFESSIONAL_IDENTITY);

    const otherStudentIdentity = {
      subject: "sub-other-student-176",
      issuer: "https://accounts.google.com",
      email: "otro.estudiante.auditoria@alu.uct.cl",
      name: "Otro Estudiante Auditoría",
      tokenIdentifier: "https://accounts.google.com|sub-other-student-176",
    };
    await t.run(async (ctx) => {
      await ctx.db.insert("users", {
        tokenIdentifier: otherStudentIdentity.tokenIdentifier,
        email: otherStudentIdentity.email,
        fullName: otherStudentIdentity.name,
        role: "student",
        institutionalStatus: "enabled",
        accountStatus: "active",
      });
    });

    const otherExport = await t
      .withIdentity(otherStudentIdentity)
      .action(api.presentation.privacy.exportPersonalData, {});

    const proException = await asPro.action(api.presentation.availability.publishException, {
      date: "2026-12-20",
      kind: "cancelled",
      version: AVAILABILITY_CONTRACT_VERSION,
    });

    // Estudiante intenta exportar reportes, descargar exportación ajena, eliminar excepción,
    // crear espacio, actualizar umbral y guardar seguimiento -> todo rechaza y persiste `denied`.
    await expect(
      asStudent.action(api.presentation.reports.exportAggregateReport, {
        from: "2026-10-01",
        to: "2026-10-31",
        modality: "all",
        format: "csv",
      }),
    ).rejects.toThrow("No autorizado");

    await expect(
      asStudent.action(api.presentation.privacy.downloadPersonalData, {
        exportId: otherExport.exportId,
      }),
    ).rejects.toThrow("No autorizado");

    await expect(
      asStudent.action(api.presentation.availability.removeException, {
        exceptionId: proException.exceptionId,
        version: AVAILABILITY_CONTRACT_VERSION,
      }),
    ).rejects.toThrow("No autorizado");

    await expect(
      asStudent.action(api.presentation.spaces.createSpace, {
        campus: "Campus San Juan Pablo II",
        building: "Edificio B",
        floor: "2",
        room: "204",
        accessConditions: "Ascensor disponible",
        arrivalInstructions: "Subir al segundo piso",
        version: SPACE_CATALOG_CONTRACT_VERSION,
      }),
    ).rejects.toThrow("No autorizado");

    await expect(
      asStudent.action(api.presentation.reports.updateMinimumGroupSize, {
        minimumGroupSize: 7,
      }),
    ).rejects.toThrow("No autorizado");

    await expect(
      asStudent.action(api.presentation.follow_up.saveFollowUpRecord, {
        appointmentId: "inexistente-176",
        agreements: [{ description: "acuerdo-confidencial-176" }],
        tasks: [],
        nextSteps: "siguiente-paso-privado-176",
        internalNote: "nota-clinica-interna-176",
        version: FOLLOW_UP_CONTRACT_VERSION,
      }),
    ).rejects.toThrow("No autorizado");

    // Llamada sin sesión a eliminación de suscripción push -> rechaza y persiste `denied`.
    await expect(
      t.action(api.presentation.notifications.deactivatePushSubscription, {
        endpoint: "https://fcm.googleapis.com/fcm/send/secret-endpoint-176",
      }),
    ).rejects.toThrow("No autorizado");

    const rows = await readAllAuditRows(t);
    const studentDenials = rows.filter(
      (row) => row.result === "denied" && row.actorRole === "student",
    );
    expect(studentDenials.map((row) => row.action)).toEqual(
      expect.arrayContaining([
        "report:exported",
        "personal_data:downloaded",
        "availability:exception_deleted",
        "space:created",
        "report:threshold_updated",
        "follow_up:saved",
      ]),
    );
    for (const denial of studentDenials) {
      expect(denial.actorId).toBe(users.studentId);
    }

    expect(
      rows.find(
        (row) =>
          row.action === "push_subscription:deleted" &&
          row.result === "denied" &&
          row.actorRole === "anonymous",
      ),
    ).toBeDefined();

    const serialized = JSON.stringify(rows);
    for (const sentinel of SENSITIVE_SENTINELS) {
      expect(serialized).not.toContain(sentinel);
    }
  });

  test("audita en servidor los accesos permitidos y rechazados al leer notas internas y acceso en línea", async () => {
    const t = convexTest(schema, modules);
    const users = await seedUsers(t);
    const asPro = t.withIdentity(PROFESSIONAL_IDENTITY);
    const asOtherPro = t.withIdentity(OTHER_PROFESSIONAL_IDENTITY);
    const asStudent = t.withIdentity(STUDENT_IDENTITY);
    const asIntern = t.withIdentity(INTERN_IDENTITY);
    const asAdmin = t.withIdentity(ADMIN_IDENTITY);

    const seeded = await t.run(async (ctx) => {
      const accompanimentId = await ctx.db.insert("accompaniments", {
        studentId: users.studentId,
        objective: "objetivo-clinico-176",
        accessNeeds: "necesidad-confidencial-176",
        status: "active",
      });
      await ctx.db.insert("accompanimentAssignments", {
        accompanimentId,
        userId: users.professionalId,
        assignedRole: "professional",
        status: "active",
      });
      await ctx.db.insert("accompanimentAssignments", {
        accompanimentId,
        userId: users.internId,
        assignedRole: "intern",
        status: "active",
      });
      await ctx.db.insert("followUpNotes", {
        accompanimentId,
        authorId: users.professionalId,
        body: "nota-clinica-interna-176",
      });
      const appointmentId = await ctx.db.insert("appointments", {
        accompanimentId,
        studentId: users.studentId,
        professionalId: users.professionalId,
        modality: "online",
        privateAccessReference: "https://meet.google.com/abc-defg-hij",
        startsAt: Date.now() + 3_600_000,
        endsAt: Date.now() + 5_400_000,
        status: "scheduled",
        createdAt: Date.now() - 8_000,
      });
      return { accompanimentId, appointmentId };
    });

    // Profesional asignado lee notas internas -> éxito + auditoría `allowed`.
    const notesPage = await asPro.action(api.presentation.accompaniments.getInternalNotes, {
      accompanimentId: seeded.accompanimentId,
      paginationOpts: { numItems: 10, cursor: null },
    });
    expect(notesPage.page).toHaveLength(1);

    // Profesional no asignado, Estudiante, Practicante y Administrador -> rechazo + auditoría `denied`.
    for (const caller of [asOtherPro, asStudent, asIntern, asAdmin]) {
      await expect(
        caller.action(api.presentation.accompaniments.getInternalNotes, {
          accompanimentId: seeded.accompanimentId,
          paginationOpts: { numItems: 10, cursor: null },
        }),
      ).rejects.toThrow("No autorizado");
    }

    // Participantes leen acceso en línea -> éxito + auditoría `allowed`; terceros -> rechazo + `denied`.
    expect(
      await asStudent.action(api.presentation.appointments.getOnlineAccess, {
        appointmentId: seeded.appointmentId,
        version: "v1",
      }),
    ).toEqual({
      status: "available",
      link: "https://meet.google.com/abc-defg-hij",
      version: "v1",
    });
    await expect(
      asOtherPro.action(api.presentation.appointments.getOnlineAccess, {
        appointmentId: seeded.appointmentId,
        version: "v1",
      }),
    ).rejects.toThrow("No autorizado");

    // El Administrador consulta la bitácora y ve tanto los accesos permitidos como los rechazos.
    const auditPage = await asAdmin.action(api.presentation.audit.listAuditEvents, {
      limit: 20,
      version: AUDIT_CONTRACT_VERSION,
    });
    expect(auditPage.items).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          action: "internal_note:read",
          actorId: users.professionalId,
          actorRole: "professional",
          resourceType: "internal_note",
          resourceId: seeded.accompanimentId,
          result: "allowed",
        }),
        expect.objectContaining({
          action: "internal_note:read",
          actorId: users.otherProfessionalId,
          actorRole: "professional",
          resourceType: "internal_note",
          result: "denied",
        }),
        expect.objectContaining({
          action: "internal_note:read",
          actorId: users.studentId,
          actorRole: "student",
          resourceType: "internal_note",
          result: "denied",
        }),
        expect.objectContaining({
          action: "appointment:online_access_read",
          actorId: users.studentId,
          actorRole: "student",
          resourceType: "appointment",
          resourceId: seeded.appointmentId,
          result: "allowed",
        }),
        expect.objectContaining({
          action: "appointment:online_access_read",
          actorId: users.otherProfessionalId,
          actorRole: "professional",
          resourceType: "appointment",
          result: "denied",
        }),
      ]),
    );

    const serialized = JSON.stringify(auditPage.items);
    for (const sentinel of SENSITIVE_SENTINELS) {
      expect(serialized).not.toContain(sentinel);
    }
    expect(serialized).not.toContain("meet.google.com");
  });

  test("persiste denied en las 24 escrituras convertidas a acción cuando las intenta un rol sin permiso", async () => {
    const t = convexTest(schema, modules);
    const users = await seedUsers(t);
    const asPro = t.withIdentity(PROFESSIONAL_IDENTITY);
    const asStudent = t.withIdentity(STUDENT_IDENTITY);
    const asIntern = t.withIdentity(INTERN_IDENTITY);

    // Fixtures reales: solicitud aceptada (acompañamiento), espacio con bloque y atención vigente.
    const created = await asStudent.action(
      api.presentation.requests.createRequest,
      fictitiousRequestSubmission("necesidad neutra de auditoría"),
    );
    await asPro.action(api.presentation.requests.takeRequest, { requestId: created._id });
    const accepted = await asPro.action(api.presentation.requests.acceptRequest, {
      requestId: created._id,
      objective: "objetivo neutro de auditoría",
    });
    const space = await t.withIdentity(ADMIN_IDENTITY).action(api.presentation.spaces.createSpace, {
      campus: "Campus neutro",
      building: "Edificio neutro",
      floor: "1",
      room: "101",
      accessConditions: "Acceso neutro",
      arrivalInstructions: "Instrucción neutra",
      version: SPACE_CATALOG_CONTRACT_VERSION,
    });
    const block = await asPro.action(api.presentation.availability.publishBlock, {
      weekday: 2,
      startMinute: 600,
      endMinute: 660,
      slotMinutes: 30,
      modality: "inPerson",
      spaceId: space.space.id,
      version: AVAILABILITY_CONTRACT_VERSION,
    });
    const appointmentId = await t.run(async (ctx) =>
      ctx.db.insert("appointments", {
        accompanimentId: accepted._id,
        studentId: users.studentId,
        professionalId: users.professionalId,
        modality: "online",
        startsAt: Date.now() + 3_600_000,
        endsAt: Date.now() + 7_200_000,
        status: "scheduled",
        createdAt: Date.now(),
      }),
    );

    const denied = async (attempt: Promise<unknown>) => {
      await expect(attempt).rejects.toThrow("No autorizado");
    };

    // Cuentas: el Estudiante no habilita.
    await denied(
      asStudent.action(api.presentation.accounts.enableIntern, { userId: users.internId }),
    );
    await denied(
      asStudent.action(api.presentation.accounts.enableTestProfessional, {
        userId: users.internId,
      }),
    );

    // Solicitudes: el Estudiante no opera tomas ni registra por canal oficial.
    await denied(
      asStudent.action(api.presentation.requests.releaseRequest, { requestId: created._id }),
    );
    await denied(
      asStudent.action(api.presentation.requests.closeRequestWithoutAccompaniment, {
        requestId: created._id,
        reason: "razón neutra de auditoría",
      }),
    );
    await denied(
      asStudent.action(api.presentation.requests.registerOfficialRequest, {
        studentEmail: STUDENT_IDENTITY.email,
        ...fictitiousRequestSubmission("necesidad neutra de auditoría"),
      }),
    );
    await denied(
      asStudent.action(api.presentation.requests.recordReferralContact, { requestId: created._id }),
    );
    await denied(
      asStudent.action(api.presentation.requests.recordReferralAcceptance, {
        requestId: created._id,
      }),
    );
    await denied(
      asStudent.action(api.presentation.requests.referRequest, {
        requestId: created._id,
        destinationUnit: "Unidad neutra",
        reason: "razón neutra de auditoría",
      }),
    );

    // Acompañamientos: el Estudiante no gestiona accesos ni estados; el Practicante no escribe necesidades.
    const assignment = {
      accompanimentId: accepted._id,
      userId: users.internId,
      assignedRole: "intern" as const,
    };
    await denied(
      asStudent.action(api.presentation.accompaniments.assignAccompanimentAccess, assignment),
    );
    await denied(
      asStudent.action(api.presentation.accompaniments.updateAccompanimentAccess, assignment),
    );
    await denied(
      asStudent.action(api.presentation.accompaniments.revokeAccompanimentAccess, assignment),
    );
    await denied(
      asStudent.action(api.presentation.accompaniments.pauseAccompaniment, {
        accompanimentId: accepted._id,
      }),
    );
    await denied(
      asStudent.action(api.presentation.accompaniments.reactivateAccompaniment, {
        accompanimentId: accepted._id,
      }),
    );
    await denied(
      asStudent.action(api.presentation.accompaniments.closeAccompaniment, {
        accompanimentId: accepted._id,
      }),
    );
    await denied(
      asIntern.action(api.presentation.accompaniments.updateAccompanimentNeeds, {
        accompanimentId: accepted._id,
        accessNeeds: "necesidad neutra de auditoría",
      }),
    );

    // Disponibilidad: el Estudiante no publica ni cambia bloques o excepciones.
    const window = {
      weekday: 3,
      startMinute: 600,
      endMinute: 660,
      slotMinutes: 30,
      modality: "online" as const,
      version: AVAILABILITY_CONTRACT_VERSION,
    };
    await denied(asStudent.action(api.presentation.availability.publishBlock, window));
    await denied(
      asStudent.action(api.presentation.availability.updateBlock, {
        blockId: block.blockId,
        ...window,
      }),
    );
    await denied(
      asStudent.action(api.presentation.availability.setBlockActive, {
        blockId: block.blockId,
        isActive: false,
        version: AVAILABILITY_CONTRACT_VERSION,
      }),
    );
    await denied(
      asStudent.action(api.presentation.availability.publishException, {
        date: "2026-12-22",
        kind: "cancelled",
        version: AVAILABILITY_CONTRACT_VERSION,
      }),
    );

    // Atenciones: solo el dueño justifica, solo el Profesional asignado revisa o enlaza.
    const target = { appointmentId, version: APPOINTMENT_CONTRACT_VERSION };
    await denied(
      asIntern.action(api.presentation.appointments.submitAppointmentJustification, {
        ...target,
        explanation: "explicación neutra de auditoría",
        supportingDocumentReceived: false,
      }),
    );
    await denied(
      asStudent.action(api.presentation.appointments.reviewAppointmentJustification, {
        ...target,
        review: "accepted" as const,
      }),
    );
    await denied(
      asStudent.action(api.presentation.appointments.setOnlineAccessLink, {
        ...target,
        link: "https://meet.google.com/abc-defg-hij",
      }),
    );

    // Avisos y calendario sin sesión.
    await denied(
      t.action(api.presentation.notifications.activatePushSubscription, {
        endpoint: "https://fcm.googleapis.com/fcm/send/endpoint-neutro-176",
        p256dh: "clave-neutra-176",
        auth: "secreto-neutro-176",
      }),
    );
    await denied(t.action(api.presentation.calendar.confirmCalendarLink, {}));

    const rows = await readAllAuditRows(t);
    const deniedActions = rows.filter((row) => row.result === "denied").map((row) => row.action);
    for (const action of [
      "request:released",
      "request:closed",
      "request:created",
      "request:referred",
      "assignment:granted",
      "assignment:updated",
      "assignment:revoked",
      "accompaniment:needs_updated",
      "availability:block_created",
      "availability:block_updated",
      "availability:block_status_changed",
      "availability:exception_created",
      "appointment:justification_submitted",
      "appointment:justification_reviewed",
      "appointment:online_access_updated",
      "push_subscription:activated",
      "calendar:linked",
    ]) {
      expect(deniedActions).toContain(action);
    }
    expect(deniedActions.filter((action) => action === "account:enabled")).toHaveLength(2);
    expect(deniedActions.filter((action) => action === "request:referral_updated")).toHaveLength(2);
    expect(
      deniedActions.filter((action) => action === "accompaniment:status_changed"),
    ).toHaveLength(3);

    const serialized = JSON.stringify(rows);
    for (const sentinel of SENSITIVE_SENTINELS) {
      expect(serialized).not.toContain(sentinel);
    }
  });

  test("persiste denied en las 8 acciones de solicitudes y cuentas compartidas con Mobile (TI2-190)", async () => {
    const t = convexTest(schema, modules);
    const users = await seedUsers(t);
    const asPro = t.withIdentity(PROFESSIONAL_IDENTITY);
    const asStudent = t.withIdentity(STUDENT_IDENTITY);

    const openRequest = await asStudent.action(
      api.presentation.requests.createRequest,
      fictitiousRequestSubmission("necesidad neutra de auditoría"),
    );

    const denied = async (attempt: Promise<unknown>) => {
      await expect(attempt).rejects.toThrow("No autorizado");
    };

    // Cuentas de personal: el Estudiante no habilita ni revoca.
    await denied(
      asStudent.action(api.presentation.accounts.enableAccount, {
        userId: users.professionalId,
      }),
    );
    await denied(
      asStudent.action(api.presentation.accounts.revokeAccount, {
        userId: users.professionalId,
        reason: "motivo-privado-176",
      }),
    );

    // Solicitudes del Estudiante: el Profesional no registra por esta vía, ni cancela ni responde.
    await denied(
      asPro.action(
        api.presentation.requests.createRequest,
        fictitiousRequestSubmission("necesidad-confidencial-176"),
      ),
    );
    await denied(
      asPro.action(api.presentation.requests.cancelRequest, {
        requestId: openRequest._id,
        reason: "motivo-privado-176",
      }),
    );
    await denied(
      asPro.action(api.presentation.requests.respondToInformationRequest, {
        requestId: openRequest._id,
        response: "respuesta-sensible-176",
      }),
    );

    // Solicitudes del Profesional: el Estudiante no toma, pide información ni acepta.
    await denied(
      asStudent.action(api.presentation.requests.takeRequest, { requestId: openRequest._id }),
    );
    await denied(
      asStudent.action(api.presentation.requests.requestAdditionalInformation, {
        requestId: openRequest._id,
        reason: "motivo-privado-176",
      }),
    );
    await denied(
      asStudent.action(api.presentation.requests.acceptRequest, {
        requestId: openRequest._id,
        objective: "objetivo-sensible-176",
      }),
    );

    const rows = await readAllAuditRows(t);
    const deniedRows = rows.filter((row) => row.result === "denied");
    expect(deniedRows).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          action: "account:enabled",
          actorId: users.studentId,
          actorRole: "student",
          resourceType: "account",
          result: "denied",
        }),
        expect.objectContaining({
          action: "account:revoked",
          actorId: users.studentId,
          actorRole: "student",
          resourceType: "account",
          result: "denied",
        }),
        expect.objectContaining({
          action: "request:created",
          actorId: users.professionalId,
          actorRole: "professional",
          resourceType: "request",
          result: "denied",
        }),
        expect.objectContaining({
          action: "request:cancelled",
          actorId: users.professionalId,
          actorRole: "professional",
          resourceType: "request",
          result: "denied",
        }),
        expect.objectContaining({
          action: "request:info_responded",
          actorId: users.professionalId,
          actorRole: "professional",
          resourceType: "request",
          result: "denied",
        }),
        expect.objectContaining({
          action: "request:taken",
          actorId: users.studentId,
          actorRole: "student",
          resourceType: "request",
          result: "denied",
        }),
        expect.objectContaining({
          action: "request:info_requested",
          actorId: users.studentId,
          actorRole: "student",
          resourceType: "request",
          result: "denied",
        }),
        expect.objectContaining({
          action: "request:accepted",
          actorId: users.studentId,
          actorRole: "student",
          resourceType: "request",
          result: "denied",
        }),
      ]),
    );

    const serialized = JSON.stringify(rows);
    for (const sentinel of SENSITIVE_SENTINELS) {
      expect(serialized).not.toContain(sentinel);
    }
    expect(serialized).not.toContain("objetivo-sensible-176");
  });

  test("conserva una sola tabla de auditoría y ninguna función modifica o borra registros", () => {
    const auditTables = Object.keys(schema.tables).filter((name) => /audit/i.test(name));
    expect(auditTables).toEqual(["appointmentAuditEvents"]);

    const auditSources = import.meta.glob(
      [
        "../presentation/audit.ts",
        "../operations/audit.ts",
        "../infrastructure/audit/repository.ts",
        "../application/audit/*.ts",
      ],
      { query: "?raw", import: "default", eager: true },
    ) as Record<string, string>;

    const productionSources = Object.entries(auditSources).filter(
      ([path]) => !path.endsWith(".test.ts"),
    );
    expect(productionSources.length).toBeGreaterThanOrEqual(5);

    for (const [, source] of productionSources) {
      expect(source).not.toMatch(/ctx\.db\.(patch|replace|delete)\s*\(/);
    }

    const applicationSources = productionSources.filter(([path]) =>
      path.includes("/application/audit/"),
    );
    expect(applicationSources.length).toBeGreaterThanOrEqual(3);
    for (const [, source] of applicationSources) {
      expect(source).not.toMatch(/from\s+["'][^"']*infrastructure\//);
    }

    const presentationSource = auditSources["../presentation/audit.ts"];
    expect(presentationSource).toBeDefined();
    expect(presentationSource).not.toMatch(/\bmutation\s*\(/);
  });
});
