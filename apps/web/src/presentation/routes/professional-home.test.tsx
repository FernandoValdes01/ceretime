// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import type { AgendaAppointment, AgendaPort } from "../../application/agenda/agenda-port.ts";
import type { Id } from "../../../../../convex/_generated/dataModel";
import type { AssignedAccompanimentsPage } from "../gestion/practitioner-accompaniments-data.ts";
import { setAgendaPortForTests } from "../gestion/professional-agenda-data.ts";
import type { WebSessionAndRole, WebSessionState } from "../session/session-state.ts";
import { HOME_PREVIEW_LIMIT } from "./professional-home-data.ts";
import { createAppRouter } from "./router.tsx";

/**
 * Inicios del Profesional y del Practicante (TI2-177).
 *
 * Cada bloque resume una sección con su propia lectura: la agenda por el
 * puerto común, la bandeja de triage y los acompañamientos por sus queries.
 * Estas pruebas fijan el contenido de los tres bloques (datos, vacío y error),
 * el tope de filas, el portal al que enlaza cada tarjeta y que el Practicante
 * no consulta secciones que no le corresponden.
 */

const homeMocks = vi.hoisted(() => {
  type Outcome = unknown | Error;
  return {
    requests: undefined as Outcome,
    accompaniments: undefined as Outcome,
    requestCalls: 0,
    requestArgs: undefined as unknown,
    accompanimentCalls: 0,
    reset() {
      this.requests = undefined;
      this.accompaniments = undefined;
      this.requestCalls = 0;
      this.requestArgs = undefined;
      this.accompanimentCalls = 0;
    },
  };
});

const sessionMocks = vi.hoisted(() => {
  let session: WebSessionState = undefined;
  let pair: WebSessionAndRole = undefined;
  return {
    getSession: () => session,
    getPair: () => pair,
    set(next: WebSessionAndRole) {
      pair = next;
      session = next?.session;
    },
    reset() {
      session = undefined;
      pair = undefined;
    },
  };
});

vi.mock("convex/react", async () => {
  const { getFunctionName } = await import("convex/server");
  function resolve<T>(outcome: T | Error | undefined): T | undefined {
    if (outcome instanceof Error) {
      throw outcome;
    }
    return outcome;
  }
  return {
    useAction: () => vi.fn(),
    useQuery: (reference: Parameters<typeof getFunctionName>[0], args?: unknown) => {
      const name = getFunctionName(reference);
      if (name === "presentation/requests:listOpenRequests") {
        homeMocks.requestCalls += 1;
        homeMocks.requestArgs = args;
        return resolve(homeMocks.requests);
      }
      if (name === "presentation/accompaniments:listAssignedAccompaniments") {
        homeMocks.accompanimentCalls += 1;
        return resolve(homeMocks.accompaniments);
      }
      return undefined;
    },
  };
});

vi.mock("../session/session-state", () => ({
  useSessionState: () => sessionMocks.getSession(),
  useSessionAndRole: () => sessionMocks.getPair(),
}));

vi.mock("../../infrastructure/auth/auth-client", () => ({
  authClient: { useSession: () => ({ isPending: false }), signOut: vi.fn() },
}));

vi.mock("../../infrastructure/convex/convex-client", () => ({
  convexUrl: "https://test.convex.cloud",
  convexSiteUrl: "https://test.convex.site",
  isBackendConfigured: true,
  convexClient: {},
}));

const SESION_PRO: WebSessionState = {
  status: "authenticated",
  email: "pro@uct.cl",
  name: "Profesional Ficticio",
  population: "personal",
};

const PAR_PRO: WebSessionAndRole = {
  session: SESION_PRO,
  role: { status: "authenticated", role: "professional", email: "pro@uct.cl" },
};

const SESION_INTERN: WebSessionState = {
  status: "authenticated",
  email: "intern@uct.cl",
  name: "Practicante Ficticio",
  population: "personal",
};

const PAR_INTERN: WebSessionAndRole = {
  session: SESION_INTERN,
  role: { status: "authenticated", role: "intern", email: "intern@uct.cl" },
};

const ESPACIO = {
  id: "esp-1",
  campus: "Campus San Juan Pablo II",
  building: "Edificio A",
  floor: "Piso 1",
  room: "Sala 101",
  accessConditions: "Acceso con rampa.",
  arrivalInstructions: "Entrar por la puerta principal.",
  version: "v1",
} as const;

const ETIQUETA_ESPACIO = "Campus San Juan Pablo II · Edificio A · Piso 1 · Sala 101";

/** Atención futura: entra en «Próximas atenciones» sin depender del reloj real. */
function atencionFutura(id: string): AgendaAppointment {
  return {
    id,
    status: "scheduled",
    modality: "inPerson",
    spaceId: ESPACIO.id,
    startAt: Date.UTC(2099, 0, 5, 14, 0),
    endAt: Date.UTC(2099, 0, 5, 15, 0),
  };
}

function atencionPasada(id: string): AgendaAppointment {
  return {
    id,
    status: "completed",
    modality: "inPerson",
    spaceId: ESPACIO.id,
    startAt: Date.UTC(2020, 0, 5, 14, 0),
    endAt: Date.UTC(2020, 0, 5, 15, 0),
  };
}

function solicitud(id: string) {
  return {
    _id: id,
    studentId: "estudiante-ficticio",
    status: "received" as const,
    createdAt: Date.UTC(2098, 11, 1, 12, 0),
  };
}

function paginaSolicitudes(items: ReturnType<typeof solicitud>[], done: boolean) {
  return { page: items, isDone: done, continueCursor: "c1" };
}

function acompanamiento(id: string, objective: string) {
  return {
    _id: id as Id<"accompaniments">,
    status: "active" as const,
    objective,
    view: "minimized" as const,
  };
}

function paginaAsignados(items: ReturnType<typeof acompanamiento>[]): AssignedAccompanimentsPage {
  return { items, hasMore: false, lastId: items.at(-1)?._id ?? null };
}

type AgendaResponses = {
  appointments: ReadonlyArray<AgendaAppointment> | Error;
  spaces?: ReadonlyArray<typeof ESPACIO> | Error;
};

/** Puerto mínimo de la agenda: solo lo que leen el inicio y sus etiquetas. */
function puertoAgenda(responses: AgendaResponses) {
  let appointmentCalls = 0;
  const port: AgendaPort = {
    findBookingProfessionals: () => Promise.resolve({ status: "none" }),
    searchSlots: () => Promise.resolve({ status: "empty" }),
    reserveSlot: () =>
      Promise.resolve({
        status: "error",
        error: { code: "no_availability", message: "No disponible." },
      }),
    cancelReservation: () => Promise.resolve({ status: "denied" }),
    rescheduleAppointment: () => Promise.resolve({ status: "denied" }),
    submitAppointmentJustification: () => Promise.resolve({ status: "denied" }),
    reviewAppointmentJustification: () => Promise.resolve({ status: "reviewed" }),
    getOnlineAccess: () => Promise.resolve({ status: "not_applicable" }),
    setOnlineAccessLink: () => Promise.resolve({ status: "saved" }),
    getAppointmentCalendarFile: () => Promise.resolve({ status: "denied" }),
    listAvailability: () => Promise.resolve({ status: "empty" }),
    saveBlock: () => Promise.resolve({ status: "denied" }),
    saveException: () => Promise.resolve({ status: "denied" }),
    updateBlock: () => Promise.resolve({ status: "denied" }),
    setBlockActive: () => Promise.resolve({ status: "denied" }),
    removeException: () => Promise.resolve({ status: "denied" }),
    listAppointments: () => {
      appointmentCalls += 1;
      const next = responses.appointments;
      if (next instanceof Error) {
        return Promise.reject(next);
      }
      return Promise.resolve(
        next.length === 0 ? { status: "empty" } : { status: "ok", appointments: next },
      );
    },
    getAppointment: () => Promise.resolve({ status: "denied" }),
    changeAppointmentStatus: () => Promise.resolve({ status: "denied" }),
    listSpaces: () => {
      const next = responses.spaces;
      if (next instanceof Error) {
        return Promise.reject(next);
      }
      return Promise.resolve(
        next === undefined || next.length === 0
          ? { status: "empty" }
          : { status: "ok", spaces: next },
      );
    },
    saveSpace: () => Promise.resolve({ status: "denied" }),
    setSpaceActive: () => Promise.resolve({ status: "denied" }),
  };
  return { port, appointmentCalls: () => appointmentCalls };
}

function renderAt(path: string) {
  const router = createAppRouter({
    history: createMemoryHistory({ initialEntries: [path] }),
  });
  render(<RouterProvider router={router} />);
}

/** Sección de un bloque del inicio, desde su título. */
async function bloque(nombre: string): Promise<HTMLElement> {
  const heading = await screen.findByRole("heading", { name: nombre });
  return heading.closest("section") as HTMLElement;
}

beforeEach(() => {
  vi.stubEnv("VITE_CONVEX_URL", "https://test.convex.cloud");
  vi.stubEnv("VITE_CONVEX_SITE_URL", "https://test.convex.site");
  sessionStorage.clear();
  sessionMocks.reset();
  homeMocks.reset();
  setAgendaPortForTests(null);
});

afterEach(() => {
  cleanup();
  setAgendaPortForTests(null);
});

describe("inicio del Profesional (TI2-177)", () => {
  test("resume agenda, bandeja y acompañamientos con el tope de cada bloque", async () => {
    sessionMocks.set(PAR_PRO);
    setAgendaPortForTests(
      puertoAgenda({
        appointments: [atencionFutura("aten-1"), atencionPasada("aten-vieja")],
        spaces: [ESPACIO],
      }).port,
    );
    homeMocks.requests = paginaSolicitudes(
      [solicitud("req-1"), solicitud("req-2"), solicitud("req-3")],
      false,
    );
    homeMocks.accompaniments = paginaAsignados([
      acompanamiento("acompanamiento-1", "Acompañar a la biblioteca."),
      acompanamiento("acompanamiento-2", "Acompañar al laboratorio."),
      acompanamiento("acompanamiento-3", "Acompañar al casino."),
      acompanamiento("acompanamiento-4", "Acompañar a la sala de estudio."),
      acompanamiento("acompanamiento-5", "Acompañar al auditorio."),
    ]);

    renderAt("/profesional");

    const agenda = await bloque("Próximas atenciones");
    const enlaceAtencion = await within(agenda).findByRole("link", { name: /Ver detalle/ });
    expect(enlaceAtencion.getAttribute("href")).toBe("/profesional/agenda/aten-1");
    expect(within(agenda).getByText(ETIQUETA_ESPACIO, { exact: false })).toBeDefined();
    // La atención pasada no entra en «Próximas», aunque la agenda la entregue.
    expect(within(agenda).queryByText(/2020/)).toBeNull();

    const bandeja = await bloque("Solicitudes por revisar");
    expect(await within(bandeja).findAllByText("Solicitud de acompañamiento")).toHaveLength(3);
    // La bandeja no recorta filas: el tope se pide al Backend en la página.
    expect(homeMocks.requestArgs).toEqual({
      paginationOpts: { numItems: HOME_PREVIEW_LIMIT, cursor: null },
    });
    expect(within(bandeja).getAllByText("Recibida")).toHaveLength(3);
    expect(
      within(bandeja).getByText(
        `Mostrando las primeras ${HOME_PREVIEW_LIMIT} de la bandeja; el resto está en Solicitudes.`,
      ),
    ).toBeDefined();

    const acompanamientos = await bloque("Acompañamientos");
    const filas = await within(acompanamientos).findAllByRole("link", { name: /Acompañar/ });
    expect(filas).toHaveLength(HOME_PREVIEW_LIMIT);
    expect(filas[0].getAttribute("href")).toBe("/profesional/acompanamientos/acompanamiento-1");
    expect(within(acompanamientos).queryByText("Acompañar al auditorio.")).toBeNull();
  });

  test("cada bloque muestra su vacío sin inventar contenido", async () => {
    sessionMocks.set(PAR_PRO);
    setAgendaPortForTests(puertoAgenda({ appointments: [] }).port);
    homeMocks.requests = paginaSolicitudes([], true);
    homeMocks.accompaniments = paginaAsignados([]);

    renderAt("/profesional");

    expect(await screen.findByText("No tienes atenciones próximas.")).toBeDefined();
    expect(screen.getByText("No hay solicitudes por revisar.")).toBeDefined();
    expect(screen.getByText("Aún no tienes acompañamientos asignados.")).toBeDefined();
  });

  test("cada bloque anuncia su error y reintenta solo esa lectura", async () => {
    sessionMocks.set(PAR_PRO);
    let agendaFallos = 1;
    const base = puertoAgenda({ appointments: [atencionFutura("aten-1")], spaces: [ESPACIO] });
    setAgendaPortForTests({
      ...base.port,
      listAppointments: () =>
        agendaFallos-- > 0
          ? Promise.reject(new Error("red caída"))
          : Promise.resolve({ status: "ok", appointments: [atencionFutura("aten-1")] }),
    });
    homeMocks.requests = new Error("red caída");
    homeMocks.accompaniments = new Error("red caída");

    renderAt("/profesional");

    const agenda = await bloque("Próximas atenciones");
    expect(
      await within(agenda).findByText("No pudimos cargar la agenda. Inténtalo de nuevo."),
    ).toBeDefined();
    const bandeja = await bloque("Solicitudes por revisar");
    expect(
      await within(bandeja).findByText(
        "No pudimos cargar la bandeja de solicitudes. Inténtalo de nuevo.",
      ),
    ).toBeDefined();
    const acompanamientos = await bloque("Acompañamientos");
    expect(
      await within(acompanamientos).findByText(
        "No pudimos cargar tus acompañamientos. Inténtalo de nuevo.",
      ),
    ).toBeDefined();

    // Reintentar la agenda recupera solo su bloque: la bandeja sigue fallando.
    const reintentarAgenda = within(agenda).getByRole("button", { name: "Reintentar" });
    fireEvent.click(reintentarAgenda);
    expect(await within(agenda).findByRole("link", { name: /Ver detalle/ })).toBeDefined();
    expect(within(bandeja).getByRole("button", { name: "Reintentar" })).toBeDefined();
  });
});

describe("inicio del Practicante (TI2-177)", () => {
  test("solo resume sus acompañamientos y enlaza a su propio detalle", async () => {
    sessionMocks.set(PAR_INTERN);
    const agenda = puertoAgenda({ appointments: [atencionFutura("aten-1")], spaces: [ESPACIO] });
    setAgendaPortForTests(agenda.port);
    homeMocks.accompaniments = paginaAsignados([
      acompanamiento("acompanamiento-1", "Acompañar a la biblioteca."),
    ]);

    renderAt("/practicante");

    expect(await screen.findByRole("heading", { name: "Portal del Practicante" })).toBeDefined();
    expect(screen.queryByRole("heading", { name: "Próximas atenciones" })).toBeNull();
    expect(screen.queryByRole("heading", { name: "Solicitudes por revisar" })).toBeNull();

    const filas = await screen.findAllByRole("link", { name: /Acompañar a la biblioteca/ });
    expect(filas[0].getAttribute("href")).toBe("/practicante/acompanamientos/acompanamiento-1");
    expect(screen.getByRole("link", { name: "Ver acompañamientos" }).getAttribute("href")).toBe(
      "/practicante/acompanamientos",
    );

    // No se consultan la agenda ni la bandeja del Profesional.
    expect(agenda.appointmentCalls()).toBe(0);
    expect(homeMocks.requestCalls).toBe(0);
  });

  test("sin asignaciones muestra el vacío y, si falla, su error con reintento", async () => {
    sessionMocks.set(PAR_INTERN);
    homeMocks.accompaniments = paginaAsignados([]);

    renderAt("/practicante");
    expect(await screen.findByText("Aún no tienes acompañamientos asignados.")).toBeDefined();

    cleanup();
    homeMocks.accompaniments = new Error("red caída");
    renderAt("/practicante");
    expect(
      await screen.findByText("No pudimos cargar tus acompañamientos. Inténtalo de nuevo."),
    ).toBeDefined();
    expect(screen.getByRole("button", { name: "Reintentar" })).toBeDefined();
  });
});
