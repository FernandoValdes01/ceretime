import { describe, expect, test } from "vitest";
import {
  AUDIT_CONTRACT_VERSION,
  AUDIT_FILTERS_INVALID_ERROR_CODE,
  UNAUTHORIZED_ERROR_CODE,
  type AuditEventInput,
} from "../../domain/index";
import type {
  AuditActorProfile,
  AuditLogPage,
  AuditLogQuery,
  SensitiveAccessDecision,
} from "./ports";
import { recordOperationAudit } from "./recorder";
import {
  coordinateAuditConsultationUseCase,
  coordinateSensitiveAccessAuditUseCase,
  evaluateAuditConsultationUseCase,
} from "./use_cases";

const NOW = Date.UTC(2026, 10, 15, 15, 30, 0);

const EMPTY_PAGE: AuditLogPage = {
  items: [],
  hasMore: false,
  nextCursor: null,
  version: AUDIT_CONTRACT_VERSION,
};

function actorsDouble(profiles: Record<string, AuditActorProfile>) {
  return {
    findByTokenIdentifier: async (token: string) => profiles[token] ?? null,
  };
}

describe("casos de uso de auditoría (TI2-176)", () => {
  test("un rol sin permiso recibe rechazo y el rechazo queda registrado en una transacción propia", async () => {
    const recorded: AuditEventInput[] = [];
    const actors = actorsDouble({
      "tok|student": {
        id: "user-student-1",
        role: "student",
        institutionalStatus: "enabled",
        accountStatus: "active",
      },
      "tok|pro": {
        id: "user-pro-1",
        role: "professional",
        institutionalStatus: "enabled",
        accountStatus: "active",
      },
      "tok|intern": {
        id: "user-intern-1",
        role: "intern",
        institutionalStatus: "enabled",
        accountStatus: "active",
      },
      "tok|admin-disabled": {
        id: "user-admin-disabled",
        role: "admin",
        institutionalStatus: "disabled",
        accountStatus: "active",
      },
    });
    let queriedLog = false;
    const auditLog = {
      listAuditEvents: async () => {
        queriedLog = true;
        return EMPTY_PAGE;
      },
    };

    for (const tokenIdentifier of [
      null,
      "tok|student",
      "tok|pro",
      "tok|intern",
      "tok|admin-disabled",
    ]) {
      const result = await coordinateAuditConsultationUseCase(
        {
          evaluate: (input) =>
            evaluateAuditConsultationUseCase({ actors, auditLog, now: () => NOW }, input),
          audit: {
            recordAudit: async (event) => {
              recorded.push(event);
            },
          },
        },
        { tokenIdentifier },
      );
      expect(result).toMatchObject({
        status: "error",
        error: { code: UNAUTHORIZED_ERROR_CODE },
      });
    }

    expect(queriedLog).toBe(false);
    expect(recorded).toHaveLength(5);
    expect(recorded.map((item) => ({ role: item.actorRole, result: item.result }))).toEqual([
      { role: "anonymous", result: "denied" },
      { role: "student", result: "denied" },
      { role: "professional", result: "denied" },
      { role: "intern", result: "denied" },
      { role: "admin", result: "denied" },
    ]);
    expect(recorded[0]?.actorId).toBeUndefined();
    expect(recorded[1]?.actorId).toBe("user-student-1");
  });

  test("el Administrador vigente consulta la bitácora paginada y audita solo la apertura inicial", async () => {
    const recorded: AuditEventInput[] = [];
    const seenQueries: AuditLogQuery[] = [];
    const actors = actorsDouble({
      "tok|admin": {
        id: "user-admin-1",
        role: "admin",
        institutionalStatus: "enabled",
        accountStatus: "active",
      },
    });
    const auditLog = {
      listAuditEvents: async (query: AuditLogQuery) => {
        seenQueries.push(query);
        return EMPTY_PAGE;
      },
    };

    const first = await coordinateAuditConsultationUseCase(
      {
        evaluate: (input) =>
          evaluateAuditConsultationUseCase({ actors, auditLog, now: () => NOW }, input),
        audit: {
          recordAudit: async (event) => {
            recorded.push(event);
          },
        },
      },
      {
        tokenIdentifier: "tok|admin",
        from: "2026-10-01",
        to: "2026-10-31",
        outcome: "denied",
        limit: 10,
      },
    );
    expect(first).toEqual({ status: "ok", data: EMPTY_PAGE });
    expect(recorded).toHaveLength(1);
    expect(recorded[0]).toMatchObject({
      action: "audit:read",
      actorId: "user-admin-1",
      actorRole: "admin",
      resourceType: "audit_log",
      result: "allowed",
    });
    expect(seenQueries[0]?.startAt).toBeDefined();
    expect(seenQueries[0]?.endAt).toBeDefined();
    expect(seenQueries[0]?.outcome).toBe("denied");

    // Segunda página con cursor válido: no duplica el evento de consulta.
    const second = await coordinateAuditConsultationUseCase(
      {
        evaluate: (input) =>
          evaluateAuditConsultationUseCase({ actors, auditLog, now: () => NOW }, input),
        audit: {
          recordAudit: async (event) => {
            recorded.push(event);
          },
        },
      },
      {
        tokenIdentifier: "tok|admin",
        cursor: "1700000000000|1700000000001|row-1",
      },
    );
    expect(second.status).toBe("ok");
    expect(recorded).toHaveLength(1);
  });

  test("filtros inválidos devuelven audit_filters_invalid sin escribir auditoría", async () => {
    const recorded: AuditEventInput[] = [];
    const actors = actorsDouble({
      "tok|admin": {
        id: "user-admin-1",
        role: "admin",
        institutionalStatus: "enabled",
        accountStatus: "active",
      },
    });

    const result = await coordinateAuditConsultationUseCase(
      {
        evaluate: (input) =>
          evaluateAuditConsultationUseCase(
            {
              actors,
              auditLog: { listAuditEvents: async () => EMPTY_PAGE },
              now: () => NOW,
            },
            input,
          ),
        audit: {
          recordAudit: async (event) => {
            recorded.push(event);
          },
        },
      },
      { tokenIdentifier: "tok|admin", from: "2026-10-31", to: "2026-10-01" },
    );

    expect(result).toMatchObject({
      status: "error",
      error: { code: AUDIT_FILTERS_INVALID_ERROR_CODE },
    });
    expect(recorded).toHaveLength(0);
  });

  test("coordinateSensitiveAccessAuditUseCase registra accesos permitidos y rechazos verificados", async () => {
    const recorded: AuditEventInput[] = [];
    const run = (decision: SensitiveAccessDecision) =>
      coordinateSensitiveAccessAuditUseCase(
        {
          evaluator: { evaluate: async () => decision },
          audit: {
            recordAudit: async (event) => {
              recorded.push(event);
            },
          },
          now: () => NOW,
        },
        {
          tokenIdentifier: "tok|caller",
          target: { kind: "internal_note", accompanimentId: "acc-1" },
        },
      );

    const allowed = await run({
      allowed: true,
      action: "internal_note:read",
      actorId: "pro-1",
      actorRole: "professional",
      resourceType: "internal_note",
      resourceId: "acc-1",
    });
    expect(allowed).toEqual({ status: "ok", data: { recorded: true } });

    const denied = await run({
      allowed: false,
      action: "internal_note:read",
      actorId: "admin-1",
      actorRole: "admin",
      resourceType: "internal_note",
    });
    expect(denied).toMatchObject({
      status: "error",
      error: { code: UNAUTHORIZED_ERROR_CODE },
    });

    expect(recorded).toEqual([
      {
        action: "internal_note:read",
        actorId: "pro-1",
        actorRole: "professional",
        resourceType: "internal_note",
        resourceId: "acc-1",
        result: "allowed",
        occurredAt: NOW,
      },
      {
        action: "internal_note:read",
        actorId: "admin-1",
        actorRole: "admin",
        resourceType: "internal_note",
        result: "denied",
        occurredAt: NOW,
      },
    ]);
  });

  test("recordOperationAudit resuelve el actor desde el puerto y registra metadatos limpios", async () => {
    const recorded: AuditEventInput[] = [];
    await recordOperationAudit(
      {
        actors: actorsDouble({
          "tok|student": {
            id: "student-1",
            role: "student",
            institutionalStatus: "enabled",
            accountStatus: "active",
          },
        }),
        audit: {
          recordAudit: async (event) => {
            recorded.push(event);
          },
        },
        now: () => NOW,
      },
      {
        tokenIdentifier: "tok|student",
        action: "personal_data:exported",
        resourceType: "personal_data_export",
        resourceId: "export-1",
        result: "succeeded",
      },
    );

    expect(recorded).toEqual([
      {
        action: "personal_data:exported",
        actorId: "student-1",
        actorRole: "student",
        resourceType: "personal_data_export",
        resourceId: "export-1",
        result: "succeeded",
        occurredAt: NOW,
      },
    ]);
  });
});
