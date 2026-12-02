// @vitest-environment jsdom
import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { ConvexError } from "convex/values";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { UNAUTHORIZED_ERROR_MESSAGE } from "../../../../../convex/domain/index.ts";
import type { Id } from "../../../../../convex/_generated/dataModel";
import { createAppRouter } from "../routes/router.tsx";
import type { WebSessionRole, WebSessionState } from "../session/session-state.ts";
import type { FollowUpHistoryPage } from "../shared/follow-up/follow-up-data.ts";
import type { AssignedAccompanimentsPage } from "./practitioner-accompaniments-data.ts";

/**
 * Pruebas de la vista de solo lectura del Practicante (TI2-116).
 *
 * Integración por el router real (incluye guards). Las páginas leen sus datos
 * de un módulo simulado con un store reactivo; aparte, el módulo real se prueba
 * contra `convex/react` simulado para fijar qué queries y argumentos usa. La
 * respuesta real la cubre la verificación manual contra el entorno ficticio de
 * TI2-30. Todos los datos son fixtures ficticios. La
 * autorización efectiva vive en Convex (cubierta por
 * `convex/tests/practitionerMinimization.test.ts`); acá se prueba que la
 * superficie muestra solo lo minimizado y traduce la denegación genérica.
 */

type AccompanimentView = AssignedAccompanimentsPage["items"][number];
type Outcome<T> = T | undefined | Error;

const store = vi.hoisted(() => {
  const listeners = new Set<() => void>();
  let version = 0;
  return {
    pages: new Map<string, unknown>(),
    details: new Map<string, unknown>(),
    followUps: new Map<string, unknown>(),
    appointments: new Map<string, unknown>(),
    appointmentDetails: new Map<string, unknown>(),
    afterCalls: [] as Array<string | undefined>,
    queries: [] as Array<{ name: string; args: unknown }>,
    subscribe: (listener: () => void) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getVersion: () => version,
    notify: () => {
      version += 1;
      listeners.forEach((listener) => listener());
    },
    reset() {
      this.pages.clear();
      this.details.clear();
      this.followUps.clear();
      this.appointments.clear();
      this.appointmentDetails.clear();
      this.afterCalls.length = 0;
      this.queries.length = 0;
      listeners.clear();
    },
  };
});

let mockedSession: WebSessionState;
let mockedPair: { session: WebSessionState; role: WebSessionRole } | undefined;

vi.mock("../shared/use-audited-access.ts", () => ({
  useAuditedSensitiveAccess: () => ({ status: "allowed", retry: () => {} }),
}));
vi.mock("convex/react", async () => {
  const { getFunctionName } = await import("convex/server");
  return {
    useQuery: (reference: Parameters<typeof getFunctionName>[0], args: unknown) => {
      store.queries.push({ name: getFunctionName(reference), args });
      return mockedSession;
    },
  };
});

vi.mock("../session/session-state", () => ({
  useSessionState: () => mockedSession,
  useSessionAndRole: () => mockedPair,
}));

vi.mock("./practitioner-accompaniments-data.ts", async (importOriginal) => {
  const original = await importOriginal<typeof import("./practitioner-accompaniments-data.ts")>();
  const { useSyncExternalStore } = await import("react");
  function resolve<T>(outcome: Outcome<T>): T | undefined {
    if (outcome instanceof Error) {
      throw outcome;
    }
    return outcome;
  }
  return {
    ...original,
    useAssignedAccompaniments: (after: string | undefined) => {
      useSyncExternalStore(store.subscribe, store.getVersion);
      store.afterCalls.push(after);
      return resolve(store.pages.get(after ?? "first") as Outcome<AssignedAccompanimentsPage>);
    },
    useAssignedAccompanimentDetail: (accompanimentId: string) => {
      useSyncExternalStore(store.subscribe, store.getVersion);
      return resolve(store.details.get(accompanimentId) as Outcome<AccompanimentView>);
    },
    // Sin atenciones configuradas el acompañamiento llega sin atenciones.
    useAssignedAppointments: (accompanimentId: string) => {
      useSyncExternalStore(store.subscribe, store.getVersion);
      return resolve(
        (store.appointments.get(accompanimentId) ?? {
          items: [],
          hasMore: false,
          nextCursor: null,
          version: "v1",
        }) as Outcome<ReturnType<typeof original.useAssignedAppointments>>,
      );
    },
    useAssignedAppointment: (appointmentId: string) => {
      useSyncExternalStore(store.subscribe, store.getVersion);
      return resolve(
        store.appointmentDetails.get(appointmentId) as Outcome<
          ReturnType<typeof original.useAssignedAppointment>
        >,
      );
    },
  };
});

// El historial de seguimiento lee su propia query: sin registro configurado
// llega vacío, como un acompañamiento sin atenciones con seguimiento.
vi.mock("../shared/follow-up/follow-up-data.ts", async (importOriginal) => {
  const original = await importOriginal<typeof import("../shared/follow-up/follow-up-data.ts")>();
  return {
    ...original,
    useFollowUpHistory: (accompanimentId: string) =>
      store.followUps.get(accompanimentId) ?? {
        items: [],
        hasMore: false,
        nextCursor: null,
        version: "v1",
      },
  };
});

vi.mock("../../infrastructure/auth/auth-client", () => ({
  authClient: { useSession: () => ({ isPending: false }) },
}));

vi.mock("../../infrastructure/convex/convex-client", () => ({
  convexUrl: "https://test.convex.cloud",
  convexSiteUrl: "https://test.convex.site",
  isBackendConfigured: true,
  convexClient: {},
}));

const SESION_PRACTICANTE: WebSessionState = {
  status: "authenticated",
  email: "practicante@uct.cl",
  name: "Practicante Ficticio",
  population: "personal",
};

const PAR_PRACTICANTE = {
  session: SESION_PRACTICANTE,
  role: { status: "authenticated", role: "intern", email: "practicante@uct.cl" },
} as const;

const OBJETIVO_1 = "Objetivo ficticio uno";
const OBJETIVO_2 = "Objetivo ficticio dos";
const NECESIDAD_SENSIBLE = "Necesidad ficticia que no debe verse";

function minimizado(id: string, objective: string): AccompanimentView {
  return {
    _id: id as Id<"accompaniments">,
    status: "active",
    objective,
    view: "minimized",
  };
}

/** Vista completa ficticia: verifica que la superficie no propaga campos fuera de lo minimizado. */
function completo(id: string, objective: string): AccompanimentView {
  return {
    _id: id as Id<"accompaniments">,
    studentId: "stu-ficticio" as Id<"users">,
    status: "paused",
    objective,
    accessNeeds: NECESIDAD_SENSIBLE,
    referenceCode: "CER-7KQ2-M9XD",
    view: "full",
  };
}

function pagina(
  items: AccompanimentView[],
  hasMore = false,
  lastId: string | null = items.at(-1)?._id ?? null,
): AssignedAccompanimentsPage {
  return { items, hasMore, lastId: lastId as Id<"accompaniments"> | null };
}

const DENEGADO = new ConvexError(UNAUTHORIZED_ERROR_MESSAGE);

function setPage(after: string | undefined, outcome: Outcome<AssignedAccompanimentsPage>) {
  store.pages.set(after ?? "first", outcome);
}

function setDetail(id: string, outcome: Outcome<AccompanimentView>) {
  store.details.set(id, outcome);
}

function update(change: () => void) {
  act(() => {
    change();
    store.notify();
  });
}

function renderAt(path: string) {
  const router = createAppRouter({
    history: createMemoryHistory({ initialEntries: [path] }),
  });
  render(<RouterProvider router={router} />);
  return { router };
}

beforeEach(() => {
  store.reset();
  mockedSession = SESION_PRACTICANTE;
  mockedPair = PAR_PRACTICANTE;
  vi.spyOn(console, "error").mockImplementation(() => {});
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("listado asignado del Practicante (TI2-116)", () => {
  test("muestra carga mientras el Backend responde", async () => {
    renderAt("/practicante/acompanamientos");

    expect(await screen.findByRole("heading", { name: "Acompañamientos asignados" })).toBeDefined();
    expect(screen.getByRole("status").textContent).toContain("Cargando tus acompañamientos");
  });

  test("renderiza solo estado y objetivo, con enlace al detalle", async () => {
    setPage(undefined, pagina([minimizado("acc-1", OBJETIVO_1), completo("acc-2", OBJETIVO_2)]));
    renderAt("/practicante/acompanamientos");

    const link = await screen.findByRole("link", { name: /Objetivo ficticio uno/ });
    expect(link.getAttribute("href")).toBe("/practicante/acompanamientos/acc-1");
    expect(screen.getByText(OBJETIVO_2)).toBeDefined();
    expect(screen.getByText("Activo")).toBeDefined();
    expect(document.body.textContent).not.toContain(NECESIDAD_SENSIBLE);
    expect(document.body.textContent).not.toContain("stu-ficticio");
    expect(screen.queryByRole("button", { name: /Tomar|Cargar más/ })).toBeNull();
  });

  test("cuenta habilitada sin asignación ve el vacío", async () => {
    setPage(undefined, pagina([]));
    renderAt("/practicante/acompanamientos");

    expect(await screen.findByText("No tienes acompañamientos asignados.")).toBeDefined();
    expect(screen.queryAllByRole("listitem")).toHaveLength(0);
  });

  test("la denegación del Backend se muestra sin filtrar existencia", async () => {
    setPage(undefined, DENEGADO);
    renderAt("/practicante/acompanamientos");

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe("No tienes acceso a acompañamientos asignados.");
    expect(screen.queryByRole("button", { name: "Reintentar" })).toBeNull();
  });

  test("un error técnico ofrece reintento acotado a la sección", async () => {
    setPage(undefined, new Error("fallo técnico ficticio"));
    renderAt("/practicante/acompanamientos");

    expect((await screen.findByRole("alert")).textContent).toContain(
      "No pudimos cargar tus acompañamientos asignados",
    );
    expect(document.body.textContent).not.toContain("fallo técnico ficticio");
    setPage(undefined, pagina([minimizado("acc-1", OBJETIVO_1)]));
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByText(OBJETIVO_1)).toBeDefined();
  });

  test("Cargar más pide la página siguiente con el cursor del Backend", async () => {
    setPage(undefined, pagina([minimizado("acc-1", OBJETIVO_1)], true));
    renderAt("/practicante/acompanamientos");

    const button = await screen.findByRole("button", { name: "Cargar más" });
    button.focus();
    fireEvent.click(button);
    expect(store.afterCalls).toContain("acc-1");
    const pending = screen.getByRole("button", { name: "Cargando…" });
    expect(pending.getAttribute("aria-disabled")).toBe("true");
    expect(pending.hasAttribute("disabled")).toBe(false);
    expect(document.activeElement).toBe(pending);

    update(() => setPage("acc-1", pagina([minimizado("acc-2", OBJETIVO_2)])));
    const newRow = await screen.findByRole("link", { name: /Objetivo ficticio dos/ });
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
    expect(screen.queryByRole("button", { name: /Cargar/ })).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(newRow));
  });

  test("con más páginas por cargar, el foco también pasa a la primera fila nueva", async () => {
    setPage(undefined, pagina([minimizado("acc-1", OBJETIVO_1)], true));
    setPage("acc-1", pagina([minimizado("acc-2", OBJETIVO_2)], true));
    renderAt("/practicante/acompanamientos");

    fireEvent.click(await screen.findByRole("button", { name: "Cargar más" }));
    const newRow = await screen.findByRole("link", { name: /Objetivo ficticio dos/ });
    await waitFor(() => expect(document.activeElement).toBe(newRow));
    expect(screen.getByRole("button", { name: "Cargar más" })).toBeDefined();
  });

  test("la fila muestra la acción de abrir el detalle", async () => {
    setPage(undefined, pagina([minimizado("acc-1", OBJETIVO_1)]));
    renderAt("/practicante/acompanamientos");

    const link = await screen.findByRole("link", { name: /Objetivo ficticio uno/ });
    expect(link.textContent).toContain("Ver detalle");
  });

  test("una revocación reactiva retira la fila del listado", async () => {
    setPage(undefined, pagina([minimizado("acc-1", OBJETIVO_1), minimizado("acc-2", OBJETIVO_2)]));
    renderAt("/practicante/acompanamientos");
    await screen.findByText(OBJETIVO_2);

    update(() => setPage(undefined, pagina([minimizado("acc-1", OBJETIVO_1)])));
    await waitFor(() => expect(screen.queryByText(OBJETIVO_2)).toBeNull());
    expect(screen.getByText(OBJETIVO_1)).toBeDefined();
  });

  test("el Profesional no entra al portal del Practicante", async () => {
    mockedPair = {
      session: SESION_PRACTICANTE,
      role: { status: "authenticated", role: "professional", email: "practicante@uct.cl" },
    };
    setPage(undefined, pagina([minimizado("acc-1", OBJETIVO_1)]));
    const { router } = renderAt("/practicante/acompanamientos");

    await waitFor(() => expect(router.state.location.pathname).toBe("/denegado"));
    expect(screen.queryByText(OBJETIVO_1)).toBeNull();
  });
});

describe("detalle minimizado del Practicante (TI2-116)", () => {
  test("muestra estado y objetivo en solo lectura, sin acciones profesionales", async () => {
    setDetail("acc-1", completo("acc-1", OBJETIVO_1));
    renderAt("/practicante/acompanamientos/acc-1");

    const heading = await screen.findByRole("heading", { name: "Detalle del acompañamiento" });
    await waitFor(() => expect(document.activeElement).toBe(heading));
    expect(await screen.findByText(OBJETIVO_1)).toBeDefined();
    expect(screen.getByText("Pausado")).toBeDefined();
    expect(screen.getByText(/Vista de solo lectura/)).toBeDefined();
    expect(document.body.textContent).not.toContain(NECESIDAD_SENSIBLE);
    expect(document.body.textContent).not.toContain("Necesidades de acceso");
    expect(document.body.textContent).not.toContain("stu-ficticio");
    expect(within(screen.getByRole("main")).queryAllByRole("button")).toHaveLength(0);
    expect(
      screen.getByRole("link", { name: "Volver a acompañamientos" }).getAttribute("href"),
    ).toBe("/practicante/acompanamientos");
  });

  test("muestra acuerdos, tareas y próximos pasos del seguimiento, sin nota interna", async () => {
    setDetail("acc-1", minimizado("acc-1", OBJETIVO_1));
    const seguimiento: FollowUpHistoryPage = {
      items: [
        {
          appointmentId: "app-1",
          appointmentStatus: "completed",
          appointmentStartsAt: Date.UTC(2026, 10, 2, 13),
          agreements: [{ description: "Acuerdo ficticio compartido" }],
          tasks: [{ description: "Tarea ficticia", responsible: "student", status: "pending" }],
          nextSteps: "Próximo paso ficticio",
          version: "v1",
          view: "minimized",
        },
      ],
      hasMore: false,
      nextCursor: null,
      version: "v1",
    };
    store.followUps.set("acc-1", seguimiento);
    renderAt("/practicante/acompanamientos/acc-1");

    expect(await screen.findByRole("heading", { name: "Historial de seguimiento" })).toBeDefined();
    expect(screen.getByText("Acuerdo ficticio compartido")).toBeDefined();
    expect(screen.getByText("Tarea ficticia")).toBeDefined();
    expect(screen.getByText("Próximo paso ficticio")).toBeDefined();
    expect(document.body.textContent).not.toContain("Nota interna");
    expect(document.body.textContent).not.toContain("Se comparte con el estudiante");
    expect(screen.queryByRole("link", { name: "Ver la atención" })).toBeNull();
  });

  test("sin seguimientos explica que los registra el Profesional a cargo", async () => {
    setDetail("acc-1", minimizado("acc-1", OBJETIVO_1));
    renderAt("/practicante/acompanamientos/acc-1");

    expect(
      await screen.findByText("Este acompañamiento todavía no tiene seguimientos."),
    ).toBeDefined();
    expect(
      screen.getByText("El Profesional a cargo registra el seguimiento después de cada atención."),
    ).toBeDefined();
  });

  test("otra cuenta o un acompañamiento inexistente reciben la misma denegación", async () => {
    setDetail("acc-ajeno", DENEGADO);
    renderAt("/practicante/acompanamientos/acc-ajeno");

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toBe("No tienes acceso a este acompañamiento.");
    expect(screen.queryByRole("button", { name: "Reintentar" })).toBeNull();
  });

  test("revocar la asignación con la URL abierta reemplaza el contenido por la denegación", async () => {
    setDetail("acc-1", minimizado("acc-1", OBJETIVO_1));
    renderAt("/practicante/acompanamientos/acc-1");
    await screen.findByText(OBJETIVO_1);

    update(() => setDetail("acc-1", DENEGADO));
    expect((await screen.findByRole("alert")).textContent).toBe(
      "No tienes acceso a este acompañamiento.",
    );
    expect(screen.queryByText(OBJETIVO_1)).toBeNull();
  });
});

const ATENCION_MINIMIZADA = {
  id: "app-1",
  status: "scheduled",
  startAt: Date.UTC(2026, 11, 3, 17),
  endAt: Date.UTC(2026, 11, 3, 18),
  modality: "online",
  needsCoordination: false,
  view: "minimized",
} as const;

describe("atenciones del acompañamiento asignado", () => {
  test("el detalle lista las atenciones y cada una enlaza a su detalle", async () => {
    setDetail("acc-1", minimizado("acc-1", OBJETIVO_1));
    store.appointments.set("acc-1", {
      items: [ATENCION_MINIMIZADA],
      hasMore: false,
      nextCursor: null,
      version: "v1",
    });
    renderAt("/practicante/acompanamientos/acc-1");

    const section = await screen.findByRole("region", { name: "Atenciones" });
    const link = within(section).getByRole("link");
    expect(link.getAttribute("href")).toBe("/practicante/atenciones/app-1");
    expect(link.textContent).toContain("Programada");
    expect(link.textContent).toContain("En línea");
  });

  test("sin atenciones en la ventana muestra un estado vacío", async () => {
    setDetail("acc-1", minimizado("acc-1", OBJETIVO_1));
    renderAt("/practicante/acompanamientos/acc-1");

    expect(await screen.findByText("No hay atenciones en estas fechas.")).toBeDefined();
  });

  test("el detalle de la atención muestra solo estado, fecha y modalidad", async () => {
    store.appointmentDetails.set("app-1", ATENCION_MINIMIZADA);
    renderAt("/practicante/atenciones/app-1");

    expect(await screen.findByRole("heading", { name: "Detalle de la atención" })).toBeDefined();
    expect(screen.getByText("Programada")).toBeDefined();
    expect(screen.getByText("En línea")).toBeDefined();
    expect(within(screen.getByRole("main")).queryAllByRole("button")).toHaveLength(0);
    expect(document.body.textContent).not.toContain("meet.google.com");
  });

  test("una atención sin acceso se deniega sin detalles", async () => {
    store.appointmentDetails.set("app-9", DENEGADO);
    renderAt("/practicante/atenciones/app-9");

    expect(await screen.findByText("No tienes acceso a esta atención.")).toBeDefined();
  });
});

describe("cableado de queries del Practicante (TI2-116)", () => {
  test("solo consulta el listado asignado y el detalle, nunca notas internas", async () => {
    const actual = await vi.importActual<typeof import("./practitioner-accompaniments-data.ts")>(
      "./practitioner-accompaniments-data.ts",
    );

    renderHook(() => actual.useAssignedAccompaniments(undefined));
    renderHook(() => actual.useAssignedAccompaniments("acc-1"));
    renderHook(() => actual.useAssignedAccompanimentDetail("acc-2"));
    renderHook(() => actual.useAssignedAppointment("app-1"));

    expect(store.queries).toEqual([
      {
        name: "presentation/accompaniments:listAssignedAccompaniments",
        args: { limit: actual.ASSIGNED_PAGE_SIZE, after: undefined },
      },
      {
        name: "presentation/accompaniments:listAssignedAccompaniments",
        args: { limit: actual.ASSIGNED_PAGE_SIZE, after: "acc-1" },
      },
      {
        name: "presentation/accompaniments:getAccompaniment",
        args: { accompanimentId: "acc-2" },
      },
      {
        name: "presentation/appointments:getAppointment",
        args: { appointmentId: "app-1", version: "v1" },
      },
    ]);
  });
});
