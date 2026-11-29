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
  const studentId = await seedUser(t, "ti173-est", "student");
  await seedUser(t, "ti173-adm", "admin");
  const professionalId = await seedUser(t, "ti173-prof", "admin");
  const asStudent = t.withIdentity(identityFor("ti173-est"));
  const asAdmin = t.withIdentity(identityFor("ti173-adm"));

  const receipt = await asStudent.mutation(privacyApi.submitPrivacyRequest, {
    kind: "portability",
    version: VERSION,
  });
  await asAdmin.mutation(privacyApi.startPrivacyRequestReview, {
    requestId: receipt.id,
    version: VERSION,
  });
  await asAdmin.mutation(privacyApi.resolvePrivacyRequest, {
    requestId: receipt.id,
    outcome: "granted",
    reasons: "Se concede.",
    version: VERSION,
  });

  await t.run(async (ctx: any) => {
    await ctx.db.insert("requests", {
      studentId,
      status: "under_review",
      accessNeeds: "necesidad",
      createdAt: NOW,
      takenBy: professionalId,
    });
  });

  const result = await asStudent.mutation(privacyApi.exportPersonalData, { version: VERSION });
  const data = JSON.parse(result.content);
  expect(Object.keys(data).sort()).toEqual(
    ["accompanimentRequests", "exportedAt", "privacyRequests", "profile"].sort(),
  );
  expect(Object.keys(data.profile).sort()).toEqual(
    ["accountStatus", "email", "fullName", "institutionalStatus", "role"].sort(),
  );
  expect(data.privacyRequests).toHaveLength(1);
  expect(Object.keys(data.privacyRequests[0]).sort()).toEqual(
    ["dueAt", "effect", "id", "kind", "receivedAt", "status"].sort(),
  );
  expect(data.accompanimentRequests).toHaveLength(1);
  expect(Object.keys(data.accompanimentRequests[0]).sort()).toEqual(
    ["createdAt", "id", "status"].sort(),
  );
  expect(data.profile.email).toBe("ti173-est@uct.cl");
});

test("TI2-173: un bloqueo de accompaniment_requests excluye esa sección", async () => {
  const t = convexTest(schema, modules);
  const studentId = await seedUser(t, "ti173-blk2", "student");
  await seedUser(t, "ti173-adm3", "admin");
  const asStudent = t.withIdentity(identityFor("ti173-blk2"));
  const asAdmin = t.withIdentity(identityFor("ti173-adm3"));

  const receipt = await asStudent.mutation(privacyApi.submitPrivacyRequest, {
    kind: "portability",
    version: VERSION,
  });
  await asAdmin.mutation(privacyApi.startPrivacyRequestReview, {
    requestId: receipt.id,
    version: VERSION,
  });
  await asAdmin.mutation(privacyApi.resolvePrivacyRequest, {
    requestId: receipt.id,
    outcome: "granted",
    reasons: "Se concede.",
    version: VERSION,
  });

  await t.run(async (ctx: any) => {
    await ctx.db.insert("privacyBlocks", {
      subjectId: studentId,
      scope: "accompaniment_requests",
      startsAt: NOW,
      endsAt: NOW + 60_000,
      createdBy: studentId,
      createdAt: NOW,
      reason: "Bloqueo de acompañamiento",
    });
  });

  const result = await asStudent.mutation(privacyApi.exportPersonalData, { version: VERSION });
  const data = JSON.parse(result.content);
  expect(data).not.toHaveProperty("accompanimentRequests");
});

test("TI2-173: la descarga no entrega accompanimentRequests con bloqueo vigente", async () => {
  const t = convexTest(schema, modules);
  const studentId = await seedUser(t, "ti173-dl", "student");
  await seedUser(t, "ti173-dladm", "admin");
  const professionalId = await seedUser(t, "ti173-dlprof", "admin");
  const asStudent = t.withIdentity(identityFor("ti173-dl"));
  const asAdmin = t.withIdentity(identityFor("ti173-dladm"));

  const receipt = await asStudent.mutation(privacyApi.submitPrivacyRequest, {
    kind: "portability",
    version: VERSION,
  });
  await asAdmin.mutation(privacyApi.startPrivacyRequestReview, {
    requestId: receipt.id,
    version: VERSION,
  });
  await asAdmin.mutation(privacyApi.resolvePrivacyRequest, {
    requestId: receipt.id,
    outcome: "granted",
    reasons: "Se concede.",
    version: VERSION,
  });

  await t.run(async (ctx: any) => {
    await ctx.db.insert("requests", {
      studentId,
      status: "under_review",
      accessNeeds: "necesidad",
      createdAt: NOW,
      takenBy: professionalId,
    });
  });

  const exported = await asStudent.mutation(privacyApi.exportPersonalData, { version: VERSION });
  expect(JSON.parse(exported.content)).toHaveProperty("accompanimentRequests");

  await t.run(async (ctx: any) => {
    await ctx.db.insert("privacyBlocks", {
      subjectId: studentId,
      scope: "accompaniment_requests",
      startsAt: NOW,
      endsAt: NOW + 60_000,
      createdBy: studentId,
      createdAt: NOW,
      reason: "Bloqueo de acompañamiento",
    });
  });

  const downloaded = await asStudent.mutation(privacyApi.downloadPersonalData, {
    exportId: exported.exportId,
  });
  const data = JSON.parse(downloaded.content);
  expect(data).not.toHaveProperty("accompanimentRequests");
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
  const asStudent = t.withIdentity(identityFor("ti173-blk"));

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

  const keysSin = Object.keys(JSON.parse(expSin.content)).sort();
  const keysDen = Object.keys(JSON.parse(expDen.content)).sort();
  const keysAut = Object.keys(JSON.parse(expAut.content)).sort();
  expect(keysSin).toEqual(["exportedAt", "privacyRequests", "profile"]);
  expect(keysDen).toEqual(["exportedAt", "privacyRequests", "profile"]);
  expect(keysAut).toEqual(["accompanimentRequests", "exportedAt", "privacyRequests", "profile"]);
});
