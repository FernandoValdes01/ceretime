// @vitest-environment jsdom
import { renderHook } from "@testing-library/react";
import { getFunctionName, type FunctionReference } from "convex/server";
import { ConvexError } from "convex/values";
import { afterEach, describe, expect, test, vi } from "vitest";
import type { Id } from "../../../../../convex/_generated/dataModel";
import { toStoredAccessNeeds } from "../../../../../convex/domain/index.ts";
import {
  createOwnRequestSubmitter,
  toSubmitFailure,
  useSubmitOwnRequest,
  type OwnRequestSubmission,
  type OwnRequestSubmitterDeps,
} from "./student-request-form-data.ts";

let mockedAction: (
  args: OwnRequestSubmission,
) => Promise<{ readonly _id: Id<"requests"> }> = async () => ({ _id: "req-1" as Id<"requests"> });
let mockedQuery: (
  ref: FunctionReference<"query">,
  args: Record<string, unknown>,
) => Promise<unknown> = async () => ({ page: [], isDone: true, continueCursor: "" });

vi.mock("convex/react", () => ({
  useAction: () => (args: OwnRequestSubmission) => mockedAction(args),
  useConvex: () => ({
    query: (ref: FunctionReference<"query">, args: Record<string, unknown>) =>
      mockedQuery(ref, args),
  }),
}));

afterEach(() => {
  mockedAction = async () => ({ _id: "req-1" as Id<"requests"> });
  mockedQuery = async () => ({ page: [], isDone: true, continueCursor: "" });
});

const SUBMISSION: OwnRequestSubmission = {
  needSummary: "Necesito apoyo para seguir las clases",
  expectedOutcome: "Contar con transcripción oportuna",
  accessNeeds: [{ id: "written-communication", label: "Comunicación escrita" }],
  otherAccessNeed: "Apoyo ficticio adicional",
  modalityPreference: "online",
  generalAvailability: {
    preferredWeekdays: [2, 4],
    preferredTimeRange: { from: "09:00", to: "12:00" },
  },
  preferredAccessibleInformationChannel: "Correo institucional",
};

type StoredRow = {
  readonly _id: Id<"requests">;
  readonly studentId: Id<"users">;
  readonly status: "received" | "under_review";
  readonly accessNeeds: string;
  readonly createdAt: number;
  readonly needSummary: string;
  readonly expectedOutcome: string;
  readonly modalityPreference: "inPerson" | "online";
  readonly generalAvailability: {
    preferredWeekdays: number[];
    preferredTimeRange?: { from: string; to: string };
  };
  readonly preferredAccessibleInformationChannel: string;
  readonly provenanceChannel: "student" | "official_channel";
};

function storedRowFrom(id: string, submission: OwnRequestSubmission): StoredRow {
  const storedNeeds = toStoredAccessNeeds(submission.accessNeeds, submission.otherAccessNeed);
  if (storedNeeds.status === "error") {
    throw new Error(storedNeeds.error.message);
  }
  return {
    _id: id as Id<"requests">,
    studentId: "stu-1" as Id<"users">,
    status: "received",
    accessNeeds: storedNeeds.data.accessNeeds,
    createdAt: 1700000000000,
    needSummary: submission.needSummary.trim(),
    expectedOutcome: submission.expectedOutcome.trim(),
    modalityPreference: submission.modalityPreference,
    generalAvailability: {
      preferredWeekdays: [...submission.generalAvailability.preferredWeekdays],
      ...(submission.generalAvailability.preferredTimeRange === undefined
        ? {}
        : { preferredTimeRange: { ...submission.generalAvailability.preferredTimeRange } }),
    },
    preferredAccessibleInformationChannel: submission.preferredAccessibleInformationChannel.trim(),
    provenanceChannel: "student",
  };
}

function createFakeStore(initialRows: readonly StoredRow[] = []) {
  const rows: StoredRow[] = [...initialRows];
  let sequence = rows.length;
  let dropAfterInsertOnNextCreate = false;
  let failBeforeInsertOnNextCreate = false;
  let failNextList = false;
  let createCalls = 0;

  const deps: OwnRequestSubmitterDeps = {
    createRequest: async (submission) => {
      createCalls += 1;
      if (failBeforeInsertOnNextCreate) {
        failBeforeInsertOnNextCreate = false;
        throw new Error(
          "[CONVEX A(presentation/requests:createRequest)] Connection lost while action was in flight",
        );
      }
      sequence += 1;
      const saved = storedRowFrom(`req-${sequence}`, submission);
      rows.push(saved);
      if (dropAfterInsertOnNextCreate) {
        dropAfterInsertOnNextCreate = false;
        throw new Error(
          "[CONVEX A(presentation/requests:createRequest)] Connection lost while action was in flight",
        );
      }
      return { _id: saved._id };
    },
    listOwnRequests: async () => {
      if (failNextList) {
        failNextList = false;
        throw new Error("[CONVEX Q(presentation/requests:listOwnRequests)] Connection lost");
      }
      return {
        page: rows.map(({ _id, studentId, status, accessNeeds, createdAt }) => ({
          _id,
          studentId,
          status,
          accessNeeds,
          createdAt,
        })),
        isDone: true,
        continueCursor: "",
      };
    },
    getRequest: async (requestId) => {
      const found = rows.find((row) => row._id === requestId);
      if (!found) {
        throw new ConvexError({ code: "unauthorized", message: "No autorizado" });
      }
      return { ...found };
    },
  };

  return {
    rows,
    deps,
    getCreateCalls: () => createCalls,
    dropConnectionAfterSavingNext: () => {
      dropAfterInsertOnNextCreate = true;
    },
    failBeforeSavingNext: () => {
      failBeforeInsertOnNextCreate = true;
    },
    failNextListQuery: () => {
      failNextList = true;
    },
  };
}

/** Traducción de los errores y reconciliación de reintentos de `createRequest` (TI2-149, TI2-190). */
describe("TI2-149: desenlace de un envío fallido", () => {
  test("los rechazos de los datos muestran el mensaje público del Backend", () => {
    for (const code of ["request_fields_invalid", "access_needs_empty", "access_needs_too_long"]) {
      expect(toSubmitFailure(new ConvexError({ code, message: "Mensaje público." }))).toEqual({
        status: "rejected",
        message: "Mensaje público.",
      });
    }
  });

  test("la denegación con código o con el texto anterior es la misma", () => {
    expect(
      toSubmitFailure(new ConvexError({ code: "unauthorized", message: "No autorizado" })),
    ).toEqual({ status: "denied" });
    expect(toSubmitFailure(new ConvexError("No autorizado"))).toEqual({ status: "denied" });
  });

  test("un fallo de red, un código desconocido o un error sin mensaje es recuperable", () => {
    expect(toSubmitFailure(new Error("[CONVEX A(...)] Server Error"))).toEqual({
      status: "failed",
    });
    expect(toSubmitFailure(new ConvexError({ code: "otro", message: "x" }))).toEqual({
      status: "failed",
    });
    expect(toSubmitFailure(new ConvexError({ code: "request_fields_invalid" }))).toEqual({
      status: "failed",
    });
    for (const code of ["no_availability", "conflict"]) {
      expect(toSubmitFailure(new ConvexError({ code, message: "x" }))).toEqual({
        status: "failed",
      });
    }
  });
});

describe("TI2-190: reconciliación ante corte en vuelo de createRequest", () => {
  test("si la conexión cae después de guardar, el reintento recupera esa solicitud y conserva una sola fila", async () => {
    const store = createFakeStore();
    store.dropConnectionAfterSavingNext();
    const submit = createOwnRequestSubmitter(store.deps);

    await expect(submit(SUBMISSION)).resolves.toEqual({ status: "failed" });
    expect(store.rows).toHaveLength(1);
    expect(store.getCreateCalls()).toBe(1);

    await expect(submit(SUBMISSION)).resolves.toEqual({
      status: "sent",
      requestId: "req-1",
    });
    expect(store.rows).toHaveLength(1);
    expect(store.getCreateCalls()).toBe(1);
  });

  test("si el corte ocurrió antes de guardar, el reintento envía de nuevo y crea una sola solicitud", async () => {
    const store = createFakeStore();
    store.failBeforeSavingNext();
    const submit = createOwnRequestSubmitter(store.deps);

    await expect(submit(SUBMISSION)).resolves.toEqual({ status: "failed" });
    expect(store.rows).toHaveLength(0);

    await expect(submit(SUBMISSION)).resolves.toEqual({
      status: "sent",
      requestId: "req-1",
    });
    expect(store.rows).toHaveLength(1);
    expect(store.getCreateCalls()).toBe(2);
  });

  test("una solicitud idéntica anterior al intento no impide crear la nueva cuando el primer envío no llegó a guardar", async () => {
    const previous = storedRowFrom("req-previa", SUBMISSION);
    const store = createFakeStore([previous]);
    store.failBeforeSavingNext();
    const submit = createOwnRequestSubmitter(store.deps);

    await expect(submit(SUBMISSION)).resolves.toEqual({ status: "failed" });
    expect(store.rows).toHaveLength(1);

    await expect(submit(SUBMISSION)).resolves.toEqual({
      status: "sent",
      requestId: "req-2",
    });
    expect(store.rows).toHaveLength(2);
  });

  test("si la consulta de reconciliación falla al reintentar, no reenvía a ciegas y conserva una sola solicitud", async () => {
    const store = createFakeStore();
    store.dropConnectionAfterSavingNext();
    const submit = createOwnRequestSubmitter(store.deps);

    await expect(submit(SUBMISSION)).resolves.toEqual({ status: "failed" });
    expect(store.rows).toHaveLength(1);

    store.failNextListQuery();
    await expect(submit(SUBMISSION)).resolves.toEqual({ status: "failed" });
    expect(store.rows).toHaveLength(1);
    expect(store.getCreateCalls()).toBe(1);

    await expect(submit(SUBMISSION)).resolves.toEqual({
      status: "sent",
      requestId: "req-1",
    });
    expect(store.rows).toHaveLength(1);
    expect(store.getCreateCalls()).toBe(1);
  });

  test("ante una sesión denegada ejecuta igual createRequest para que el Backend audite el rechazo", async () => {
    const deniedError = new ConvexError({ code: "unauthorized", message: "No autorizado" });
    const createRequest = vi.fn().mockRejectedValue(deniedError);
    const submit = createOwnRequestSubmitter({
      createRequest,
      listOwnRequests: vi.fn().mockRejectedValue(deniedError),
      getRequest: vi.fn().mockRejectedValue(deniedError),
    });

    await expect(submit(SUBMISSION)).resolves.toEqual({ status: "denied" });
    expect(createRequest).toHaveBeenCalledTimes(1);
  });

  test("useSubmitOwnRequest cablea listOwnRequests y getRequest y conserva una sola solicitud al reintentar", async () => {
    const store = createFakeStore();
    store.dropConnectionAfterSavingNext();
    mockedAction = (submission) =>
      store.deps.createRequest(submission) as Promise<{ readonly _id: Id<"requests"> }>;
    mockedQuery = (ref, args) => {
      const name = getFunctionName(ref);
      if (name === "presentation/requests:listOwnRequests") {
        const opts = args.paginationOpts as { cursor: string | null };
        return store.deps.listOwnRequests(opts.cursor);
      }
      if (name === "presentation/requests:getRequest") {
        return store.deps.getRequest(args.requestId as string);
      }
      throw new Error(`Query inesperada: ${name}`);
    };

    const { result } = renderHook(() => useSubmitOwnRequest());

    await expect(result.current(SUBMISSION)).resolves.toEqual({ status: "failed" });
    expect(store.rows).toHaveLength(1);

    await expect(result.current(SUBMISSION)).resolves.toEqual({
      status: "sent",
      requestId: "req-1",
    });
    expect(store.rows).toHaveLength(1);
    expect(store.getCreateCalls()).toBe(1);
  });
});
