import { describe, expect, test } from "vitest";
import { registerRequest, type RegisterRequestDeps } from "./commands";
import type { StoredRequestRow } from "./ports";

/*
 * TI2-181: el registro de la solicitud con dobles en memoria, sin Convex.
 * El doble guarda las filas registradas, así cada rechazo comprueba también
 * que no se escribió ninguna.
 */

const NOW = 1_700_000_000_000;
const STUDENT = "est-ficticio";

function memoryDeps() {
  const rows: StoredRequestRow<string, string>[] = [];
  const writes: string[] = [];
  const insert = (studentId: string, accessNeeds: string) => {
    const _id = `sol-${rows.length + 1}`;
    rows.push({ _id, studentId, status: "received", accessNeeds, createdAt: 1 });
    return _id;
  };
  const deps: RegisterRequestDeps<string, string> = {
    students: {
      findActiveStudent: async (tokenIdentifier) =>
        tokenIdentifier === STUDENT ? { _id: STUDENT } : null,
    },
    requests: {
      getRequest: async (requestId) => rows.find((row) => row._id === requestId) ?? null,
      registerComplete: async (studentId, submission, receivedAt) => {
        writes.push(`complete ${studentId} ${receivedAt}`);
        return insert(studentId, submission.otherAccessNeed ?? "");
      },
    },
    notifications: {
      record: async (events) => {
        for (const event of events) writes.push(`notice ${event.kind} ${event.recipientId}`);
      },
    },
    now: () => NOW,
  };
  return { deps, writes };
}

function register(
  deps: RegisterRequestDeps<string, string>,
  submission: Record<string, unknown>,
  tokenIdentifier: string | null = STUDENT,
) {
  return registerRequest(deps, { tokenIdentifier, submission });
}

/** Envío completo y ficticio con ese texto como única necesidad de acceso. */
function submissionWith(otherAccessNeed: string) {
  return {
    needSummary: "Necesidad ficticia",
    expectedOutcome: "Resultado ficticio",
    accessNeeds: [],
    otherAccessNeed,
    modalityPreference: "online",
    generalAvailability: { preferredWeekdays: [1] },
    preferredAccessibleInformationChannel: "Correo",
  };
}

const UNAUTHORIZED = {
  status: "error",
  error: { code: "unauthorized", message: "No autorizado" },
};

describe("registerRequest con puertos (TI2-181)", () => {
  test("la forma completa guarda la solicitud y la devuelve leída de vuelta", async () => {
    const { deps, writes } = memoryDeps();
    expect(await register(deps, submissionWith("Texto ficticio"))).toEqual({
      status: "ok",
      data: {
        _id: "sol-1",
        studentId: STUDENT,
        status: "received",
        accessNeeds: "Texto ficticio",
        createdAt: 1,
      },
    });
    expect(writes).toEqual([`complete ${STUDENT} ${NOW}`, `notice request_received ${STUDENT}`]);
  });

  test.each([
    ["sin sesión", null],
    ["sin rol Estudiante vigente", "pro-1"],
  ])("%s responde unauthorized aunque el texto falle, sin escribir", async (_, token) => {
    const { deps, writes } = memoryDeps();
    expect(await register(deps, submissionWith(" "), token)).toEqual(UNAUTHORIZED);
    expect(await register(deps, { needSummary: "" }, token)).toEqual(UNAUTHORIZED);
    expect(writes).toEqual([]);
  });

  test("las necesidades vacías o sobre el tope responden con los códigos access_needs_*", async () => {
    const { deps, writes } = memoryDeps();
    expect(await register(deps, submissionWith(" "))).toMatchObject({
      status: "error",
      error: { code: "access_needs_empty" },
    });
    expect(await register(deps, submissionWith("a".repeat(2001)))).toMatchObject({
      status: "error",
      error: { code: "access_needs_too_long" },
    });
    expect(writes).toEqual([]);
  });

  test("la forma completa con campos faltantes responde request_fields_invalid sin escribir", async () => {
    const { deps, writes } = memoryDeps();
    const result = await register(deps, { needSummary: "" });
    expect(result).toMatchObject({ status: "error", error: { code: "request_fields_invalid" } });
    expect(writes).toEqual([]);
  });
});
