import { describe, expect, test } from "vitest";
import { APPOINTMENT_AUDIT_ACTION_VALUES } from "../appointments/audit";
import {
  AUDIT_ACTION_VALUES,
  AUDIT_ACTOR_ROLE_VALUES,
  AUDIT_CATEGORY_VALUES,
  AUDIT_MAX_PERIOD_DAYS,
  AUDIT_PAGE_LIMIT_DEFAULT,
  AUDIT_PAGE_LIMIT_MAX,
  AUDIT_RESOURCE_TYPE_VALUES,
  AUDIT_RESULT_VALUES,
  auditCategoryOf,
  auditOutcomeOf,
  isAuditAction,
  matchesAuditEntryFilters,
  sanitizeAuditResourceId,
  toAuditEvent,
  toPublicAuditLogEntry,
  validateAuditQueryFilters,
  type AuditEventInput,
} from "./audit";

const OCCURRED_AT = Date.UTC(2026, 10, 10, 14, 0, 0);

describe("modelo de dominio de auditoría extendida (TI2-176)", () => {
  test("conserva las cuatro acciones de TI2-128 sin crear una lista paralela ni admitir 'deleted' suelto", () => {
    for (const legacyAction of APPOINTMENT_AUDIT_ACTION_VALUES) {
      expect(AUDIT_ACTION_VALUES).toContain(legacyAction);
      expect(isAuditAction(legacyAction)).toBe(true);
    }
    expect(isAuditAction("deleted")).toBe(false);
    expect(AUDIT_ACTOR_ROLE_VALUES).toEqual([
      "student",
      "professional",
      "intern",
      "admin",
      "anonymous",
    ]);
    expect(AUDIT_CATEGORY_VALUES).toEqual(["access", "change", "export", "deletion", "rejection"]);
    expect(AUDIT_RESOURCE_TYPE_VALUES).toContain("audit_log");
    expect(AUDIT_RESULT_VALUES).toContain("denied");
  });

  test("toAuditEvent conserva solo metadatos acotados y descarta contenido sensible extra", () => {
    const withSensitiveExtras = {
      action: "follow_up:saved",
      actorId: " user-pro-1 ",
      actorRole: "professional",
      resourceType: "follow_up",
      resourceId: " appt_123 ",
      result: "succeeded",
      occurredAt: OCCURRED_AT,
      internalNote: "Nota interna confidencial",
      accessNeeds: "Intérprete de lengua de señas",
      reason: "Motivo privado",
      email: "estudiante@alu.uct.cl",
    } as AuditEventInput;

    const event = toAuditEvent(withSensitiveExtras);
    expect(event).toEqual({
      action: "follow_up:saved",
      actorId: "user-pro-1",
      actorRole: "professional",
      resourceType: "follow_up",
      resourceId: "appt_123",
      result: "succeeded",
      occurredAt: OCCURRED_AT,
    });
    expect(JSON.stringify(event)).not.toMatch(/confidencial|lengua|privado|alu\.uct\.cl/i);
  });

  test("sanitizeAuditResourceId rechaza texto libre, correos o espacios para evitar fugas", () => {
    expect(sanitizeAuditResourceId("k17abc_123-xyz")).toBe("k17abc_123-xyz");
    expect(sanitizeAuditResourceId("diagnostico privado del estudiante")).toBeUndefined();
    expect(sanitizeAuditResourceId("correo@alu.uct.cl")).toBeUndefined();
    expect(sanitizeAuditResourceId("   ")).toBeUndefined();
    expect(sanitizeAuditResourceId("a".repeat(129))).toBeUndefined();

    const denial = toAuditEvent({
      action: "accompaniment:read",
      actorId: "user-admin-1",
      actorRole: "admin",
      resourceType: "accompaniment",
      resourceId: "Texto sensible enviado por un cliente malicioso",
      result: "denied",
      occurredAt: OCCURRED_AT,
    });
    expect(denial.resourceId).toBeUndefined();
  });

  test("rechazos anónimos no llevan actorId y actores identificados lo exigen", () => {
    const anonDenial = toAuditEvent({
      action: "audit:read",
      actorRole: "anonymous",
      resourceType: "audit_log",
      result: "denied",
      occurredAt: OCCURRED_AT,
    });
    expect(anonDenial.actorId).toBeUndefined();
    expect(anonDenial.actorRole).toBe("anonymous");

    expect(() =>
      toAuditEvent({
        action: "audit:read",
        actorRole: "student",
        resourceType: "audit_log",
        result: "denied",
        occurredAt: OCCURRED_AT,
      }),
    ).toThrow("Un actor identificado requiere su identificador de cuenta.");

    expect(() =>
      toAuditEvent({
        action: "audit:read",
        actorId: "user-1",
        actorRole: "anonymous",
        resourceType: "audit_log",
        result: "denied",
        occurredAt: OCCURRED_AT,
      }),
    ).toThrow("Un actor anónimo no puede declarar identificador de cuenta.");
  });

  test("valida coherencia entre acción y resultado y deriva categoría y desenlace", () => {
    expect(auditCategoryOf("accompaniment:read", "allowed")).toBe("access");
    expect(auditCategoryOf("accompaniment:read", "denied")).toBe("rejection");
    expect(auditCategoryOf("report:exported", "succeeded")).toBe("export");
    expect(auditCategoryOf("personal_data:downloaded", "allowed")).toBe("export");
    expect(auditCategoryOf("availability:exception_deleted", "deleted")).toBe("deletion");
    expect(auditCategoryOf("booked", "scheduled")).toBe("change");
    expect(auditOutcomeOf("scheduled")).toBe("allowed");
    expect(auditOutcomeOf("denied")).toBe("denied");

    expect(() =>
      toAuditEvent({
        action: "accompaniment:read",
        actorId: "user-1",
        actorRole: "professional",
        resourceType: "accompaniment",
        result: "deleted",
        occurredAt: OCCURRED_AT,
      }),
    ).toThrow("Una lectura auditada solo admite resultado permitido o denegado.");

    expect(() =>
      toAuditEvent({
        action: "availability:exception_deleted",
        actorId: "user-1",
        actorRole: "professional",
        resourceType: "availability",
        result: "allowed",
        occurredAt: OCCURRED_AT,
      }),
    ).toThrow("Una eliminación auditada solo admite resultado eliminado o denegado.");
  });

  test("toPublicAuditLogEntry normaliza filas heredadas de TI2-128", () => {
    const legacyProjection = toPublicAuditLogEntry(
      {
        id: "audit-legacy-1",
        action: "booked",
        actorId: "student-1",
        appointmentId: "appt-1",
        result: "scheduled",
        occurredAt: OCCURRED_AT,
      },
      "student",
    );
    expect(legacyProjection).toEqual({
      id: "audit-legacy-1",
      action: "booked",
      category: "change",
      actorId: "student-1",
      actorRole: "student",
      resourceType: "appointment",
      resourceId: "appt-1",
      result: "scheduled",
      outcome: "allowed",
      occurredAt: OCCURRED_AT,
    });
    expect(
      matchesAuditEntryFilters(legacyProjection, {
        category: "change",
        resourceType: "appointment",
        outcome: "allowed",
        actorRole: "student",
      }),
    ).toBe(true);
    expect(matchesAuditEntryFilters(legacyProjection, { outcome: "denied" })).toBe(false);
  });

  test("validateAuditQueryFilters valida fechas, rango, literales y límite de página", () => {
    const defaults = validateAuditQueryFilters({});
    expect(defaults).toEqual({
      ok: true,
      filters: { limit: AUDIT_PAGE_LIMIT_DEFAULT, cursor: null },
    });

    const filtered = validateAuditQueryFilters({
      from: "2026-10-01",
      to: "2026-10-31",
      category: "rejection",
      resourceType: "audit_log",
      outcome: "denied",
      actorRole: "student",
      limit: AUDIT_PAGE_LIMIT_MAX,
      cursor: "1700000000000|1700000000001|id-1",
    });
    expect(filtered.ok).toBe(true);
    expect(validateAuditQueryFilters({ cursor: "cursor-invalido" }).ok).toBe(false);

    expect(validateAuditQueryFilters({ from: "2026-02-29" }).ok).toBe(false);
    expect(validateAuditQueryFilters({ from: "2026-10-31", to: "2026-10-01" }).ok).toBe(false);
    expect(validateAuditQueryFilters({ from: "2025-01-01", to: "2026-12-31" })).toEqual({
      ok: false,
      message: `El periodo consultado no puede superar ${AUDIT_MAX_PERIOD_DAYS} días.`,
    });
    expect(validateAuditQueryFilters({ limit: 0 }).ok).toBe(false);
    expect(validateAuditQueryFilters({ limit: AUDIT_PAGE_LIMIT_MAX + 1 }).ok).toBe(false);
    expect(validateAuditQueryFilters({ action: "deleted" }).ok).toBe(false);
  });
});
