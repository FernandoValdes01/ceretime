/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { expect, test, vi } from "vitest";
import { api, internal } from "../_generated/api";
import { DEMO_ACCOUNTS } from "../domain/auth/demo_access";
import schema from "../schema";

const modules = import.meta.glob("../**/*.ts");

/**
 * Acceso de prueba para la evaluación. La parte de Better Auth (usuario y
 * marca de prueba) la crea `load`; aquí se prueba la parte de Convex con las
 * identidades que `load` le entrega, con la misma forma emisor|sujeto.
 */
const SITE = "https://demo.convex.site";

function identityOf(role: string) {
  return { issuer: SITE, subject: `usuario-${role}`, tokenIdentifier: `${SITE}|usuario-${role}` };
}

const ACCOUNTS = DEMO_ACCOUNTS.map(({ role }) => ({
  role,
  tokenIdentifier: identityOf(role).tokenIdentifier,
}));

function enableDemo() {
  vi.stubEnv("DEMO_LOGIN_ENABLED", "true");
  vi.stubEnv("CONVEX_SITE_URL", SITE);
}

test("sin DEMO_LOGIN_ENABLED la carga se rechaza y no hay acceso de prueba", async () => {
  vi.stubEnv("DEMO_LOGIN_ENABLED", "");
  const t = convexTest(schema, modules);
  await expect(
    t.mutation(internal.operations.demoAccess.seed, { accounts: ACCOUNTS }),
  ).rejects.toThrow("El acceso de prueba no está habilitado");
  expect(await t.query(api.presentation.session.getDemoAccess, {})).toEqual({ enabled: false });
  expect(await t.run(async (ctx) => await ctx.db.query("users").collect())).toEqual([]);
});

test("con DEMO_LOGIN_ENABLED se ofrecen las cuatro cuentas", async () => {
  enableDemo();
  const t = convexTest(schema, modules);
  const access = await t.query(api.presentation.session.getDemoAccess, {});
  expect(access).toEqual({
    enabled: true,
    accounts: DEMO_ACCOUNTS.map(({ role, email }) => ({ role, email })),
  });
});

test("cada cuenta de prueba entra con su propio rol", async () => {
  enableDemo();
  const t = convexTest(schema, modules);
  expect(await t.mutation(internal.operations.demoAccess.seed, { accounts: ACCOUNTS })).toBe(true);

  for (const { role, email } of DEMO_ACCOUNTS) {
    const session = await t
      .withIdentity(identityOf(role))
      .query(api.presentation.session.getSessionWithRole, {});
    expect(session).toMatchObject({ role: { status: "authenticated", role, email } });
  }
});

test("el Practicante ve el acompañamiento asignado y la Profesional tiene agenda", async () => {
  enableDemo();
  const t = convexTest(schema, modules);
  await t.mutation(internal.operations.demoAccess.seed, { accounts: ACCOUNTS });

  const assigned = await t
    .withIdentity(identityOf("intern"))
    .query(api.presentation.accompaniments.listAssignedAccompaniments, { limit: 10 });
  expect(assigned.items).toHaveLength(1);

  const blocks = await t.run(async (ctx) => await ctx.db.query("availabilityBlocks").collect());
  expect(blocks).toHaveLength(10);
  expect(new Set(blocks.map((block) => block.weekday))).toEqual(new Set([1, 2, 3, 4, 5]));
});

test("repetir la carga rehabilita los perfiles sin duplicar datos", async () => {
  enableDemo();
  const t = convexTest(schema, modules);
  await t.mutation(internal.operations.demoAccess.seed, { accounts: ACCOUNTS });
  await t.run(async (ctx) => {
    const intern = await ctx.db
      .query("users")
      .withIndex("by_token_identifier", (q) =>
        q.eq("tokenIdentifier", identityOf("intern").tokenIdentifier),
      )
      .unique();
    if (intern === null) throw new Error("Falta el Practicante de prueba");
    await ctx.db.patch(intern._id, { institutionalStatus: "disabled" });
  });

  const before = await t.run(async (ctx) => ({
    users: (await ctx.db.query("users").collect()).length,
    requests: (await ctx.db.query("requests").collect()).length,
  }));
  expect(await t.mutation(internal.operations.demoAccess.seed, { accounts: ACCOUNTS })).toBe(false);
  const after = await t.run(async (ctx) => ({
    users: await ctx.db.query("users").collect(),
    requests: (await ctx.db.query("requests").collect()).length,
  }));
  expect(after.users).toHaveLength(before.users);
  expect(after.requests).toBe(before.requests);
  expect(after.users.every((user) => user.institutionalStatus === "enabled")).toBe(true);
});

test("disable deja sin acceso a las cuentas de prueba aunque tengan sesión", async () => {
  enableDemo();
  const t = convexTest(schema, modules);
  await t.mutation(internal.operations.demoAccess.seed, { accounts: ACCOUNTS });
  vi.stubEnv("DEMO_LOGIN_ENABLED", "");

  expect(await t.mutation(internal.operations.demoAccess.disable, {})).toBe(4);
  for (const { role } of DEMO_ACCOUNTS) {
    const session = await t
      .withIdentity(identityOf(role))
      .query(api.presentation.session.getSessionWithRole, {});
    expect(session.role).toEqual({ status: "unauthenticated" });
  }
  expect(await t.mutation(internal.operations.demoAccess.disable, {})).toBe(0);
});
