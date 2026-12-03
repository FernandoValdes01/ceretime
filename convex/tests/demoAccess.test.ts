/// <reference types="vite/client" />
import { convexTest } from "convex-test";
import { expect, test, vi } from "vitest";
import { api, internal } from "../_generated/api";
import type { MutationCtx } from "../_generated/server";
import { DEMO_ACCOUNTS } from "../domain/auth/demo_access";
import { accompanimentNeedsAtDateReader } from "../infrastructure/accompaniments/repository";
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

const NOTHING_NEW = { datasetLoaded: false, showcaseLoaded: false, internHistoryLoaded: false };

const OPERATOR_EMAIL = "operadora.demo@alu.uct.cl";
const OPERATOR_IDENTITY = {
  issuer: SITE,
  subject: "operadora",
  tokenIdentifier: `${SITE}|operadora`,
  email: OPERATOR_EMAIL,
};

function enableDemo() {
  vi.stubEnv("DEMO_LOGIN_ENABLED", "true");
  vi.stubEnv("DEMO_ALLOWED_EMAILS", OPERATOR_EMAIL);
  vi.stubEnv("CONVEX_SITE_URL", SITE);
  // Como producción: sin semillas de prueba, la muestra no escribe la historia.
  vi.stubEnv("TEST_SEEDS_ENABLED", "");
}

/** Desarrollo: con semillas de prueba, la muestra suma la historia de reportes. */
function enableDemoWithHistory() {
  enableDemo();
  vi.stubEnv("TEST_SEEDS_ENABLED", "true");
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

test("sin sesión o fuera de DEMO_ALLOWED_EMAILS no se ofrecen roles", async () => {
  enableDemo();
  const t = convexTest(schema, modules);
  const disabled = { enabled: false };
  expect(await t.query(api.presentation.session.getDemoAccess, {})).toEqual(disabled);
  const stranger = t.withIdentity({ ...OPERATOR_IDENTITY, email: "otra.persona@alu.uct.cl" });
  expect(await stranger.query(api.presentation.session.getDemoAccess, {})).toEqual(disabled);
});

test("a quien está en DEMO_ALLOWED_EMAILS se le ofrecen las cuatro cuentas", async () => {
  enableDemo();
  const t = convexTest(schema, modules);
  const access = await t
    .withIdentity(OPERATOR_IDENTITY)
    .query(api.presentation.session.getDemoAccess, {});
  expect(access).toEqual({
    enabled: true,
    accounts: DEMO_ACCOUNTS.map(({ role, email }) => ({ role, email })),
  });
});

test("cada cuenta de prueba entra con su propio rol", async () => {
  enableDemo();
  const t = convexTest(schema, modules);
  expect(await t.mutation(internal.operations.demoAccess.seed, { accounts: ACCOUNTS })).toEqual({
    datasetLoaded: true,
    showcaseLoaded: true,
    internHistoryLoaded: true,
  });

  for (const { role, email } of DEMO_ACCOUNTS) {
    const session = await t
      .withIdentity(identityOf(role))
      .query(api.presentation.session.getSessionWithRole, {});
    expect(session).toMatchObject({ role: { status: "authenticated", role, email } });
  }
});

test("el Practicante ve sus acompañamientos asignados y la Profesional tiene agenda", async () => {
  enableDemo();
  const t = convexTest(schema, modules);
  await t.mutation(internal.operations.demoAccess.seed, { accounts: ACCOUNTS });

  const assigned = await t
    .withIdentity(identityOf("intern"))
    .query(api.presentation.accompaniments.listAssignedAccompaniments, { limit: 10 });
  expect(assigned.items.map((item) => item.status).sort()).toEqual(["active", "paused"]);

  const blocks = await t.run(async (ctx) => await ctx.db.query("availabilityBlocks").collect());
  expect(blocks).toHaveLength(10);
  expect(new Set(blocks.map((block) => block.weekday))).toEqual(new Set([1, 2, 3, 4, 5]));
});

test("el Practicante lee en su acompañamiento activo dos seguimientos, del más reciente al más antiguo", async () => {
  enableDemo();
  const t = convexTest(schema, modules);
  await t.mutation(internal.operations.demoAccess.seed, { accounts: ACCOUNTS });
  const asIntern = t.withIdentity(identityOf("intern"));
  const assigned = await asIntern.query(
    api.presentation.accompaniments.listAssignedAccompaniments,
    { limit: 10 },
  );
  const active = assigned.items.find((item) => item.status === "active");
  if (active === undefined) throw new Error("Falta el acompañamiento activo del Practicante");

  const history = await asIntern.query(
    api.presentation.follow_up.listAccompanimentFollowUpRecords,
    { accompanimentId: active._id, limit: 20, version: "v1" },
  );
  expect(history.items).toHaveLength(2);
  expect(history.items.every((item) => item.view === "minimized")).toBe(true);
  const [latest, earlier] = history.items;
  expect(latest?.appointmentStartsAt).toBeGreaterThan(earlier?.appointmentStartsAt ?? Infinity);
  expect(latest?.nextSteps).toContain("evaluaciones finales");

  // La atención realizada más reciente sigue sin seguimiento, para registrarlo en vivo.
  const pending = await t.run(async (ctx) => {
    const appointments = await ctx.db
      .query("appointments")
      .withIndex("by_accompanimentId", (q) => q.eq("accompanimentId", active._id))
      .collect();
    const completed = appointments
      .filter((appointment) => appointment.status === "completed")
      .sort((a, b) => b.startsAt - a.startsAt);
    const latestCompleted = completed[0];
    if (latestCompleted === undefined) return null;
    return await ctx.db
      .query("followUpRecords")
      .withIndex("by_appointmentId", (q) => q.eq("appointmentId", latestCompleted._id))
      .first();
  });
  expect(pending).toBeNull();

  // Repetir la carga no duplica el historial.
  await t.mutation(internal.operations.demoAccess.seed, { accounts: ACCOUNTS });
  const again = await asIntern.query(api.presentation.follow_up.listAccompanimentFollowUpRecords, {
    accompanimentId: active._id,
    limit: 20,
    version: "v1",
  });
  expect(again.items).toHaveLength(2);
});

/** Cupos de la próxima semana para el acompañamiento sembrado, vistos por la Profesional. */
async function searchSeededAccompaniment(t: ReturnType<typeof convexTest>) {
  const accompaniment = await t.run(async (ctx) => await ctx.db.query("accompaniments").first());
  if (accompaniment === null) throw new Error("Falta el acompañamiento de la carga");
  const civilDate = (daysAhead: number) =>
    new Date(Date.now() + daysAhead * 86_400_000).toISOString().slice(0, 10);
  return await t
    .withIdentity(identityOf("professional"))
    .query(api.presentation.availability.searchAccompanimentSlots, {
      accompanimentId: accompaniment._id,
      from: civilDate(7),
      to: civilDate(13),
      limit: 20,
      version: "v1",
    });
}

const OLD_ACCOMPANIMENT_NEEDS = "Tiempo adicional en evaluaciones escritas.";

/** Historial con solo la necesidad anterior, como lo dejó la migración en una carga anterior. */
async function insertOldNeedVersions(ctx: MutationCtx) {
  for (const version of await ctx.db.query("accompanimentNeeds").collect()) {
    await ctx.db.delete(version._id);
  }
  for (const row of await ctx.db.query("accompaniments").collect()) {
    await ctx.db.insert("accompanimentNeeds", {
      accompanimentId: row._id,
      accessNeeds: OLD_ACCOMPANIMENT_NEEDS,
      validFrom: 1,
      createdAt: 1,
    });
  }
}

/** Necesidades con que la agenda evaluaría una atención del acompañamiento en una semana. */
async function futureNeeds(t: ReturnType<typeof convexTest>) {
  return await t.run(async (ctx) => {
    const accompaniment = await ctx.db.query("accompaniments").first();
    if (accompaniment === null) throw new Error("Falta el acompañamiento de la carga");
    const found = await accompanimentNeedsAtDateReader(ctx).findNeedsAt(
      accompaniment._id,
      Date.now() + 7 * 86_400_000,
    );
    return found?.needs.map((need) => need.label).join("\n");
  });
}

test("la Profesional puede coordinar en la Sala de Prueba el acompañamiento de la carga", async () => {
  enableDemo();
  const t = convexTest(schema, modules);
  await t.mutation(internal.operations.demoAccess.seed, { accounts: ACCOUNTS });

  const search = await searchSeededAccompaniment(t);
  if (search.status !== "available") throw new Error(`Sin cupos: ${JSON.stringify(search)}`);
  expect(search.items.length).toBeGreaterThan(0);
  expect(search.items.every((slot) => slot.modality === "inPerson")).toBe(true);
});

test("repetir la carga corrige las necesidades de una carga anterior sin cupos", async () => {
  enableDemo();
  const t = convexTest(schema, modules);
  await t.mutation(internal.operations.demoAccess.seed, { accounts: ACCOUNTS });
  // Datos de la primera versión de la carga: ninguna sala cubría la necesidad.
  const realConditions = "Rampa de acceso\nAscensor";
  const realSpaceId = await t.run(async (ctx) => {
    for (const space of await ctx.db.query("spaces").collect()) {
      await ctx.db.patch(space._id, { accessConditions: "Sala con acceso sin escaleras." });
    }
    for (const row of await ctx.db.query("requests").collect()) {
      await ctx.db.patch(row._id, { accessNeeds: "Material compatible con lector de pantalla." });
    }
    for (const row of await ctx.db.query("accompaniments").collect()) {
      await ctx.db.patch(row._id, { accessNeeds: OLD_ACCOMPANIMENT_NEEDS });
    }
    await insertOldNeedVersions(ctx);
    // Una sala real del catálogo, que la corrección no debe tocar.
    return await ctx.db.insert("spaces", {
      campus: "San Francisco",
      building: "Real",
      floor: "2",
      room: "Sala 201",
      accessConditions: realConditions,
      accessInstructions: "Entrada lateral.",
      isActive: true,
    });
  });
  expect((await searchSeededAccompaniment(t)).status).toBe("no_compatible_slot");

  expect(await t.mutation(internal.operations.demoAccess.seed, { accounts: ACCOUNTS })).toEqual(
    NOTHING_NEW,
  );
  expect((await searchSeededAccompaniment(t)).status).toBe("available");
  const after = await t.run(async (ctx) => {
    const received = await ctx.db
      .query("users")
      .withIndex("by_token_identifier", (q) => q.eq("tokenIdentifier", "demo-ficticio|received"))
      .unique();
    if (received === null) throw new Error("Falta el estudiante de apoyo de la solicitud recibida");
    const requests = await ctx.db
      .query("requests")
      .withIndex("by_student", (q) => q.eq("studentId", received._id))
      .collect();
    return { requests, realSpace: await ctx.db.get(realSpaceId) };
  });
  expect(after.requests.map((request) => request.accessNeeds)).toEqual(["Comunicación escrita"]);
  expect(after.realSpace?.accessConditions).toBe(realConditions);
  expect(await futureNeeds(t)).toBe("Más tiempo para comunicarme");
});

test("repetir la carga corrige la versión de necesidades aunque la copia ya esté al día", async () => {
  enableDemo();
  const t = convexTest(schema, modules);
  await t.mutation(internal.operations.demoAccess.seed, { accounts: ACCOUNTS });
  // Historial migrado con la necesidad anterior: la agenda evalúa las
  // atenciones con esta versión y las marcaría como «Requiere coordinación».
  await t.run(insertOldNeedVersions);
  expect(await futureNeeds(t)).toBe(OLD_ACCOMPANIMENT_NEEDS);

  await t.mutation(internal.operations.demoAccess.seed, { accounts: ACCOUNTS });
  expect(await futureNeeds(t)).toBe("Más tiempo para comunicarme");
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
  expect(await t.mutation(internal.operations.demoAccess.seed, { accounts: ACCOUNTS })).toEqual(
    NOTHING_NEW,
  );
  const after = await t.run(async (ctx) => ({
    users: await ctx.db.query("users").collect(),
    requests: (await ctx.db.query("requests").collect()).length,
  }));
  expect(after.users).toHaveLength(before.users);
  expect(after.requests).toBe(before.requests);
  const demoEmails = new Set(DEMO_ACCOUNTS.map(({ email }) => email));
  const demoProfiles = after.users.filter((user) => demoEmails.has(user.email));
  expect(demoProfiles).toHaveLength(DEMO_ACCOUNTS.length);
  expect(demoProfiles.every((user) => user.institutionalStatus === "enabled")).toBe(true);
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

test("el Administrador de prueba no habilita ni revoca una cuenta real", async () => {
  enableDemo();
  const t = convexTest(schema, modules);
  await t.mutation(internal.operations.demoAccess.seed, { accounts: ACCOUNTS });
  const realId = await t.run(
    async (ctx) =>
      await ctx.db.insert("users", {
        email: "persona.real@uct.cl",
        fullName: "Persona Real",
        role: "professional",
        institutionalStatus: "enabled",
        accountStatus: "active",
        tokenIdentifier: `${SITE}|persona-real`,
      }),
  );
  const admin = t.withIdentity(identityOf("admin"));
  await expect(
    admin.action(api.presentation.accounts.revokeAccount, { userId: realId }),
  ).rejects.toThrow("No autorizado");
  await expect(
    admin.action(api.presentation.accounts.enableAccount, { userId: realId }),
  ).rejects.toThrow("No autorizado");
  const real = await t.run(async (ctx) => await ctx.db.get(realId));
  expect(real?.institutionalStatus).toBe("enabled");
});

test("el Administrador de prueba no habilita a un practicante ni a un profesional de prueba reales", async () => {
  enableDemo();
  const t = convexTest(schema, modules);
  await t.mutation(internal.operations.demoAccess.seed, { accounts: ACCOUNTS });
  const insertPending = (email: string, role: "intern" | "professional") =>
    t.run(
      async (ctx) =>
        await ctx.db.insert("users", {
          email,
          fullName: "Persona Real",
          role,
          institutionalStatus: "pending",
          accountStatus: "active",
          tokenIdentifier: `${SITE}|${email}`,
        }),
    );
  const internId = await insertPending("practicante.real@alu.uct.cl", "intern");
  const testProfessionalId = await insertPending("profesional.real@alu.uct.cl", "professional");
  const admin = t.withIdentity(identityOf("admin"));

  await expect(
    admin.action(api.presentation.accounts.enableIntern, { userId: internId }),
  ).rejects.toThrow("No autorizado");
  await expect(
    admin.mutation(internal.operations.accounts.enableIntern, { userId: internId }),
  ).rejects.toThrow("No autorizado");
  await expect(
    admin.action(api.presentation.accounts.enableTestProfessional, {
      userId: testProfessionalId,
    }),
  ).rejects.toThrow("No autorizado");
  for (const id of [internId, testProfessionalId]) {
    const profile = await t.run(async (ctx) => await ctx.db.get(id));
    expect(profile?.institutionalStatus).toBe("pending");
  }
});

const PAGE = { numItems: 50, cursor: null };

/** Fecha civil a `days` días de hoy, en el formato de las consultas por rango. */
function civilDay(days: number) {
  return new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
}

test("la muestra deja estados distintos en las vistas de la Profesional", async () => {
  enableDemo();
  const t = convexTest(schema, modules);
  await t.mutation(internal.operations.demoAccess.seed, { accounts: ACCOUNTS });
  const professional = t.withIdentity(identityOf("professional"));

  const requests = await professional.query(api.presentation.requests.listAuthorizedRequests, {
    paginationOpts: PAGE,
  });
  expect(new Set(requests.page.map((request) => request.status))).toEqual(
    new Set([
      "under_review",
      "awaiting_information_or_acceptance",
      "accepted",
      "closed_without_accompaniment",
    ]),
  );
  const open = await professional.query(api.presentation.requests.listOpenRequests, {
    paginationOpts: PAGE,
  });
  expect(open.page).toHaveLength(1);

  const agenda = await professional.query(api.presentation.appointments.listAppointments, {
    from: civilDay(-21),
    to: civilDay(21),
    limit: 50,
    version: "v1",
  });
  expect(agenda.items.map((item) => item.status).sort()).toEqual([
    "cancelled_by_cereti",
    "completed",
    "completed",
    "completed",
    "completed",
    "no_show",
    "scheduled",
    "scheduled",
  ]);

  const interns = await professional.query(api.presentation.accounts.listInternAccounts, {
    paginationOpts: PAGE,
  });
  expect(interns.page.map((intern) => intern.institutionalStatus).sort()).toEqual([
    "enabled",
    "pending",
  ]);
});

test("el Estudiante de prueba tiene solicitudes, atenciones, avisos y privacidad", async () => {
  enableDemo();
  const t = convexTest(schema, modules);
  await t.mutation(internal.operations.demoAccess.seed, { accounts: ACCOUNTS });
  const student = t.withIdentity(identityOf("student"));

  const requests = await student.query(api.presentation.requests.listOwnRequests, {
    paginationOpts: PAGE,
  });
  expect(requests.page.map((request) => request.status).sort()).toEqual([
    "accepted",
    "awaiting_information_or_acceptance",
  ]);
  const appointments = await student.query(api.presentation.appointments.listAppointments, {
    from: civilDay(-21),
    to: civilDay(21),
    limit: 50,
    version: "v1",
  });
  expect(appointments.items).toHaveLength(4);
  const notifications = await student.query(api.presentation.notifications.listOwnNotifications, {
    paginationOpts: PAGE,
  });
  expect(notifications.page.length).toBeGreaterThan(0);
  const privacy = await student.query(api.presentation.privacy.listOwnPrivacyRequests, {
    paginationOpts: PAGE,
    version: "v1",
  });
  expect(privacy.page.map((request) => request.status)).toEqual(["resolved"]);
});

test("el Administrador ve privacidad en tres estados, salas y reportes sin suprimir todo", async () => {
  enableDemoWithHistory();
  const t = convexTest(schema, modules);
  await t.mutation(internal.operations.demoAccess.seed, { accounts: ACCOUNTS });
  const admin = t.withIdentity(identityOf("admin"));

  const privacy = await admin.query(api.presentation.privacy.listPrivacyRequests, {
    paginationOpts: PAGE,
    version: "v1",
  });
  expect(new Set(privacy.page.map((request) => request.status))).toEqual(
    new Set(["received", "in_review", "resolved"]),
  );
  const spaces = await t.run(async (ctx) => await ctx.db.query("spaces").collect());
  expect(spaces.map((space) => space.isActive).sort()).toEqual([false, true, true]);

  const report = await admin.query(api.presentation.reports.getAggregateReport, {
    from: civilDay(-70),
    to: civilDay(0),
  });
  const accepted = report.requests.rows.find((row) => row.status === "accepted");
  expect(accepted?.cell).toMatchObject({ suppressed: false });
  expect(report.requests.rows.some((row) => row.cell.suppressed)).toBe(true);
});

test("sin TEST_SEEDS_ENABLED la muestra no escribe historia en los reportes", async () => {
  enableDemo();
  const t = convexTest(schema, modules);
  await t.mutation(internal.operations.demoAccess.seed, { accounts: ACCOUNTS });

  const historyPeople = await t.run(async (ctx) =>
    (await ctx.db.query("users").collect()).filter((user) =>
      ["demo.historial@alu.uct.cl", "demo.profesional2@uct.cl"].includes(user.email),
    ),
  );
  expect(historyPeople).toEqual([]);
  const report = await t
    .withIdentity(identityOf("admin"))
    .query(api.presentation.reports.getAggregateReport, { from: civilDay(-70), to: civilDay(0) });
  // Sin la historia, ningún grupo con solicitudes alcanza el tamaño mínimo.
  expect(report.requests.rows.filter((row) => !row.cell.suppressed && row.cell.count > 0)).toEqual(
    [],
  );
});

test("la historia de los reportes no entra en la agenda ni las bandejas de la Profesional de prueba", async () => {
  enableDemoWithHistory();
  const t = convexTest(schema, modules);
  await t.mutation(internal.operations.demoAccess.seed, { accounts: ACCOUNTS });
  const professional = t.withIdentity(identityOf("professional"));

  const agenda = await professional.query(api.presentation.appointments.listAppointments, {
    from: civilDay(-70),
    to: civilDay(21),
    limit: 50,
    version: "v1",
  });
  expect(agenda.items).toHaveLength(8);
  const requests = await professional.query(api.presentation.requests.listAuthorizedRequests, {
    paginationOpts: PAGE,
  });
  expect(requests.page.map((request) => request.status)).not.toContain("cancelled");

  // La historia pertenece al profesional de apoyo, no a la Profesional de prueba.
  const owners = await t.run(async (ctx) => {
    const users = await ctx.db.query("users").collect();
    const historyStudent = users.find((user) => user.email === "demo.historial@alu.uct.cl");
    const appointments = await ctx.db.query("appointments").collect();
    return {
      demoProfessional: users.find(
        (user) => user.tokenIdentifier === identityOf("professional").tokenIdentifier,
      )?._id,
      history: appointments
        .filter((appointment) => appointment.studentId === historyStudent?._id)
        .map((appointment) => appointment.professionalId),
    };
  });
  expect(owners.history).toHaveLength(15);
  expect(owners.history).not.toContain(owners.demoProfessional);
});

test("las necesidades de cada atención pasada de la muestra rigen desde antes de su inicio", async () => {
  enableDemo();
  const t = convexTest(schema, modules);
  await t.mutation(internal.operations.demoAccess.seed, { accounts: ACCOUNTS });

  const uncovered = await t.run(async (ctx) => {
    const past = (await ctx.db.query("appointments").collect()).filter(
      (appointment) => appointment.startsAt < Date.now(),
    );
    const missing = [];
    for (const appointment of past) {
      const versions = await ctx.db
        .query("accompanimentNeeds")
        .withIndex("by_accompanimentId_and_validFrom", (q) =>
          q.eq("accompanimentId", appointment.accompanimentId),
        )
        .collect();
      if (!versions.some((version) => version.validFrom <= appointment.startsAt)) {
        missing.push(appointment._id);
      }
    }
    return { past: past.length, missing };
  });
  expect(uncovered.past).toBeGreaterThan(0);
  expect(uncovered.missing).toEqual([]);
});

test("la muestra se carga una sola vez y no encola correos", async () => {
  enableDemo();
  const t = convexTest(schema, modules);
  await t.mutation(internal.operations.demoAccess.seed, { accounts: ACCOUNTS });
  const count = () =>
    t.run(async (ctx) => ({
      appointments: (await ctx.db.query("appointments").collect()).length,
      privacy: (await ctx.db.query("privacyRequests").collect()).length,
    }));
  const before = await count();
  expect(await t.mutation(internal.operations.demoAccess.seed, { accounts: ACCOUNTS })).toEqual(
    NOTHING_NEW,
  );
  expect(await count()).toEqual(before);
  const deliveries = await t.run(
    async (ctx) => await ctx.db.query("notificationDeliveries").collect(),
  );
  expect(deliveries).toEqual([]);
});

test("cada cambio de la muestra queda en la bitácora con su actor", async () => {
  enableDemo();
  const t = convexTest(schema, modules);
  await t.mutation(internal.operations.demoAccess.seed, { accounts: ACCOUNTS });
  const actions = await t.run(async (ctx) =>
    (await ctx.db.query("appointmentAuditEvents").collect())
      .filter((event) => event.actorRole !== undefined)
      .map((event) => event.action),
  );
  const counts: Record<string, number> = {};
  for (const action of actions) counts[action] = (counts[action] ?? 0) + 1;
  // Una entrada por cada registro de `seedShowcase`: quitar uno rompe la prueba.
  expect(counts).toEqual({
    "request:created": 6,
    "request:taken": 6,
    "request:accepted": 3,
    "request:closed": 1,
    "request:info_requested": 1,
    "assignment:granted": 1,
    // La pausa y el cierre.
    "accompaniment:status_changed": 2,
    // El del Estudiante y los dos del historial del Practicante.
    "follow_up:saved": 3,
    "appointment:justification_submitted": 1,
    "privacy_request:submitted": 3,
    "privacy_request:review_started": 2,
    "privacy_request:resolved": 1,
  });
});
