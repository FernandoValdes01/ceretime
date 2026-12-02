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

async function seedUser(
  t: ReturnType<typeof convexTest>,
  subject: string,
  role: "student" | "admin",
  accountStatus = "active",
) {
  return await t.run(async (ctx) => {
    return await ctx.db.insert("users", {
      email: `${subject}@uct.cl`,
      fullName: "Ficticio",
      role,
      institutionalStatus: "enabled",
      accountStatus,
      tokenIdentifier: `${ISSUER}|${subject}`,
    });
  });
}

const privacyApi = api.presentation.privacy;

test("TI2-174: un admin deshabilitado no configura la conservación", async () => {
  const t = convexTest(schema, modules);
  await seedUser(t, "ti174-disabled", "admin", "inactive");
  const asDisabled = t.withIdentity(identityFor("ti174-disabled"));

  await expect(
    asDisabled.mutation(privacyApi.upsertPrivacyRetentionRule, {
      category: "appointments",
      disposition: "delete",
      version: VERSION,
    }),
  ).rejects.toThrow("unauthorized");
});

test("TI2-174: la consulta sin sesión responde unauthorized", async () => {
  const t = convexTest(schema, modules);
  await expect(
    t.query(privacyApi.listActivePrivacyRetentionExceptions, {
      category: "appointments",
      now: NOW,
      version: VERSION,
    }),
  ).rejects.toThrow("unauthorized");
});

test("TI2-174: un estudiante no consulta excepciones", async () => {
  const t = convexTest(schema, modules);
  await seedUser(t, "ti174-est", "student");
  const asStudent = t.withIdentity(identityFor("ti174-est"));
  await expect(
    asStudent.query(privacyApi.listActivePrivacyRetentionExceptions, {
      category: "appointments",
      now: NOW,
      version: VERSION,
    }),
  ).rejects.toThrow("unauthorized");
});

test("TI2-174: open_procedure de categoría aparece al consultar por titular", async () => {
  const t = convexTest(schema, modules);
  const studentId = await seedUser(t, "ti174-est2", "student");
  await seedUser(t, "ti174-adm", "admin");
  const asAdmin = t.withIdentity(identityFor("ti174-adm"));

  const created = await asAdmin.mutation(privacyApi.createPrivacyRetentionException, {
    kind: "open_procedure",
    category: "appointments",
    reference: "FOLIO-1",
    startsAt: NOW,
    version: VERSION,
  });

  const list = await asAdmin.query(privacyApi.listActivePrivacyRetentionExceptions, {
    category: "appointments",
    subjectId: studentId,
    now: NOW,
    version: VERSION,
  });
  expect(list).toHaveLength(1);
  expect(list[0].kind).toBe("open_procedure");

  await asAdmin.mutation(privacyApi.liftPrivacyRetentionException, {
    exceptionId: created.exceptionId,
    liftReason: "Cierre del procedimiento",
    version: VERSION,
  });

  const after = await asAdmin.query(privacyApi.listActivePrivacyRetentionExceptions, {
    category: "appointments",
    subjectId: studentId,
    now: NOW,
    version: VERSION,
  });
  expect(after).toHaveLength(0);
});

test("TI2-174: categoría completa más titular en la misma categoría", async () => {
  const t = convexTest(schema, modules);
  const studentId = await seedUser(t, "ti174-est3", "student");
  await seedUser(t, "ti174-adm2", "admin");
  const asAdmin = t.withIdentity(identityFor("ti174-adm2"));

  // Excepción de categoría completa.
  await asAdmin.mutation(privacyApi.createPrivacyRetentionException, {
    kind: "legal_obligation",
    category: "appointments",
    reference: "CAT-1",
    startsAt: NOW,
    version: VERSION,
  });

  // Excepción del titular en la misma categoría.
  await asAdmin.mutation(privacyApi.createPrivacyRetentionException, {
    kind: "open_procedure",
    category: "appointments",
    subjectId: studentId,
    reference: "SUBJ-1",
    startsAt: NOW,
    version: VERSION,
  });

  // Excepción del titular en otra categoría.
  await asAdmin.mutation(privacyApi.createPrivacyRetentionException, {
    kind: "open_procedure",
    category: "notifications",
    subjectId: studentId,
    reference: "OTHER-1",
    startsAt: NOW,
    version: VERSION,
  });

  const list = await asAdmin.query(privacyApi.listActivePrivacyRetentionExceptions, {
    category: "appointments",
    subjectId: studentId,
    now: NOW,
    version: VERSION,
  });
  expect(list).toHaveLength(2);
});

test("el Administrador lee las reglas que guardó y una categoría sin regla no aparece", async () => {
  const t = convexTest(schema, modules);
  await seedUser(t, "rules-admin", "admin");
  const asAdmin = t.withIdentity(identityFor("rules-admin"));

  expect(await asAdmin.query(privacyApi.listPrivacyRetentionRules, { version: VERSION })).toEqual(
    [],
  );

  await asAdmin.mutation(privacyApi.upsertPrivacyRetentionRule, {
    category: "appointments",
    retentionDays: 365,
    disposition: "anonymize",
    legalBasisNote: "Referencia ficticia",
    version: VERSION,
  });
  await asAdmin.mutation(privacyApi.upsertPrivacyRetentionRule, {
    category: "follow_up",
    disposition: "delete",
    version: VERSION,
  });

  const rules = await asAdmin.query(privacyApi.listPrivacyRetentionRules, { version: VERSION });
  expect([...rules].sort((a, b) => a.category.localeCompare(b.category))).toEqual([
    {
      category: "appointments",
      retentionDays: 365,
      disposition: "anonymize",
      legalBasisNote: "Referencia ficticia",
      updatedAt: NOW,
    },
    { category: "follow_up", disposition: "delete", updatedAt: NOW },
  ]);
});

test("las reglas de conservación se deniegan sin sesión, a un estudiante y a un admin inactivo", async () => {
  const t = convexTest(schema, modules);
  await seedUser(t, "rules-est", "student");
  await seedUser(t, "rules-inactive", "admin", "inactive");

  for (const caller of [
    t,
    t.withIdentity(identityFor("rules-est")),
    t.withIdentity(identityFor("rules-inactive")),
  ]) {
    await expect(
      caller.query(privacyApi.listPrivacyRetentionRules, { version: VERSION }),
    ).rejects.toThrow("unauthorized");
  }
});
