/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { expect, test } from "vitest";
import { api } from "../_generated/api";
import type { Doc, Id } from "../_generated/dataModel";
import schema from "../schema";

const modules = import.meta.glob("../**/*.ts");

const ISSUER = "https://accounts.google.com";

/**
 * Disponibilidad del Estudiante para coordinar desde el acompañamiento: solo
 * la vista completa la lee y entrega únicamente ese dato de la solicitud de
 * origen. Datos ficticios en una base Convex aislada.
 */

type TestConvex = ReturnType<typeof convexTest>;

function identityFor(subject: string) {
  return {
    subject,
    issuer: ISSUER,
    tokenIdentifier: `${ISSUER}|${subject}`,
    email: `${subject}@uct.cl`,
    name: "Ficticio",
  };
}

async function seedUser(t: TestConvex, subject: string, role: Doc<"users">["role"]) {
  return await t.run(async (ctx) =>
    ctx.db.insert("users", {
      email: `${subject}@uct.cl`,
      fullName: "Ficticio",
      role,
      institutionalStatus: "enabled",
      accountStatus: "active",
      tokenIdentifier: `${ISSUER}|${subject}`,
    }),
  );
}

async function seedAccompaniment(
  t: TestConvex,
  input: {
    readonly studentId: Id<"users">;
    readonly generalAvailability?: Doc<"requests">["generalAvailability"];
    readonly withRequest: boolean;
  },
) {
  return await t.run(async (ctx) => {
    const requestId = input.withRequest
      ? await ctx.db.insert("requests", {
          studentId: input.studentId,
          status: "accepted",
          accessNeeds: "Necesidad ficticia",
          createdAt: 1,
          ...(input.generalAvailability === undefined
            ? {}
            : { generalAvailability: input.generalAvailability }),
        })
      : undefined;
    return await ctx.db.insert("accompaniments", {
      studentId: input.studentId,
      status: "active",
      objective: "Objetivo ficticio",
      accessNeeds: "Necesidad ficticia",
      ...(requestId === undefined ? {} : { requestId }),
    });
  });
}

async function assign(
  t: TestConvex,
  accompanimentId: Id<"accompaniments">,
  userId: Id<"users">,
  assignedRole: Doc<"accompanimentAssignments">["assignedRole"],
) {
  await t.run(async (ctx) =>
    ctx.db.insert("accompanimentAssignments", {
      accompanimentId,
      userId,
      assignedRole,
      status: "active",
    }),
  );
}

const AVAILABILITY = {
  preferredWeekdays: [1, 3],
  preferredTimeRange: { from: "14:00", to: "18:00" },
};

test("el profesional asignado lee solo la disponibilidad de la solicitud de origen", async () => {
  const t = convexTest(schema, modules);
  const student = await seedUser(t, "disp-est-1", "student");
  const pro = await seedUser(t, "disp-pro-1", "professional");
  const accompanimentId = await seedAccompaniment(t, {
    studentId: student,
    generalAvailability: AVAILABILITY,
    withRequest: true,
  });
  await assign(t, accompanimentId, pro, "professional");

  const availability = await t
    .withIdentity(identityFor("disp-pro-1"))
    .query(api.presentation.accompaniments.getAccompanimentStudentAvailability, {
      accompanimentId,
    });

  expect(availability).toEqual(AVAILABILITY);
});

test("sin solicitud de origen o sin el dato responde null", async () => {
  const t = convexTest(schema, modules);
  const student = await seedUser(t, "disp-est-2", "student");
  const pro = await seedUser(t, "disp-pro-2", "professional");
  const withoutRequest = await seedAccompaniment(t, { studentId: student, withRequest: false });
  const withoutData = await seedAccompaniment(t, { studentId: student, withRequest: true });
  await assign(t, withoutRequest, pro, "professional");
  await assign(t, withoutData, pro, "professional");
  const asPro = t.withIdentity(identityFor("disp-pro-2"));

  for (const accompanimentId of [withoutRequest, withoutData]) {
    expect(
      await asPro.query(api.presentation.accompaniments.getAccompanimentStudentAvailability, {
        accompanimentId,
      }),
    ).toBeNull();
  }
});

test("el practicante asignado y un profesional sin asignación reciben la denegación genérica", async () => {
  const t = convexTest(schema, modules);
  const student = await seedUser(t, "disp-est-3", "student");
  const intern = await seedUser(t, "disp-pra-3", "intern");
  await seedUser(t, "disp-pro-3", "professional");
  const accompanimentId = await seedAccompaniment(t, {
    studentId: student,
    generalAvailability: AVAILABILITY,
    withRequest: true,
  });
  await assign(t, accompanimentId, intern, "intern");
  // El practicante sí lee el acompañamiento, con la vista minimizada.
  const minimized = await t
    .withIdentity(identityFor("disp-pra-3"))
    .query(api.presentation.accompaniments.getAccompaniment, { accompanimentId });
  expect(minimized.view).toBe("minimized");

  for (const subject of ["disp-pra-3", "disp-pro-3"]) {
    await expect(
      t
        .withIdentity(identityFor(subject))
        .query(api.presentation.accompaniments.getAccompanimentStudentAvailability, {
          accompanimentId,
        }),
    ).rejects.toMatchObject({ data: { code: "unauthorized" } });
  }
});
