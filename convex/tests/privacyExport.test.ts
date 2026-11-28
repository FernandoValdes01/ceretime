/// <reference types="vite/client" />
import { convexTest } from "convex-test";

import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { api } from "../_generated/api";
import schema from "../schema";

const modules = import.meta.glob("../**/*.ts");
const ISSUER = "https://accounts.google.com";
const NOW = Date.UTC(2026, 10, 2, 12);
const VERSION = "v1" as const;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(NOW);
});
afterEach(() => {
  vi.useRealTimers();
});

function identityFor(subject: string) {
  return {
    subject,
    issuer: ISSUER,
    tokenIdentifier: `${ISSUER}|${subject}`,
    email: `${subject}@uct.cl`,
    name: "Ficticio",
  };
}

async function seedUser(t: any, subject: string, role: "student" | "admin") {
  return await t.run(async (ctx: any) => {
    return await ctx.db.insert("users", {
      email: `${subject}@uct.cl`,
      fullName: "Ficticio",
      role,
      institutionalStatus: "enabled",
      accountStatus: "active",
      tokenIdentifier: `${ISSUER}|${subject}`,
    });
  });
}

const privacyApi = (api as any).presentation.privacy;

test("TI2-173: la exportación trae claves exactas y excluye notas y terceros", async () => {
  const t = convexTest(schema, modules);
  await seedUser(t, "ti173-est", "student");
  const asStudent = t.withIdentity(identityFor("ti173-est"));

  const result = await asStudent.mutation(privacyApi.exportPersonalData, { version: VERSION });
  const data = JSON.parse(result.content);
  expect(Object.keys(data).sort()).toEqual(["exportedAt", "privacyRequests", "profile"].sort());
  expect(Object.keys(data.profile).sort()).toEqual(
    ["accountStatus", "email", "fullName", "institutionalStatus", "role"].sort(),
  );
  expect(data.profile.email).toBe("ti173-est@uct.cl");
});

test("TI2-173: otra persona no puede usar la descarga", async () => {
  const t = convexTest(schema, modules);
  await seedUser(t, "ti173-a", "student");
  await seedUser(t, "ti173-b", "student");
  const asA = t.withIdentity(identityFor("ti173-a"));
  const asB = t.withIdentity(identityFor("ti173-b"));

  const result = await asA.mutation(privacyApi.exportPersonalData, { version: VERSION });
  await expect(
    asB.mutation(privacyApi.downloadPersonalData, { exportId: result.exportId }),
  ).rejects.toThrow("unauthorized");
});

test("TI2-173: un bloqueo vigente detiene la exportación", async () => {
  const t = convexTest(schema, modules);
  const studentId = await seedUser(t, "ti173-blk", "student");
  await seedUser(t, "ti173-adm", "admin");
  const asStudent = t.withIdentity(identityFor("ti173-blk"));

  // Materializa un bloqueo vigente sobre todos los datos personales.
  await t.run(async (ctx: any) => {
    await ctx.db.insert("privacyBlocks", {
      subjectId: studentId,
      scope: "all_personal_data",
      startsAt: NOW,
      endsAt: NOW + 60_000,
      createdBy: studentId,
      createdAt: NOW,
      reason: "Bloqueo de prueba",
    });
  });

  await expect(
    asStudent.mutation(privacyApi.exportPersonalData, { version: VERSION }),
  ).rejects.toThrow("conflict");
});

test("TI2-173: sin solicitud, con denegada y con autorizada", async () => {
  const t = convexTest(schema, modules);
  await seedUser(t, "ti173-sin", "student");
  await seedUser(t, "ti173-den", "student");
  await seedUser(t, "ti173-aut", "student");
  await seedUser(t, "ti173-adm2", "admin");

  const asSin = t.withIdentity(identityFor("ti173-sin"));
  const asDen = t.withIdentity(identityFor("ti173-den"));
  const asAut = t.withIdentity(identityFor("ti173-aut"));
  const asAdm = t.withIdentity(identityFor("ti173-adm2"));

  // Denegada
  const rDen = await asDen.mutation(privacyApi.submitPrivacyRequest, {
    kind: "portability",
    version: VERSION,
  });
  await asAdm.mutation(privacyApi.startPrivacyRequestReview, {
    requestId: rDen.id,
    version: VERSION,
  });
  await asAdm.mutation(privacyApi.resolvePrivacyRequest, {
    requestId: rDen.id,
    outcome: "denied",
    reasons: "No procede.",
    version: VERSION,
  });

  // Autorizada
  const rAut = await asAut.mutation(privacyApi.submitPrivacyRequest, {
    kind: "portability",
    version: VERSION,
  });
  await asAdm.mutation(privacyApi.startPrivacyRequestReview, {
    requestId: rAut.id,
    version: VERSION,
  });
  await asAdm.mutation(privacyApi.resolvePrivacyRequest, {
    requestId: rAut.id,
    outcome: "granted",
    reasons: "Se concede.",
    version: VERSION,
  });

  const expSin = await asSin.mutation(privacyApi.exportPersonalData, { version: VERSION });
  const expDen = await asDen.mutation(privacyApi.exportPersonalData, { version: VERSION });
  const expAut = await asAut.mutation(privacyApi.exportPersonalData, { version: VERSION });

  for (const r of [expSin, expDen, expAut]) {
    const d = JSON.parse(r.content);
    expect(Object.keys(d).sort()).toEqual(["exportedAt", "privacyRequests", "profile"].sort());
  }
  const autData = JSON.parse(expAut.content);
  expect(autData.privacyRequests.some((r: any) => r.effect === "authorized")).toBe(true);
  const denData = JSON.parse(expDen.content);
  expect(denData.privacyRequests.some((r: any) => r.effect === "preserved")).toBe(true);
});
