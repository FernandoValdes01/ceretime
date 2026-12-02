import { getFunctionName } from "convex/server";

import { api } from "../../../convex/_generated/api";

const demoModules = [
  "demo-administrator-accounts-adapter",
  "demo-professional-review-adapter",
  "demo-professional-agenda-reader",
  "demo-student-availability-adapter",
  "demo-professional-accompaniment-reader",
  "demo-professional-accompaniment-data",
  "demo-intern-accompaniment-reader",
  "demo-student-area-reader",
  "demo-student-request-submitter",
  "demo-student-area-store",
] as const;

const accompaniment = {
  _id: "accompaniments:1",
  status: "active",
  objective: "Apoyo en evaluaciones",
  view: "minimized",
};

type Composition = typeof import("../src/composition/mobile-dependencies");

// Carga una composición aislada y registra qué adaptadores construye.
function loadComposition({
  siteUrl,
  runtime = "test",
}: {
  siteUrl: string | undefined;
  runtime?: "test" | "production";
}) {
  const demoFactories = new Map<string, jest.Mock>();
  const query = jest.fn();
  const mutation = jest.fn();
  const createClient = jest.fn(() => ({ query, mutation }));
  let composition!: Composition;
  const previous = {
    NODE_ENV: process.env.NODE_ENV,
    EXPO_PUBLIC_CONVEX_SITE_URL: process.env.EXPO_PUBLIC_CONVEX_SITE_URL,
    EXPO_PUBLIC_CONVEX_URL: process.env.EXPO_PUBLIC_CONVEX_URL,
  };
  if (siteUrl === undefined) delete process.env.EXPO_PUBLIC_CONVEX_SITE_URL;
  else process.env.EXPO_PUBLIC_CONVEX_SITE_URL = siteUrl;
  if (siteUrl === undefined) delete process.env.EXPO_PUBLIC_CONVEX_URL;
  else process.env.EXPO_PUBLIC_CONVEX_URL = "https://example.convex.cloud";
  process.env.NODE_ENV = runtime;
  try {
    jest.isolateModules(() => {
      for (const name of demoModules) {
        jest.doMock(`../src/infrastructure/${name}`, () => {
          const actual = jest.requireActual(`../src/infrastructure/${name}`);
          return Object.fromEntries(
            Object.entries(actual).map(([key, value]) => {
              if (typeof value !== "function" || !key.startsWith("create")) return [key, value];
              const spy = jest.fn(value as (...args: unknown[]) => unknown);
              demoFactories.set(`${name}:${key}`, spy);
              return [key, spy];
            }),
          );
        });
      }
      jest.doMock("../src/infrastructure/convex-client", () => ({
        ...jest.requireActual("../src/infrastructure/convex-client"),
        createMobileConvexClient: createClient,
      }));
      composition = require("../src/composition/mobile-dependencies");
    });
  } finally {
    for (const [variable, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[variable];
      else process.env[variable] = value;
    }
  }
  return { composition, demoFactories, query, mutation, createClient };
}

function loadInstitutionalComposition() {
  return loadComposition({ siteUrl: "https://example.convex.site" });
}

afterEach(() => jest.resetModules());

describe("composición con ingreso institucional", () => {
  test("no crea los adaptadores demo que ya tienen reemplazo real", () => {
    const { composition, demoFactories } = loadInstitutionalComposition();

    expect(composition.authMode).toBe("institutional");
    const created = [...demoFactories].filter(([, factory]) => factory.mock.calls.length > 0);
    expect(created.map(([name]) => name)).toEqual([]);
  });

  test("el lector estudiantil toma la identidad de la sesión del servidor en cada lectura", async () => {
    const { composition, query } = loadInstitutionalComposition();
    query.mockImplementation(async (fn) => {
      const name = getFunctionName(fn);
      if (name === getFunctionName(api.presentation.session.getSessionWithRole)) {
        return {
          session: { status: "authenticated", name: "Ana Estudiante" },
          role: { status: "authenticated", role: "student", email: "ana@alu.uct.cl" },
        };
      }
      return { page: [], isDone: true, continueCursor: "" };
    });

    const snapshot = await composition.mobileDependencies.studentAreaReader.readStudentArea();

    expect(snapshot).toEqual({
      student: { id: "ana@alu.uct.cl", displayName: "Ana Estudiante", email: "ana@alu.uct.cl" },
      requests: [],
      accompaniments: [],
    });
  });

  test("sin sesión autenticada el lector estudiantil se rechaza como acceso denegado", async () => {
    const { composition, query } = loadInstitutionalComposition();
    query.mockResolvedValue({
      session: { status: "unauthenticated" },
      role: { status: "unauthenticated" },
    });

    await expect(
      composition.mobileDependencies.studentAreaReader.readStudentArea(),
    ).rejects.toMatchObject({ code: "unauthorized" });
    expect(query).toHaveBeenCalledTimes(1);
  });

  test("el Practicante, el Profesional y el Administrador consultan Convex", async () => {
    const { composition, query } = loadInstitutionalComposition();
    query.mockResolvedValue({ items: [accompaniment], hasMore: false, lastId: null });

    const intern =
      await composition.mobileDependencies.internAccompanimentReader.readAssignedAccompaniments(
        "practicante@uct.cl",
      );
    const professional =
      await composition.mobileDependencies.professionalAccompanimentReader.readAccompaniments();

    expect(intern).toEqual([
      {
        id: "accompaniments:1",
        objective: "Apoyo en evaluaciones",
        status: "active",
        view: "minimized",
      },
    ]);
    expect(professional).toHaveLength(1);
    expect(query.mock.calls.map(([fn]) => getFunctionName(fn))).toEqual([
      getFunctionName(api.presentation.accompaniments.listAssignedAccompaniments),
      getFunctionName(api.presentation.accompaniments.listAssignedAccompaniments),
    ]);

    query.mockResolvedValue({ page: [], isDone: true, continueCursor: "" });
    await composition.mobileDependencies.administratorAccountsPort.readStaffAccounts(
      "professional",
    );
    expect(getFunctionName(query.mock.calls.at(-1)![0])).toBe(
      getFunctionName(api.presentation.accounts.listAccounts),
    );
  });

  test("la agenda del Profesional consulta Convex en modo institucional", async () => {
    const { composition, query, mutation } = loadInstitutionalComposition();

    query.mockResolvedValue({ items: [], hasMore: false, nextCursor: null });
    const agenda =
      await composition.mobileDependencies.professionalAgendaReader.readProfessionalAgenda();

    expect(agenda.appointments).toEqual([]);
    expect(getFunctionName(query.mock.calls[0]![0])).toBe(
      getFunctionName(api.presentation.appointments.listAppointments),
    );
    expect(mutation).not.toHaveBeenCalled();
  });

  test("un arranque sin URLs explícitas rechaza la configuración", () => {
    expect(() => loadComposition({ siteUrl: undefined, runtime: "production" })).toThrow(
      "Configura EXPO_PUBLIC_CONVEX_URL y EXPO_PUBLIC_CONVEX_SITE_URL",
    );
  });

  test("reutiliza el cliente configurado sin recrear los adaptadores", () => {
    const { composition, createClient } = loadComposition({
      siteUrl: "https://example.convex.site",
      runtime: "production",
    });
    const { studentAreaReader } = composition.mobileDependencies;
    expect(composition.getMobileConvexClient()).toBe(composition.getMobileConvexClient());
    expect(composition.mobileDependencies.studentAreaReader).toBe(studentAreaReader);
    expect(createClient).toHaveBeenCalledTimes(1);
    expect(createClient).toHaveBeenCalledWith(
      "https://example.convex.cloud",
      expect.objectContaining({ getAuthToken: expect.any(Function) }),
    );
  });

  test("Jest puede crear adaptadores con datos ficticios", () => {
    const { composition, demoFactories } = loadComposition({ siteUrl: undefined });

    expect(composition.authMode).toBe("demo");
    const created = [...demoFactories].filter(([, factory]) => factory.mock.calls.length > 0);
    expect(created.map(([name]) => name)).toEqual(
      expect.arrayContaining([
        "demo-student-area-reader:createDemoStudentAreaReader",
        "demo-administrator-accounts-adapter:createDemoAdministratorAccountsAdapter",
        "demo-intern-accompaniment-reader:createDemoInternAccompanimentReader",
        "demo-professional-review-adapter:createDemoProfessionalReviewAdapter",
      ]),
    );
  });
});
