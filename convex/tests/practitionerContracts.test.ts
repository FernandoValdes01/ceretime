/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { ConvexError } from "convex/values";
import { expect, test } from "vitest";
import { api, internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { unauthorizedError } from "../domain/errors/api_error";
import schema from "../schema";
import { fictitiousRequestSubmission } from "../operations/fictitiousSubmission";

const modules = import.meta.glob("../**/*.ts");

/**
 * Cobertura integrada de Practicante, contratos públicos y ruta crítica (TI2-29).
 *
 * Cierra el Sprint 1 sobre la ruta real Solicitud → Acompañamiento → asignación:
 * el Estudiante registra, el Profesional toma y acepta (apertura única), concede
 * al Practicante habilitado y este lee solo la vista minimizada. Cada caso
 * negativo demuestra el rechazo exacto `No autorizado` y que no se filtra
 * información (ni el ID, ni el objetivo, ni la necesidad de acceso).
 *
 * Cada prueba usa identidad simulada (`withIdentity` con `tokenIdentifier`
 * explícito) y datos ficticios. La autorización se resuelve en el servidor a
 * partir de `ctx.auth.getUserIdentity()`; ningún `userId` del cliente se usa
 * como prueba. La superficie pública son solo `presentation/*`; la escritura
 * de asignaciones es la vía interna guardada (`internal.operations.assignments.*`).
 */

const ISSUER = "https://accounts.google.com";

// Exacto y no por inclusión: un mensaje que agregue el motivo debe fallar.
const DENIED = /^No autorizado$/;

function identityFor(subject: string, email: string) {
  return {
    subject,
    issuer: ISSUER,
    tokenIdentifier: `${ISSUER}|${subject}`,
    email,
    name: "Ficticio",
  };
}

function pageOpts(numItems: number, cursor: string | null = null) {
  return { numItems, cursor };
}

async function seedUser(
  t: ReturnType<typeof convexTest>,
  input: {
    subject: string;
    email: string;
    role: "student" | "professional" | "intern";
  },
) {
  const id = await t.run(async (ctx) => {
    return await ctx.db.insert("users", {
      email: input.email,
      fullName: "Ficticio",
      role: input.role,
      institutionalStatus: "enabled",
      accountStatus: "active",
      tokenIdentifier: `${ISSUER}|${input.subject}`,
    });
  });
  return id;
}

async function registerOwnRequest(
  t: ReturnType<typeof convexTest>,
  studentSubject: string,
  accessNeeds = "Necesidad de acceso ficticia",
) {
  const asStudent = t.withIdentity(identityFor(studentSubject, `${studentSubject}@alu.uct.cl`));
  return await asStudent.action(
    api.presentation.requests.createRequest,
    fictitiousRequestSubmission(accessNeeds),
  );
}

/**
 * Ruta crítica completa hasta el Practicante asignado.
 *
 * Devuelve la solicitud aceptada y el acompañamiento abierto por la vía
 * pública, con el Profesional como responsable inicial y el Practicante con
 * asignación explícita y activa. Sirve de fixture común para no dispersar la
 * evidencia entre archivos: cada prueba parte del mismo estado comprobable.
 */
async function seedCriticalPathWithIntern(t: ReturnType<typeof convexTest>, prefix: string) {
  const studentSubject = `${prefix}-est`;
  const proSubject = `${prefix}-pro`;
  const internSubject = `${prefix}-int`;
  const studentId = await seedUser(t, {
    subject: studentSubject,
    email: `${studentSubject}@alu.uct.cl`,
    role: "student",
  });
  const proId = await seedUser(t, {
    subject: proSubject,
    email: `${proSubject}@uct.cl`,
    role: "professional",
  });
  const internId = await seedUser(t, {
    subject: internSubject,
    email: `${internSubject}@alu.uct.cl`,
    role: "intern",
  });

  const created = await registerOwnRequest(t, studentSubject);
  const requestId = created._id as Id<"requests">;
  const asProfessional = t.withIdentity(identityFor(proSubject, `${proSubject}@uct.cl`));
  await asProfessional.action(api.presentation.requests.takeRequest, { requestId });
  const opened = await asProfessional.action(api.presentation.requests.acceptRequest, {
    requestId,
    objective: "Objetivo ficticio de la ruta crítica",
  });
  const accompanimentId = opened._id;

  const asPro = t.withIdentity(identityFor(proSubject, `${proSubject}@uct.cl`));
  await asPro.mutation(internal.operations.assignments.assign, {
    accompanimentId,
    userId: internId,
    assignedRole: "intern",
  });

  return {
    requestId,
    accompanimentId,
    internId,
    proId,
    proSubject,
    internSubject,
    opened,
    studentId,
  };
}

/**
 * Cuenta acompañamientos abiertos desde la solicitud con lectura acotada.
 *
 * Basta la primera fila para afirmar 0 o 1 y un duplicado se detecta como
 * distinto de lo esperado; se lee como máximo dos filas (`take(2)` en vez de
 * `collect()`). La vía guardada de producción usa el índice
 * (`findAccompanimentByRequest` en Infraestructura).
 */
async function countAccompanimentsFor(t: ReturnType<typeof convexTest>, requestId: Id<"requests">) {
  return await t.run(async (ctx) => {
    return (
      await ctx.db
        .query("accompaniments")
        .filter((q) => q.eq(q.field("requestId"), requestId))
        .take(2)
    ).length;
  });
}

/**
 * Mensaje de la denegación, o falla si la operación fue permitida. Las vías
 * internas rechazan con el texto en `error.data`; las lecturas de
 * acompañamientos, desde TI4-84, con `{ code: "unauthorized", message }`, y
 * solo esa forma exacta, sin claves de más, cuenta como su mensaje.
 */
async function denyMessage(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof ConvexError && isExactDenialData(error.data)) return error.data.message;
    return error instanceof Error ? error.message : String(error);
  }
  throw new Error("Se esperaba denegación y la operación fue permitida");
}

function isExactDenialData(data: unknown): data is { code: "unauthorized"; message: string } {
  return (
    typeof data === "object" &&
    data !== null &&
    Object.keys(data).length === 2 &&
    "code" in data &&
    data.code === "unauthorized" &&
    "message" in data &&
    typeof data.message === "string"
  );
}

/** Rechazo del contrato común: `data` lleva el código y `message` lo que llega al cliente. */
async function contractRejectionOf(
  promise: Promise<unknown>,
): Promise<{ readonly data: unknown; readonly message: string }> {
  try {
    await promise;
  } catch (error) {
    if (error instanceof ConvexError)
      return { data: error.data as unknown, message: error.message };
    throw error;
  }
  throw new Error("Se esperaba un rechazo y la operación fue permitida");
}

test("practicante asignado lee minimizado con claves exactas en la ruta crítica", async () => {
  const t = convexTest(schema, modules);
  const { accompanimentId, internSubject } = await seedCriticalPathWithIntern(t, "ti29-1");

  const asIntern = t.withIdentity(identityFor(internSubject, `${internSubject}@alu.uct.cl`));
  const list = await asIntern.query(api.presentation.accompaniments.listAssignedAccompaniments, {
    limit: 10,
  });
  expect(list.items).toHaveLength(1);
  expect(list.hasMore).toBe(false);
  expect(list.items[0]?._id).toEqual(accompanimentId);
  expect(list.items[0]?.view).toBe("minimized");
  expect(Object.keys(list.items[0] ?? {}).sort()).toEqual(["_id", "objective", "status", "view"]);

  const detail = await asIntern.query(api.presentation.accompaniments.getAccompaniment, {
    accompanimentId,
  });
  expect(detail.view).toBe("minimized");
  expect(Object.keys(detail).sort()).toEqual(["_id", "objective", "status", "view"]);
  expect(detail).toEqual({
    _id: accompanimentId,
    status: "active",
    objective: "Objetivo ficticio de la ruta crítica",
    view: "minimized",
  });
  expect(detail).not.toHaveProperty("studentId");
  expect(detail).not.toHaveProperty("accessNeeds");
});

test("acompañamiento no asignado se rechaza sin filtrar información", async () => {
  const t = convexTest(schema, modules);
  const { accompanimentId, internSubject } = await seedCriticalPathWithIntern(t, "ti29-2");

  const otherStudentId = await seedUser(t, {
    subject: "ti29-2-est-otro",
    email: "ti29-2-est-otro@alu.uct.cl",
    role: "student",
  });
  const otherId = await t.run(async (ctx) => {
    return await ctx.db.insert("accompaniments", {
      studentId: otherStudentId,
      status: "active",
      objective: "Objetivo ficticio no asignado",
      accessNeeds: "Necesidad de acceso ficticia no asignada",
    });
  });

  const asIntern = t.withIdentity(identityFor(internSubject, `${internSubject}@alu.uct.cl`));
  const list = await asIntern.query(api.presentation.accompaniments.listAssignedAccompaniments, {
    limit: 10,
  });
  expect(list.items.map((item) => item._id)).toEqual([accompanimentId]);

  const detailMessage = await denyMessage(
    asIntern.query(api.presentation.accompaniments.getAccompaniment, {
      accompanimentId: otherId,
    }),
  );
  expect(detailMessage).toMatch(DENIED);
  expect(detailMessage).not.toContain(String(otherId));
  expect(detailMessage).not.toContain("Objetivo ficticio no asignado");
  expect(detailMessage).not.toContain("Necesidad de acceso ficticia no asignada");

  const notesMessage = await denyMessage(
    asIntern.action(api.presentation.accompaniments.getInternalNotes, {
      accompanimentId: otherId,
      paginationOpts: pageOpts(10),
    }),
  );
  expect(notesMessage).toMatch(DENIED);
  expect(notesMessage).not.toContain(String(otherId));
});

test("acceso directo por ID inexistente responde idéntico sin revelar existencia", async () => {
  const t = convexTest(schema, modules);
  const { accompanimentId, internSubject, studentId } = await seedCriticalPathWithIntern(
    t,
    "ti29-3",
  );

  const missingId = await t.run(async (ctx) => {
    const id = await ctx.db.insert("accompaniments", {
      studentId,
      status: "active",
      objective: "Temporal ficticio",
      accessNeeds: "Temporal ficticio",
    });
    await ctx.db.delete(id);
    return id;
  });

  const asIntern = t.withIdentity(identityFor(internSubject, `${internSubject}@alu.uct.cl`));
  const missingMessage = await denyMessage(
    asIntern.query(api.presentation.accompaniments.getAccompaniment, {
      accompanimentId: missingId,
    }),
  );
  expect(missingMessage).toMatch(DENIED);
  expect(missingMessage).not.toContain(String(missingId));
  expect(missingMessage).not.toContain("Temporal ficticio");

  const assigned = await asIntern.query(api.presentation.accompaniments.getAccompaniment, {
    accompanimentId,
  });
  expect(assigned.view).toBe("minimized");
});

test("modificación y autoasignación del practicante se rechazan", async () => {
  const t = convexTest(schema, modules);
  const { accompanimentId, internId, internSubject } = await seedCriticalPathWithIntern(
    t,
    "ti29-4",
  );
  const otherInternId = await seedUser(t, {
    subject: "ti29-4-int-otro",
    email: "ti29-4-int-otro@alu.uct.cl",
    role: "intern",
  });

  const asIntern = t.withIdentity(identityFor(internSubject, `${internSubject}@alu.uct.cl`));
  await expect(
    asIntern.mutation(internal.operations.assignments.assign, {
      accompanimentId,
      userId: internId,
      assignedRole: "intern",
    }),
  ).rejects.toThrow(DENIED);
  await expect(
    asIntern.mutation(internal.operations.assignments.assign, {
      accompanimentId,
      userId: otherInternId,
      assignedRole: "intern",
    }),
  ).rejects.toThrow(DENIED);
  await expect(
    asIntern.mutation(internal.operations.assignments.revoke, {
      accompanimentId,
      userId: internId,
      assignedRole: "intern",
    }),
  ).rejects.toThrow(DENIED);

  expect(
    await denyMessage(
      asIntern.query(api.presentation.accompaniments.listOwnedAccompaniments, {
        paginationOpts: pageOpts(10),
      }),
    ),
  ).toMatch(DENIED);
  expect(
    await denyMessage(
      asIntern.action(api.presentation.accompaniments.getInternalNotes, {
        accompanimentId,
        paginationOpts: pageOpts(10),
      }),
    ),
  ).toMatch(DENIED);
});

test("revocación inmediata cierra lectura y listado sin filtrar", async () => {
  const t = convexTest(schema, modules);
  const { accompanimentId, internId, internSubject, proSubject } = await seedCriticalPathWithIntern(
    t,
    "ti29-5",
  );

  const asIntern = t.withIdentity(identityFor(internSubject, `${internSubject}@alu.uct.cl`));
  const before = await asIntern.query(api.presentation.accompaniments.getAccompaniment, {
    accompanimentId,
  });
  expect(before.view).toBe("minimized");

  const asPro = t.withIdentity(identityFor(proSubject, `${proSubject}@uct.cl`));
  await asPro.mutation(internal.operations.assignments.revoke, {
    accompanimentId,
    userId: internId,
    assignedRole: "intern",
  });

  const detailMessage = await denyMessage(
    asIntern.query(api.presentation.accompaniments.getAccompaniment, { accompanimentId }),
  );
  expect(detailMessage).toMatch(DENIED);
  expect(detailMessage).not.toContain(String(accompanimentId));
  expect(detailMessage).not.toContain("Objetivo ficticio de la ruta crítica");
  expect(detailMessage).not.toContain("Necesidad de acceso ficticia");

  const list = await asIntern.query(api.presentation.accompaniments.listAssignedAccompaniments, {
    limit: 10,
  });
  expect(list.items).toHaveLength(0);
  expect(list.hasMore).toBe(false);

  const notesMessage = await denyMessage(
    asIntern.action(api.presentation.accompaniments.getInternalNotes, {
      accompanimentId,
      paginationOpts: pageOpts(10),
    }),
  );
  expect(notesMessage).toMatch(DENIED);
  expect(notesMessage).not.toContain(String(accompanimentId));

  const row = await t.run(async (ctx) => {
    return await ctx.db
      .query("accompanimentAssignments")
      .withIndex("by_accompaniment_and_user_and_status_and_assigned_role", (q) =>
        q
          .eq("accompanimentId", accompanimentId)
          .eq("userId", internId)
          .eq("status", "revoked")
          .eq("assignedRole", "intern"),
      )
      .unique();
  });
  expect(row?.status).toBe("revoked");
  expect(typeof row?.revokedAt).toBe("number");
});

test("contratos públicos conservan forma estable en respuestas exitosas", async () => {
  const t = convexTest(schema, modules);
  const { accompanimentId, opened, requestId, internSubject } = await seedCriticalPathWithIntern(
    t,
    "ti29-6",
  );

  expect(opened.view).toBe("full");
  // TI2-183: la vista completa suma la solicitud de origen y el código de referencia.
  expect(Object.keys(opened).sort()).toEqual([
    "_id",
    "accessNeeds",
    "objective",
    "referenceCode",
    "requestId",
    "status",
    "studentId",
    "view",
  ]);
  expect(opened._id).toEqual(accompanimentId);
  expect(opened.requestId).toEqual(requestId);
  expect(opened.accessNeeds).toBe("Necesidad de acceso ficticia");

  const asIntern = t.withIdentity(identityFor(internSubject, `${internSubject}@alu.uct.cl`));
  const minimized = await asIntern.query(api.presentation.accompaniments.getAccompaniment, {
    accompanimentId,
  });
  expect(Object.keys(minimized).sort()).toEqual(["_id", "objective", "status", "view"]);

  const accepted = await t.query(internal.operations.requests.getRequestById, { id: requestId });
  expect(accepted?.status).toBe("accepted");
  expect(await countAccompanimentsFor(t, requestId)).toBe(1);
});

test("apertura única no duplica ante aceptación repetida", async () => {
  const t = convexTest(schema, modules);
  const studentSubject = "ti29-7-est";
  const proSubject = "ti29-7-pro";
  await seedUser(t, {
    subject: studentSubject,
    email: `${studentSubject}@alu.uct.cl`,
    role: "student",
  });
  await seedUser(t, {
    subject: proSubject,
    email: `${proSubject}@uct.cl`,
    role: "professional",
  });

  const created = await registerOwnRequest(t, studentSubject);
  const requestId = created._id as Id<"requests">;
  const asProfessional = t.withIdentity(identityFor(proSubject, `${proSubject}@uct.cl`));
  await asProfessional.action(api.presentation.requests.takeRequest, { requestId });
  const opened = await asProfessional.action(api.presentation.requests.acceptRequest, {
    requestId,
    objective: "Objetivo ficticio de apertura única",
  });
  expect(opened.status).toBe("active");

  // TI2-181: la repetición es `conflict` del contrato común y no trae datos de la solicitud
  const repeat = await contractRejectionOf(
    asProfessional.action(api.presentation.requests.acceptRequest, {
      requestId,
      objective: "Otro objetivo ficticio",
    }),
  );
  expect(repeat.data).toEqual({ code: "conflict", message: "La solicitud ya fue aceptada" });
  expect(repeat.message).not.toContain(String(requestId));
  expect(repeat.message).not.toContain("Objetivo ficticio de apertura única");
  expect(repeat.message).not.toContain("Otro objetivo ficticio");
  expect(repeat.message).not.toContain("Necesidad de acceso ficticia");
  expect(await countAccompanimentsFor(t, requestId)).toBe(1);
  const accepted = await t.query(internal.operations.requests.getRequestById, { id: requestId });
  expect(accepted?.status).toBe("accepted");
});

// TI2-112: el Practicante lee atenciones solo por acompañamiento asignado. Un
// `ConvexError` con objeto pone el JSON en `message`, así que el error público
// se compara en `data` y no con `DENIED`.

const TI112_WEEK = { from: "2026-07-06", to: "2026-07-12", limit: 10, version: "v1" as const };

const TI112_MINIMIZED_KEYS = [
  "endAt",
  "id",
  "modality",
  "needsCoordination",
  "startAt",
  "status",
  "view",
];

/** Datos del error público lanzado, o falla si la operación fue permitida. */
async function ti112PublicError(promise: Promise<unknown>) {
  return await promise.then(
    () => {
      throw new Error("Se esperaba denegación y la operación fue permitida");
    },
    (error: unknown) => (error instanceof ConvexError ? error.data : error),
  );
}

/** Atención con todos los datos que la vista minimizada debe recortar. */
async function ti112SeedAppointment(
  t: ReturnType<typeof convexTest>,
  path: Awaited<ReturnType<typeof seedCriticalPathWithIntern>>,
) {
  return await t.run(async (ctx) => {
    const spaceId = await ctx.db.insert("spaces", {
      campus: "Campus ficticio",
      building: "A",
      floor: "1",
      room: "Sala ficticia",
      accessConditions: "Sala físicamente accesible",
      accessInstructions: "Instrucciones ficticias",
      isActive: true,
    });
    return await ctx.db.insert("appointments", {
      accompanimentId: path.accompanimentId,
      studentId: path.studentId,
      professionalId: path.proId,
      spaceId,
      modality: "inPerson",
      status: "cancelled_by_cereti",
      startsAt: Date.UTC(2026, 6, 7, 14),
      endsAt: Date.UTC(2026, 6, 7, 15),
      originalStartsAt: Date.UTC(2026, 6, 6, 14),
      cancelReason: "Motivo ficticio",
      createdAt: 1,
    });
  });
}

test("TI2-112: el Practicante asignado lista y lee la atención minimizada con claves exactas", async () => {
  const t = convexTest(schema, modules);
  const path = await seedCriticalPathWithIntern(t, "ti112-1");
  const appointmentId = await ti112SeedAppointment(t, path);
  const asIntern = t.withIdentity(
    identityFor(path.internSubject, `${path.internSubject}@alu.uct.cl`),
  );

  const page = await asIntern.query(api.presentation.appointments.listAppointments, {
    ...TI112_WEEK,
    accompanimentId: path.accompanimentId,
  });
  expect(page.items).toHaveLength(1);
  const detail = await asIntern.query(api.presentation.appointments.getAppointment, {
    appointmentId,
    version: "v1",
  });
  for (const view of [page.items[0], detail]) {
    expect(Object.keys(view ?? {}).sort()).toEqual(TI112_MINIMIZED_KEYS);
    expect(view).toStrictEqual({
      id: appointmentId,
      status: "cancelled_by_cereti",
      startAt: Date.UTC(2026, 6, 7, 14),
      endAt: Date.UTC(2026, 6, 7, 15),
      modality: "inPerson",
      view: "minimized",
      needsCoordination: false,
    });
  }
});

test("TI2-112: el Practicante no tiene agenda propia", async () => {
  const t = convexTest(schema, modules);
  const path = await seedCriticalPathWithIntern(t, "ti112-2");
  await ti112SeedAppointment(t, path);
  const asIntern = t.withIdentity(
    identityFor(path.internSubject, `${path.internSubject}@alu.uct.cl`),
  );
  expect(
    await ti112PublicError(
      asIntern.query(api.presentation.appointments.listAppointments, TI112_WEEK),
    ),
  ).toStrictEqual(unauthorizedError());
});

test("TI2-112: una atención de un acompañamiento no asignado se rechaza sin filtrar el id", async () => {
  const t = convexTest(schema, modules);
  const path = await seedCriticalPathWithIntern(t, "ti112-3");
  const other = await seedCriticalPathWithIntern(t, "ti112-4");
  const otherAppointmentId = await ti112SeedAppointment(t, other);
  const asIntern = t.withIdentity(
    identityFor(path.internSubject, `${path.internSubject}@alu.uct.cl`),
  );

  const calls = [
    asIntern.query(api.presentation.appointments.listAppointments, {
      ...TI112_WEEK,
      accompanimentId: other.accompanimentId,
    }),
    asIntern.query(api.presentation.appointments.getAppointment, {
      appointmentId: otherAppointmentId,
      version: "v1",
    }),
  ];
  for (const call of calls) {
    const data = await ti112PublicError(call);
    expect(data).toStrictEqual(unauthorizedError());
    expect(JSON.stringify(data)).not.toContain(other.accompanimentId);
    expect(JSON.stringify(data)).not.toContain(otherAppointmentId);
  }
});

test("TI2-112: la revocación corta la lista y el detalle del Practicante en la llamada siguiente", async () => {
  const t = convexTest(schema, modules);
  const path = await seedCriticalPathWithIntern(t, "ti112-5");
  const appointmentId = await ti112SeedAppointment(t, path);
  const asIntern = t.withIdentity(
    identityFor(path.internSubject, `${path.internSubject}@alu.uct.cl`),
  );
  const list = () =>
    asIntern.query(api.presentation.appointments.listAppointments, {
      ...TI112_WEEK,
      accompanimentId: path.accompanimentId,
    });
  const detail = () =>
    asIntern.query(api.presentation.appointments.getAppointment, {
      appointmentId,
      version: "v1",
    });
  expect((await list()).items).toHaveLength(1);
  expect((await detail()).view).toBe("minimized");

  const asPro = t.withIdentity(identityFor(path.proSubject, `${path.proSubject}@uct.cl`));
  await asPro.mutation(internal.operations.assignments.revoke, {
    accompanimentId: path.accompanimentId,
    userId: path.internId,
    assignedRole: "intern",
  });

  expect(await ti112PublicError(list())).toStrictEqual(unauthorizedError());
  expect(await ti112PublicError(detail())).toStrictEqual(unauthorizedError());
});

test("TI2-112: el Practicante recorre por páginas su acompañamiento en vista minimizada", async () => {
  const t = convexTest(schema, modules);
  const path = await seedCriticalPathWithIntern(t, "ti112-6");
  const first = await ti112SeedAppointment(t, path);
  const insertOn = (day: number) =>
    t.run(async (ctx) =>
      ctx.db.insert("appointments", {
        accompanimentId: path.accompanimentId,
        studentId: path.studentId,
        professionalId: path.proId,
        modality: "online",
        status: "scheduled",
        startsAt: Date.UTC(2026, 6, day, 14),
        endsAt: Date.UTC(2026, 6, day, 15),
        createdAt: 1,
      }),
    );
  const second = await insertOn(8);
  const third = await insertOn(9);
  const asIntern = t.withIdentity(
    identityFor(path.internSubject, `${path.internSubject}@alu.uct.cl`),
  );
  const next = (cursor?: string) =>
    asIntern.query(api.presentation.appointments.listAppointments, {
      ...TI112_WEEK,
      accompanimentId: path.accompanimentId,
      limit: 1,
      ...(cursor === undefined ? {} : { cursor }),
    });

  const pageOne = await next();
  expect(pageOne).toMatchObject({ hasMore: true });
  const pageTwo = await next(pageOne.nextCursor ?? undefined);
  expect(pageTwo).toMatchObject({ hasMore: true });
  const pageThree = await next(pageTwo.nextCursor ?? undefined);
  expect(pageThree).toMatchObject({ hasMore: false, nextCursor: null });
  const items = [...pageOne.items, ...pageTwo.items, ...pageThree.items];
  expect(items.map((item) => item.id)).toEqual([first, second, third]);
  for (const item of items) {
    expect(Object.keys(item).sort()).toEqual(TI112_MINIMIZED_KEYS);
  }
});
