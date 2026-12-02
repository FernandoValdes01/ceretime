// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { createAppRouter } from "../routes/router.tsx";
import type { WebSessionRole, WebSessionState } from "../session/session-state.ts";
import type { AgendaAppointment, AgendaPort } from "../../application/agenda/agenda-port.ts";
import {
  formatAppointmentDate,
  formatAppointmentTime,
  formatAppointmentTimeRange,
} from "./gestion-labels.ts";
import { setAgendaPortForTests } from "./professional-agenda-data.ts";
import { ACCESS_DENIED_MESSAGE } from "../shared/view-states.tsx";

/**
 * Pruebas de la agenda del Profesional (TI2-115).
 *
 * Integración por el router real (incluye guards): la sesión simulada es de
 * Profesional, salvo los casos de denegación. El puerto de agenda se inyecta
 * por pruebas para fijar respuestas; el cableado real puerto→adaptador lo
 * cubren las pruebas del adaptador, `tsc` y el build. Todos los datos son
 * ficticios y la página declara que consulta la API.
 */

let mockedSession: WebSessionState;
let mockedPair:
  | {
      session: WebSessionState;
      role: WebSessionRole;
    }
  | undefined;
let mockedBackendConfigured = true;

vi.mock("../shared/use-audited-access.ts", () => ({
  useAuditedSensitiveAccess: () => ({ status: "allowed", retry: () => {} }),
}));
vi.mock("convex/react", () => ({ useQuery: () => mockedSession }));

// El seguimiento tiene sus propias pruebas (`follow-up-form.test.tsx`): acá
// la atención todavía no lo tiene.
vi.mock("../shared/follow-up/follow-up-data.ts", () => ({
  useFollowUpRecord: () => null,
  useSaveFollowUpRecord: () => vi.fn(),
}));

vi.mock("../session/session-state", () => ({
  useSessionState: () => mockedSession,
  useSessionAndRole: () => mockedPair,
}));

vi.mock("../../infrastructure/auth/auth-client", () => ({
  authClient: { useSession: () => ({ isPending: false }) },
}));

vi.mock("../../infrastructure/convex/convex-client", () => ({
  convexUrl: "https://test.convex.cloud",
  convexSiteUrl: "https://test.convex.site",
  get isBackendConfigured() {
    return mockedBackendConfigured;
  },
  convexClient: {},
}));

const SESION_PRO: WebSessionState = {
  status: "authenticated",
  email: "pro@uct.cl",
  name: "Profesional Ficticio",
  population: "personal",
};

const PAR_PRO: { session: WebSessionState; role: WebSessionRole } = {
  session: SESION_PRO,
  role: { status: "authenticated", role: "professional", email: "pro@uct.cl" },
};

const SESION_INTERN: WebSessionState = {
  status: "authenticated",
  email: "intern@uct.cl",
  name: "Practicante Ficticio",
  population: "personal",
};

const PAR_INTERN = {
  session: SESION_INTERN,
  role: { status: "authenticated", role: "intern", email: "intern@uct.cl" },
} as const;

const SESION_ADMIN: WebSessionState = {
  status: "authenticated",
  email: "admin@uct.cl",
  name: "Administrador Ficticio",
  population: "personal",
};

const PAR_ADMIN = {
  session: SESION_ADMIN,
  role: { status: "authenticated", role: "admin", email: "admin@uct.cl" },
} as const;

const SIN_SESION: WebSessionState = { status: "unauthenticated" };

const PAR_SIN_SESION = {
  session: SIN_SESION,
  role: { status: "unauthenticated" },
} as const;

const ATENCION_BASE = {
  id: "aten-ficticio-1",
  status: "scheduled",
  modality: "inPerson",
  spaceId: "esp-1",
  startAt: Date.UTC(2026, 4, 12, 14, 0),
  endAt: Date.UTC(2026, 4, 12, 15, 0),
} as const;

const ESPACIO_FICTICIO = {
  id: "esp-1",
  campus: "Campus San Juan Pablo II",
  building: "Edificio A",
  floor: "Piso 1",
  room: "Sala 101",
  accessConditions: "Acceso con rampa.",
  arrivalInstructions: "Entrar por la puerta principal.",
  version: "v1",
} as const;

/**
 * Atención que todavía no empieza (TI2-164): admite cancelar y reagendar, y no
 * registrar asistencia. Trae el acompañamiento y el responsable para buscar
 * sus cupos.
 */
const ATENCION_FUTURA = {
  ...ATENCION_BASE,
  id: "aten-ficticio-futura",
  startAt: Date.UTC(2099, 0, 5, 14, 0),
  endAt: Date.UTC(2099, 0, 5, 15, 0),
  accompanimentId: "acc-ficticio-1",
  professionalId: "pro-ficticio-1",
} as const;

const CUPO_FUTURO = {
  id: "cupo-ficticio-1",
  professionalId: "pro-ficticio-1",
  date: "2099-01-12",
  startAt: Date.UTC(2099, 0, 12, 14, 0),
  endAt: Date.UTC(2099, 0, 12, 15, 0),
  modality: "inPerson",
  spaceId: "esp-1",
} as const;

const ETIQUETA_ESPACIO = "Campus San Juan Pablo II · Edificio A · Piso 1 · Sala 101";

function puertoAgendaBase(): AgendaPort {
  let atencion: AgendaAppointment = { ...ATENCION_BASE };
  return {
    findBookingProfessionals: () => Promise.resolve({ status: "none" }),
    searchSlots: () => Promise.resolve({ status: "empty" }),
    reserveSlot: () =>
      Promise.resolve({
        status: "error",
        error: { code: "no_availability", message: "El cupo ya no está disponible." },
      }),
    // Cancelación visible (TI2-113): la agenda del Profesional no cancela.
    cancelReservation: () => Promise.resolve({ status: "denied" }),
    rescheduleAppointment: () => Promise.resolve({ status: "denied" }),
    submitAppointmentJustification: () => Promise.resolve({ status: "denied" }),
    reviewAppointmentJustification: () => Promise.resolve({ status: "reviewed" }),
    getOnlineAccess: () => Promise.resolve({ status: "not_applicable" }),
    setOnlineAccessLink: () => Promise.resolve({ status: "saved" }),
    getAppointmentCalendarFile: () => Promise.resolve({ status: "denied" }),
    listAvailability: () => Promise.resolve({ status: "empty" }),
    saveBlock: () => Promise.resolve({ status: "saved", blockId: "bloque-ficticio-1" }),
    saveException: () => Promise.resolve({ status: "saved", exceptionId: "excepcion-ficticia-1" }),
    updateBlock: () => Promise.resolve({ status: "saved" }),
    setBlockActive: () => Promise.resolve({ status: "saved" }),
    removeException: () => Promise.resolve({ status: "saved" }),
    listAppointments: () => Promise.resolve({ status: "ok", appointments: [{ ...ATENCION_BASE }] }),
    // La atención vive en el puerto: el cambio se ve en la lectura siguiente.
    getAppointment: () => Promise.resolve({ status: "ok", appointment: { ...atencion } }),
    changeAppointmentStatus: (input) => {
      atencion = { ...atencion, status: input.to };
      return Promise.resolve({ status: "changed" });
    },
    listSpaces: () => Promise.resolve({ status: "ok", spaces: [ESPACIO_FICTICIO] }),
    saveSpace: () =>
      Promise.resolve({
        status: "denied",
      }),
    setSpaceActive: () => Promise.resolve({ status: "denied" }),
  };
}

function comoProfesional(port: AgendaPort = puertoAgendaBase()) {
  mockedSession = SESION_PRO;
  mockedPair = PAR_PRO;
  setAgendaPortForTests(port);
}

function renderAt(path: string) {
  const router = createAppRouter({
    history: createMemoryHistory({ initialEntries: [path] }),
  });
  const view = render(<RouterProvider router={router} />);
  return { router, unmount: view.unmount };
}

beforeEach(() => {
  vi.stubEnv("VITE_CONVEX_URL", "https://test.convex.cloud");
  vi.stubEnv("VITE_CONVEX_SITE_URL", "https://test.convex.site");
  sessionStorage.clear();
  mockedSession = undefined;
  mockedPair = undefined;
  mockedBackendConfigured = true;
  setAgendaPortForTests(null);
});

afterEach(() => {
  cleanup();
  setAgendaPortForTests(null);
});

describe("agenda del Profesional (TI2-115)", () => {
  test("muestra carga y luego las atenciones con estado, ventana y modalidad", async () => {
    let resolveList!: (value: Awaited<ReturnType<AgendaPort["listAppointments"]>>) => void;
    const pendiente = new Promise<Awaited<ReturnType<AgendaPort["listAppointments"]>>>(
      (resolve) => {
        resolveList = resolve;
      },
    );
    const port = puertoAgendaBase();
    port.listAppointments = () => pendiente;
    comoProfesional(port);
    renderAt("/profesional/agenda");

    expect(await screen.findByText("Cargando la agenda…")).toBeDefined();

    resolveList({
      status: "ok",
      appointments: [{ ...ATENCION_BASE }],
    });

    expect(await screen.findByText("Programada")).toBeDefined();
    expect(screen.getByText("Presencial")).toBeDefined();
    expect(await screen.findByText(ETIQUETA_ESPACIO)).toBeDefined();
    expect(screen.getByText(/martes, 12 de mayo de 2026/)).toBeDefined();
    expect(screen.getByRole("link", { name: /Programada.*Ver detalle/ })).toBeDefined();
  });

  test("sin catálogo de espacios la fila omite el espacio y nunca muestra el id interno", async () => {
    const port = puertoAgendaBase();
    port.listSpaces = () => Promise.reject(new Error("fallo de red ficticio"));
    comoProfesional(port);
    renderAt("/profesional/agenda");

    expect(await screen.findByText("Programada")).toBeDefined();
    expect(screen.getByText("Presencial")).toBeDefined();
    expect(screen.queryByText(/esp-1/)).toBeNull();
  });

  test("una atención con una sala del catálogo del Backend muestra su ubicación", async () => {
    const port = puertoAgendaBase();
    const espacioBackend = {
      id: "jd7space001",
      campus: "Campus San Juan Pablo II",
      building: "Edificio B",
      floor: "Piso 2",
      room: "Sala 204",
      accessConditions: "Ascensor disponible.",
      arrivalInstructions: "Subir por el ascensor principal.",
      version: "v1",
    } as const;
    port.listSpaces = () => Promise.resolve({ status: "ok", spaces: [espacioBackend] });
    port.listAppointments = () =>
      Promise.resolve({
        status: "ok",
        appointments: [{ ...ATENCION_BASE, spaceId: espacioBackend.id }],
      });
    comoProfesional(port);
    renderAt("/profesional/agenda");

    expect(
      await screen.findByText("Campus San Juan Pablo II · Edificio B · Piso 2 · Sala 204"),
    ).toBeDefined();
    // La etiqueta reemplaza al identificador interno del Backend.
    expect(screen.queryByText(new RegExp(espacioBackend.id))).toBeNull();
  });

  test("atenciones de años distintos muestran fechas distinguibles", async () => {
    const port = puertoAgendaBase();
    port.listAppointments = () =>
      Promise.resolve({
        status: "ok",
        appointments: [
          { ...ATENCION_BASE },
          {
            ...ATENCION_BASE,
            id: "aten-ficticio-2",
            startAt: Date.UTC(2027, 4, 12, 14, 0),
            endAt: Date.UTC(2027, 4, 12, 15, 0),
          },
        ],
      });
    comoProfesional(port);
    renderAt("/profesional/agenda");

    expect(await screen.findByText(/12 de mayo de 2026/)).toBeDefined();
    expect(screen.getByText(/12 de mayo de 2027/)).toBeDefined();
  });

  test("agenda vacía muestra el aviso de vacío sin filas", async () => {
    const port = puertoAgendaBase();
    port.listAppointments = () => Promise.resolve({ status: "empty" });
    comoProfesional(port);
    renderAt("/profesional/agenda");

    expect(await screen.findByText("No tienes atenciones agendadas.")).toBeDefined();
    expect(screen.queryByText("Presencial")).toBeNull();
  });

  test("fallo de lectura muestra error y reintenta", async () => {
    const port = puertoAgendaBase();
    port.listAppointments = () =>
      Promise.resolve({
        status: "error",
        message: "No pudimos cargar la agenda. Inténtalo de nuevo.",
      });
    comoProfesional(port);
    renderAt("/profesional/agenda");

    expect(
      await screen.findByText("No pudimos cargar la agenda. Inténtalo de nuevo."),
    ).toBeDefined();

    port.listAppointments = () => Promise.resolve({ status: "empty" });
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));

    expect(await screen.findByText("No tienes atenciones agendadas.")).toBeDefined();
  });

  test("denegación de lectura muestra aviso genérico sin detalles", async () => {
    const port = puertoAgendaBase();
    port.listAppointments = () => Promise.resolve({ status: "denied" });
    comoProfesional(port);
    renderAt("/profesional/agenda");

    expect(
      await screen.findByText("No autorizado. Pide acceso por el canal oficial si corresponde."),
    ).toBeDefined();
    expect(screen.queryByText("Presencial")).toBeNull();
  });

  test("la página declara que consulta la API y que autoriza el Backend", async () => {
    comoProfesional();
    renderAt("/profesional/agenda");

    expect(
      await screen.findByText("Agenda consultada a la API; la autorización la decide el Backend."),
    ).toBeDefined();
  });
});

describe("detalle de la atención (TI2-115)", () => {
  test("cambio de estado válido se refleja en el detalle con confirmación enfocada", async () => {
    comoProfesional();
    renderAt("/profesional/agenda/aten-ficticio-1");

    expect(await screen.findByRole("heading", { name: "Detalle de la atención" })).toBeDefined();
    expect(screen.getByText("Programada")).toBeDefined();

    fireEvent.change(screen.getByLabelText("Cambiar a"), {
      target: { value: "completed" },
    });
    const registrar = screen.getByRole("button", { name: "Registrar cambio" });
    registrar.focus();
    expect(document.activeElement).toBe(registrar);
    fireEvent.click(registrar);

    expect(await screen.findByRole("heading", { name: "Cambio registrado" })).toBeDefined();
    // El detalle de la confirmación vive junto al anuncio con foco.
    const confirmationHeading = screen.getByRole("heading", { name: "Cambio registrado" });
    const confirmation = confirmationHeading.closest("div");
    if (confirmation === null) {
      throw new Error("Se esperaba el bloque de confirmación del cambio");
    }
    expect(within(confirmation).getByText(/Cambio registrado por el Backend/)).toBeDefined();
    // El estado visible del detalle cambia porque se volvió a leer, sin copia local.
    expect(await screen.findByText("Realizada")).toBeDefined();
  });

  test("TI4-70: si la lectura posterior falla, el reintento solo vuelve a leer", async () => {
    const port = puertoAgendaBase();
    const changeAppointmentStatus = vi.fn(port.changeAppointmentStatus);
    port.changeAppointmentStatus = changeAppointmentStatus;
    const leerAtencion = port.getAppointment;
    let lecturas = 0;
    port.getAppointment = (id) => {
      lecturas += 1;
      return lecturas === 2
        ? Promise.resolve({ status: "error", message: "No pudimos cargar la atención." })
        : leerAtencion(id);
    };
    comoProfesional(port);
    renderAt("/profesional/agenda/aten-ficticio-1");

    expect(await screen.findByRole("heading", { name: "Detalle de la atención" })).toBeDefined();
    fireEvent.change(screen.getByLabelText("Cambiar a"), { target: { value: "completed" } });
    fireEvent.click(screen.getByRole("button", { name: "Registrar cambio" }));

    fireEvent.click(await screen.findByRole("button", { name: "Reintentar" }));
    expect(await screen.findByText("Realizada")).toBeDefined();
    expect(changeAppointmentStatus).toHaveBeenCalledTimes(1);
    expect(lecturas).toBe(3);
  });

  test("cancelación por CERETI muestra el motivo obligatorio y lo exige", async () => {
    const port = puertoAgendaBase();
    port.getAppointment = () =>
      Promise.resolve({ status: "ok", appointment: { ...ATENCION_FUTURA } });
    port.changeAppointmentStatus = (input) =>
      Promise.resolve({ status: "changed", appointment: { ...ATENCION_FUTURA, status: input.to } });
    comoProfesional(port);
    renderAt("/profesional/agenda/aten-ficticio-futura");

    expect(await screen.findByRole("heading", { name: "Detalle de la atención" })).toBeDefined();

    expect(screen.queryByLabelText("Motivo (obligatorio)")).toBeNull();
    fireEvent.change(screen.getByLabelText("Cambiar a"), {
      target: { value: "cancelled_by_cereti" },
    });

    const motivo = screen.getByLabelText("Motivo (obligatorio)");
    fireEvent.click(screen.getByRole("button", { name: "Registrar cambio" }));
    expect(await screen.findByText("El motivo es obligatorio para este cambio.")).toBeDefined();
    // El rojo no compite con el borde normal: se aplica una sola clase de color.
    expect(motivo.className).toContain("border-error");
    expect(motivo.className).not.toContain("border-outline");

    fireEvent.change(motivo, { target: { value: "Bloqueo de la sala." } });
    fireEvent.click(screen.getByRole("button", { name: "Registrar cambio" }));

    expect(await screen.findByRole("heading", { name: "Cambio registrado" })).toBeDefined();
  });

  test("TI4-70: el motivo rechazado se marca en su campo y el estado inválido como error general", async () => {
    const port = puertoAgendaBase();
    port.getAppointment = () =>
      Promise.resolve({ status: "ok", appointment: { ...ATENCION_FUTURA } });
    const respuestas = [
      {
        status: "error" as const,
        error: {
          code: "appointment_fields_invalid" as const,
          message: "Se requiere el motivo para cancelar la atención.",
        },
      },
      {
        status: "error" as const,
        error: { code: "conflict" as const, message: "La atención ya no admite este cambio." },
      },
    ];
    port.changeAppointmentStatus = () =>
      Promise.resolve(respuestas.shift() ?? { status: "changed" });
    comoProfesional(port);
    renderAt("/profesional/agenda/aten-ficticio-futura");

    expect(await screen.findByRole("heading", { name: "Detalle de la atención" })).toBeDefined();
    fireEvent.change(screen.getByLabelText("Cambiar a"), {
      target: { value: "cancelled_by_cereti" },
    });
    const motivo = screen.getByLabelText("Motivo (obligatorio)");
    fireEvent.change(motivo, { target: { value: "Motivo ficticio." } });
    fireEvent.click(screen.getByRole("button", { name: "Registrar cambio" }));

    const errorCampo = await screen.findByText("Se requiere el motivo para cancelar la atención.");
    expect(errorCampo.id).toBe("status-change-reason-error");
    expect(motivo.getAttribute("aria-invalid")).toBe("true");
    expect(document.activeElement).toBe(motivo);

    fireEvent.click(screen.getByRole("button", { name: "Registrar cambio" }));

    const errorGeneral = await screen.findByText("La atención ya no admite este cambio.");
    expect(errorGeneral.id).toBe("");
    expect(motivo.getAttribute("aria-invalid")).toBe("false");
    expect(screen.queryByRole("heading", { name: "Cambio registrado" })).toBeNull();
  });

  test("rechazo del cambio muestra la causa legible y conserva el estado", async () => {
    const port = puertoAgendaBase();
    port.changeAppointmentStatus = () =>
      Promise.resolve({ status: "rejected", cause: "transition_not_allowed" });
    comoProfesional(port);
    renderAt("/profesional/agenda/aten-ficticio-1");

    expect(await screen.findByText("Programada")).toBeDefined();

    fireEvent.change(screen.getByLabelText("Cambiar a"), { target: { value: "completed" } });
    fireEvent.click(screen.getByRole("button", { name: "Registrar cambio" }));

    expect(await screen.findByText("Cambio no permitido desde el estado actual.")).toBeDefined();
    expect(screen.queryByRole("heading", { name: "Cambio registrado" })).toBeNull();
    expect(screen.getByText("Programada")).toBeDefined();
  });

  test("denegación del cambio muestra aviso sin filtrar", async () => {
    const port = puertoAgendaBase();
    port.changeAppointmentStatus = () => Promise.resolve({ status: "denied" });
    comoProfesional(port);
    renderAt("/profesional/agenda/aten-ficticio-1");

    expect(await screen.findByText("Programada")).toBeDefined();

    fireEvent.change(screen.getByLabelText("Cambiar a"), { target: { value: "completed" } });
    fireEvent.click(screen.getByRole("button", { name: "Registrar cambio" }));

    expect(
      await screen.findByText("No autorizado. Pide acceso por el canal oficial si corresponde."),
    ).toBeDefined();
  });

  test("id ajeno llega como denegación genérica sin filtrar existencia", async () => {
    const port = puertoAgendaBase();
    port.getAppointment = () => Promise.resolve({ status: "denied" });
    comoProfesional(port);
    renderAt("/profesional/agenda/aten-ficticio-999");

    expect(
      await screen.findByText("No autorizado. Pide acceso por el canal oficial si corresponde."),
    ).toBeDefined();
    expect(screen.queryByLabelText("Cambiar a")).toBeNull();
  });

  test("fallo de lectura del detalle muestra error y reintenta", async () => {
    const port = puertoAgendaBase();
    port.getAppointment = () =>
      Promise.resolve({
        status: "error",
        message: "No pudimos cargar la atención. Inténtalo de nuevo.",
      });
    comoProfesional(port);
    renderAt("/profesional/agenda/aten-ficticio-1");

    expect(
      await screen.findByText("No pudimos cargar la atención. Inténtalo de nuevo."),
    ).toBeDefined();

    port.getAppointment = () =>
      Promise.resolve({ status: "ok", appointment: { ...ATENCION_BASE } });
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));

    expect(await screen.findByText("Programada")).toBeDefined();
  });

  test("estados finales no ofertan cambios", async () => {
    const port = puertoAgendaBase();
    port.getAppointment = () =>
      Promise.resolve({ status: "ok", appointment: { ...ATENCION_BASE, status: "completed" } });
    comoProfesional(port);
    renderAt("/profesional/agenda/aten-ficticio-1");

    expect(await screen.findByText("Realizada")).toBeDefined();
    expect(screen.getByText(/No hay cambios disponibles desde Realizada/)).toBeDefined();
    expect(screen.queryByLabelText("Cambiar a")).toBeNull();
  });
});

describe("detalles visibles con contrato conservado (TI2-115)", () => {
  test("la reagendada muestra la fecha original conservada y el estado", async () => {
    const port = puertoAgendaBase();
    port.getAppointment = () =>
      Promise.resolve({
        status: "ok",
        appointment: {
          ...ATENCION_BASE,
          status: "rescheduled",
          startAt: ATENCION_BASE.endAt,
          originalStartAt: ATENCION_BASE.startAt,
        },
      });
    comoProfesional(port);
    renderAt("/profesional/agenda/aten-ficticio-1");

    expect(await screen.findByText("Reagendada")).toBeDefined();
    expect(screen.getByText("Fecha original conservada")).toBeDefined();
    // La fecha vigente y la original caen el mismo día; la hora original es la propia.
    expect(screen.getAllByText("martes, 12 de mayo de 2026")).toHaveLength(2);
    expect(screen.getByText(/^10:00\sa\.\sm\.$/u)).toBeDefined();
    expect(await screen.findByText(ETIQUETA_ESPACIO)).toBeDefined();
  });

  test("la cancelación por CERETI conserva el motivo propio sin notas internas", async () => {
    const port = puertoAgendaBase();
    port.getAppointment = () =>
      Promise.resolve({
        status: "ok",
        appointment: {
          ...ATENCION_BASE,
          status: "cancelled_by_cereti",
          cancelReason: "Jornada de capacitación del equipo.",
        },
      });
    comoProfesional(port);
    renderAt("/profesional/agenda/aten-ficticio-1");

    expect(await screen.findByText("Cancelada por CERETI")).toBeDefined();
    expect(screen.getByText("Jornada de capacitación del equipo.")).toBeDefined();
  });

  test("las fechas se leen en la zona de la agenda y no en la del navegador", () => {
    // 14:00 UTC es 10:00 en Santiago; 02:30 UTC del 13 sigue siendo el 12 allá.
    expect(formatAppointmentDate(ATENCION_BASE.startAt)).toBe("martes, 12 de mayo de 2026");
    expect(formatAppointmentTimeRange(ATENCION_BASE.startAt, ATENCION_BASE.endAt)).toMatch(
      /^10:00\sa\.\sm\.\s–\s11:00\sa\.\sm\.$/u,
    );
    const cruceDeDia = Date.UTC(2026, 4, 13, 2, 30);
    expect(formatAppointmentDate(cruceDeDia)).toBe("martes, 12 de mayo de 2026");
    expect(formatAppointmentTime(cruceDeDia)).toMatch(/^10:30\sp\.\sm\.$/u);
  });

  test("el detalle muestra la fecha y el horario en líneas separadas", async () => {
    comoProfesional();
    renderAt("/profesional/agenda/aten-ficticio-1");

    expect(await screen.findByText("martes, 12 de mayo de 2026")).toBeDefined();
    expect(screen.getByText(/^10:00\sa\.\sm\.\s–\s11:00\sa\.\sm\.$/u)).toBeDefined();
    expect(screen.getByText("Fecha vigente").tagName).toBe("DT");
  });
});

describe("navegación del portal con agenda (TI2-115)", () => {
  test("la agenda queda enlazada conservando enlaces visibles y operables", async () => {
    comoProfesional();
    renderAt("/profesional/agenda");

    const nav = await screen.findByRole("navigation", { name: "Portal del Profesional" });
    const links = within(nav).getAllByRole("link");
    expect(links.map((link) => link.textContent?.trim())).toEqual([
      "Inicio",
      "Solicitudes",
      "Acompañamientos",
      "Practicantes",
      "Agenda",
      "Disponibilidad",
      "Avisos",
    ]);
    expect(within(nav).getByRole("link", { name: "Agenda" }).getAttribute("aria-current")).toBe(
      "page",
    );
    for (const link of links) {
      link.focus();
      expect(document.activeElement).toBe(link);
    }
    expect(screen.getByRole("button", { name: "Cerrar sesión" })).toBeDefined();
  });

  test("cada fila navega al detalle de su atención", async () => {
    comoProfesional();
    const { router } = renderAt("/profesional/agenda");

    const fila = await screen.findByRole("link", { name: /Programada/ });
    fireEvent.click(fila);

    await waitFor(() =>
      expect(router.state.location.pathname).toBe("/profesional/agenda/aten-ficticio-1"),
    );
    expect(await screen.findByRole("heading", { name: "Detalle de la atención" })).toBeDefined();
  });

  test("el detalle vuelve a la agenda con un enlace de nombre claro", async () => {
    comoProfesional();
    const { router } = renderAt("/profesional/agenda/aten-ficticio-1");

    fireEvent.click(await screen.findByRole("link", { name: "Volver a la agenda" }));

    await waitFor(() => expect(router.state.location.pathname).toBe("/profesional/agenda"));
    expect(await screen.findByRole("heading", { name: "Agenda" })).toBeDefined();
  });
});

describe("guards de la agenda (TI2-115)", () => {
  test("sin sesión la agenda redirige al acceso conservando el retorno", async () => {
    mockedSession = SIN_SESION;
    mockedPair = PAR_SIN_SESION;
    const { router } = renderAt("/profesional/agenda");

    await waitFor(() => expect(router.state.location.pathname).toBe("/login"));
    expect(router.state.location.search).toMatchObject({ redirect: "/profesional/agenda" });
    expect(screen.queryByRole("heading", { name: "Agenda" })).toBeNull();
  });

  test("sin sesión el detalle también redirige al acceso", async () => {
    mockedSession = SIN_SESION;
    mockedPair = PAR_SIN_SESION;
    const { router } = renderAt("/profesional/agenda/aten-ficticio-1");

    await waitFor(() => expect(router.state.location.pathname).toBe("/login"));
    expect(router.state.location.search).toMatchObject({
      redirect: "/profesional/agenda/aten-ficticio-1",
    });
    expect(screen.queryByRole("heading", { name: "Detalle de la atención" })).toBeNull();
  });

  test("otro rol va a denegado sin contenido de la agenda", async () => {
    mockedSession = SESION_INTERN;
    mockedPair = PAR_INTERN;
    const { router } = renderAt("/profesional/agenda");

    await waitFor(() => expect(router.state.location.pathname).toBe("/denegado"));
    expect(screen.queryByRole("heading", { name: "Agenda" })).toBeNull();
  });

  test("otro rol va a denegado sin contenido del detalle", async () => {
    mockedSession = SESION_INTERN;
    mockedPair = PAR_INTERN;
    const { router } = renderAt("/profesional/agenda/aten-ficticio-1");

    await waitFor(() => expect(router.state.location.pathname).toBe("/denegado"));
    expect(screen.queryByRole("heading", { name: "Detalle de la atención" })).toBeNull();
  });

  // TI2-126: la agenda y el detalle son del Profesional asignado. El
  // Administrador no lee atenciones ni acompañamientos (matriz TI2-5), así
  // que ambas rutas se deniegan en la Web y el Backend las vuelve a negar.
  test("el Administrador ve denegada la agenda sin contenido", async () => {
    mockedSession = SESION_ADMIN;
    mockedPair = PAR_ADMIN;
    const { router } = renderAt("/profesional/agenda");

    await waitFor(() => expect(router.state.location.pathname).toBe("/denegado"));
    expect(await screen.findByRole("heading", { name: "Acceso denegado" })).toBeDefined();
    expect(screen.queryByRole("heading", { name: "Agenda" })).toBeNull();
  });

  test("el Administrador ve denegado el detalle sin contenido", async () => {
    mockedSession = SESION_ADMIN;
    mockedPair = PAR_ADMIN;
    const { router } = renderAt("/profesional/agenda/aten-ficticio-1");

    await waitFor(() => expect(router.state.location.pathname).toBe("/denegado"));
    expect(screen.queryByRole("heading", { name: "Detalle de la atención" })).toBeNull();
  });
});

describe("asistencia, reagendar y cancelar según el inicio (TI2-164)", () => {
  test("antes del inicio ofrece cancelar y reagendar, no registrar asistencia", async () => {
    const port = puertoAgendaBase();
    port.getAppointment = () =>
      Promise.resolve({ status: "ok", appointment: { ...ATENCION_FUTURA } });
    comoProfesional(port);
    renderAt("/profesional/agenda/aten-ficticio-futura");

    const cambiar = await screen.findByLabelText("Cambiar a");
    const opciones = within(cambiar)
      .getAllByRole("option")
      .map((option) => option.textContent);
    expect(opciones).toEqual(["Elige un cambio", "Cancelar la atención por CERETI"]);
    expect(screen.getByRole("button", { name: "Elegir otro horario" })).toBeDefined();
  });

  test("desde el inicio registra asistencia y no ofrece reagendar ni cancelar", async () => {
    const port = puertoAgendaBase();
    port.getAppointment = () =>
      Promise.resolve({
        status: "ok",
        appointment: { ...ATENCION_BASE, accompanimentId: "acc-1", professionalId: "pro-1" },
      });
    comoProfesional(port);
    renderAt("/profesional/agenda/aten-ficticio-1");

    const cambiar = await screen.findByLabelText("Cambiar a");
    const opciones = within(cambiar)
      .getAllByRole("option")
      .map((option) => option.textContent);
    expect(opciones).toEqual([
      "Elige un cambio",
      "Registrar atención realizada",
      "Registrar inasistencia",
    ]);
    expect(screen.queryByRole("region", { name: "Reagendar" })).toBeNull();
  });

  test("cambia el horario a un cupo del responsable y vuelve a leer la atención", async () => {
    const port = puertoAgendaBase();
    let reagendada = false;
    port.getAppointment = () =>
      Promise.resolve({
        status: "ok",
        appointment: reagendada
          ? {
              ...ATENCION_FUTURA,
              status: "rescheduled",
              startAt: CUPO_FUTURO.startAt,
              endAt: CUPO_FUTURO.endAt,
              originalStartAt: ATENCION_FUTURA.startAt,
            }
          : { ...ATENCION_FUTURA },
      });
    const searchSlots = vi.fn<AgendaPort["searchSlots"]>(() =>
      Promise.resolve({ status: "ok", slots: [CUPO_FUTURO] }),
    );
    const rescheduleAppointment = vi.fn<AgendaPort["rescheduleAppointment"]>(() => {
      reagendada = true;
      return Promise.resolve({ status: "rescheduled", appointmentId: ATENCION_FUTURA.id });
    });
    port.searchSlots = searchSlots;
    port.rescheduleAppointment = rescheduleAppointment;
    comoProfesional(port);
    renderAt("/profesional/agenda/aten-ficticio-futura");

    fireEvent.click(await screen.findByRole("button", { name: "Elegir otro horario" }));
    const nuevo = await screen.findByLabelText("Nuevo horario");
    expect(searchSlots).toHaveBeenCalledWith({
      modality: "all",
      context: { accompanimentId: "acc-ficticio-1", professionalIds: ["pro-ficticio-1"] },
    });
    fireEvent.click(screen.getByRole("button", { name: "Cambiar horario" }));
    expect(await screen.findByText("Elige el nuevo horario.")).toBeDefined();
    expect(rescheduleAppointment).not.toHaveBeenCalled();

    fireEvent.change(nuevo, { target: { value: CUPO_FUTURO.id } });
    fireEvent.click(screen.getByRole("button", { name: "Cambiar horario" }));

    expect(await screen.findByText(/Horario cambiado/)).toBeDefined();
    expect(rescheduleAppointment).toHaveBeenCalledWith({
      appointmentId: ATENCION_FUTURA.id,
      slot: CUPO_FUTURO,
    });
    expect(await screen.findByText("Reagendada")).toBeDefined();
    expect(screen.getByText("Fecha original conservada")).toBeDefined();
  });

  test("un cupo ocupado al reagendar se explica y conserva el horario", async () => {
    const port = puertoAgendaBase();
    port.getAppointment = () =>
      Promise.resolve({ status: "ok", appointment: { ...ATENCION_FUTURA } });
    port.searchSlots = () => Promise.resolve({ status: "ok", slots: [CUPO_FUTURO] });
    port.rescheduleAppointment = () => Promise.resolve({ status: "conflict", code: "conflict" });
    comoProfesional(port);
    renderAt("/profesional/agenda/aten-ficticio-futura");

    fireEvent.click(await screen.findByRole("button", { name: "Elegir otro horario" }));
    fireEvent.change(await screen.findByLabelText("Nuevo horario"), {
      target: { value: CUPO_FUTURO.id },
    });
    fireEvent.click(screen.getByRole("button", { name: "Cambiar horario" }));

    expect(
      await screen.findByText(
        "Ese horario se cruza con otra atención o acaba de ocuparse. Elige otro.",
      ),
    ).toBeDefined();
    expect(screen.getByText("Programada")).toBeDefined();
  });

  test("TI4-70: el selector pide la página siguiente solo con «Ver más horarios»", async () => {
    const port = puertoAgendaBase();
    port.getAppointment = () =>
      Promise.resolve({ status: "ok", appointment: { ...ATENCION_FUTURA } });
    const SEGUNDO = { ...CUPO_FUTURO, id: "cupo-ficticio-segunda-pagina" };
    const searchSlots = vi.fn<AgendaPort["searchSlots"]>((_filter, cursor) =>
      Promise.resolve(
        cursor === undefined
          ? { status: "ok", slots: [CUPO_FUTURO], nextCursor: "c2" }
          : { status: "ok", slots: [SEGUNDO] },
      ),
    );
    port.searchSlots = searchSlots;
    comoProfesional(port);
    renderAt("/profesional/agenda/aten-ficticio-futura");

    fireEvent.click(await screen.findByRole("button", { name: "Elegir otro horario" }));
    const nuevo = await screen.findByLabelText("Nuevo horario");
    expect(within(nuevo).getAllByRole("option")).toHaveLength(2);
    expect(searchSlots).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole("button", { name: "Ver más horarios" }));

    await waitFor(() => expect(within(nuevo).getAllByRole("option")).toHaveLength(3));
    expect(searchSlots.mock.calls.map((call) => call[1])).toEqual([undefined, "c2"]);
    expect(screen.queryByRole("button", { name: "Ver más horarios" })).toBeNull();
  });
});

describe("atenciones afectadas por cambios (TI2-164)", () => {
  test("la agenda señala y resume las atenciones que requieren coordinación", async () => {
    const port = puertoAgendaBase();
    port.listAppointments = () =>
      Promise.resolve({
        status: "ok",
        appointments: [{ ...ATENCION_FUTURA, needsCoordination: true }, { ...ATENCION_BASE }],
      });
    comoProfesional(port);
    renderAt("/profesional/agenda");

    expect(await screen.findByText("Requiere coordinación")).toBeDefined();
    expect(
      screen.getByText(
        "1 atención requiere coordinación por un cambio de sala o de disponibilidad.",
      ),
    ).toBeDefined();
  });

  test("el detalle explica el cambio y abre de inmediato la elección de horario", async () => {
    const port = puertoAgendaBase();
    port.getAppointment = () =>
      Promise.resolve({
        status: "ok",
        appointment: { ...ATENCION_FUTURA, needsCoordination: true },
      });
    port.searchSlots = () => Promise.resolve({ status: "ok", slots: [CUPO_FUTURO] });
    comoProfesional(port);
    renderAt("/profesional/agenda/aten-ficticio-futura");

    expect(await screen.findByText(/Requiere coordinación: un cambio de sala/)).toBeDefined();
    expect(await screen.findByLabelText("Nuevo horario")).toBeDefined();
  });
});

describe("revisión de la justificación (TI2-164)", () => {
  const INASISTENCIA_CON_ENTREGA = {
    ...ATENCION_BASE,
    status: "no_show",
    justificationExplanation: "Explicación ficticia del estudiante.",
    justificationSubmittedAt: Date.UTC(2026, 4, 13, 14, 0),
    justificationReview: "pending",
    supportingDocumentReceived: true,
  } as const;

  test("rechazar exige explicación y la envía recortada", async () => {
    const port = puertoAgendaBase();
    port.getAppointment = () =>
      Promise.resolve({ status: "ok", appointment: { ...INASISTENCIA_CON_ENTREGA } });
    const review = vi.fn<AgendaPort["reviewAppointmentJustification"]>(() =>
      Promise.resolve({ status: "reviewed" }),
    );
    port.reviewAppointmentJustification = review;
    comoProfesional(port);
    renderAt("/profesional/agenda/aten-ficticio-1");

    const section = await screen.findByRole("region", {
      name: "Justificación de la inasistencia",
    });
    expect(within(section).getByText("Explicación ficticia del estudiante.")).toBeDefined();
    expect(within(section).getByText("Pendiente de tu revisión")).toBeDefined();

    fireEvent.click(within(section).getByRole("button", { name: "Registrar revisión" }));
    expect(
      await within(section).findByText("Elige si aceptas o rechazas la justificación."),
    ).toBeDefined();

    fireEvent.click(within(section).getByLabelText("Rechazar la justificación"));
    const motivoRechazo = within(section).getByLabelText("Explicación del rechazo (obligatoria)");
    fireEvent.click(within(section).getByRole("button", { name: "Registrar revisión" }));
    expect(
      await within(section).findByText(
        "Explica al estudiante por qué se rechaza la justificación.",
      ),
    ).toBeDefined();
    expect(document.activeElement).toBe(motivoRechazo);
    expect(review).not.toHaveBeenCalled();

    fireEvent.change(motivoRechazo, { target: { value: "  Falta el respaldo oficial.  " } });
    fireEvent.click(within(section).getByRole("button", { name: "Registrar revisión" }));

    await waitFor(() =>
      expect(review).toHaveBeenCalledWith({
        appointmentId: ATENCION_BASE.id,
        review: "rejected",
        explanation: "Falta el respaldo oficial.",
      }),
    );

    const confirmation = await screen.findByRole("status");
    expect(confirmation.textContent).toContain(
      "Revisión registrada. El estudiante verá tu decisión.",
    );
    await waitFor(() => expect(document.activeElement).toBe(confirmation));
  });

  test("tras registrar la inasistencia, la justificación que llega después se muestra sin recargar", async () => {
    const port = puertoAgendaBase();
    let emitir: ((result: Awaited<ReturnType<AgendaPort["getAppointment"]>>) => void) | undefined;
    port.watchAppointment = (_appointmentId, onChange) => {
      emitir = onChange;
      onChange({ status: "ok", appointment: { ...ATENCION_BASE } });
      return () => {};
    };
    port.changeAppointmentStatus = (input) =>
      Promise.resolve({ status: "changed", appointment: { ...ATENCION_BASE, status: input.to } });
    comoProfesional(port);
    renderAt("/profesional/agenda/aten-ficticio-1");

    fireEvent.change(await screen.findByLabelText("Cambiar a"), { target: { value: "no_show" } });
    fireEvent.click(screen.getByRole("button", { name: "Registrar cambio" }));
    expect(await screen.findByRole("heading", { name: "Cambio registrado" })).toBeDefined();

    act(() => emitir?.({ status: "ok", appointment: { ...INASISTENCIA_CON_ENTREGA } }));

    expect(await screen.findByText("Pendiente de tu revisión")).toBeDefined();
    expect(screen.getByText("Explicación ficticia del estudiante.")).toBeDefined();
  });

  test("aceptar no pide explicación y la revisión aceptada queda en el detalle", async () => {
    const port = puertoAgendaBase();
    let revisada = false;
    port.getAppointment = () =>
      Promise.resolve({
        status: "ok",
        appointment: revisada
          ? {
              ...INASISTENCIA_CON_ENTREGA,
              status: "no_show_justified",
              justificationReview: "accepted",
            }
          : { ...INASISTENCIA_CON_ENTREGA },
      });
    const review = vi.fn<AgendaPort["reviewAppointmentJustification"]>(() => {
      revisada = true;
      return Promise.resolve({ status: "reviewed" });
    });
    port.reviewAppointmentJustification = review;
    comoProfesional(port);
    renderAt("/profesional/agenda/aten-ficticio-1");

    fireEvent.click(await screen.findByLabelText("Aceptar la justificación"));
    expect(screen.queryByLabelText("Explicación del rechazo (obligatoria)")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Registrar revisión" }));

    expect(await screen.findByText("Aceptada")).toBeDefined();
    expect(review).toHaveBeenCalledWith({ appointmentId: ATENCION_BASE.id, review: "accepted" });
    expect(screen.getByText("Inasistencia justificada")).toBeDefined();
    expect(screen.queryByRole("button", { name: "Registrar revisión" })).toBeNull();

    const confirmation = await screen.findByRole("status");
    expect(confirmation.textContent).toContain(
      "Revisión registrada. El estudiante verá tu decisión.",
    );
    await waitFor(() => expect(document.activeElement).toBe(confirmation));
  });

  test("un rechazo del Backend conserva lo escrito y lo anuncia", async () => {
    const port = puertoAgendaBase();
    port.getAppointment = () =>
      Promise.resolve({ status: "ok", appointment: { ...INASISTENCIA_CON_ENTREGA } });
    port.reviewAppointmentJustification = () =>
      Promise.resolve({
        status: "error",
        error: { code: "conflict", message: "La justificación ya fue revisada." },
      });
    comoProfesional(port);
    renderAt("/profesional/agenda/aten-ficticio-1");

    fireEvent.click(await screen.findByLabelText("Rechazar la justificación"));
    const motivoRechazo = screen.getByLabelText("Explicación del rechazo (obligatoria)");
    fireEvent.change(motivoRechazo, { target: { value: "Motivo ficticio." } });
    fireEvent.click(screen.getByRole("button", { name: "Registrar revisión" }));

    expect(
      await screen.findByText("La justificación ya fue revisada. Lo que escribiste se conserva."),
    ).toBeDefined();
    expect((motivoRechazo as HTMLTextAreaElement).value).toBe("Motivo ficticio.");
  });

  test("sin entrega y con el plazo vencido cierra la inasistencia como no justificada", async () => {
    const port = puertoAgendaBase();
    port.getAppointment = () =>
      Promise.resolve({ status: "ok", appointment: { ...ATENCION_BASE, status: "no_show" } });
    const review = vi.fn<AgendaPort["reviewAppointmentJustification"]>(() =>
      Promise.resolve({ status: "reviewed" }),
    );
    port.reviewAppointmentJustification = review;
    comoProfesional(port);
    renderAt("/profesional/agenda/aten-ficticio-1");

    expect(await screen.findByText("El plazo venció sin una entrega.")).toBeDefined();
    fireEvent.click(
      screen.getByRole("button", { name: "Cerrar como inasistencia sin justificar" }),
    );
    await waitFor(() =>
      expect(review).toHaveBeenCalledWith({ appointmentId: ATENCION_BASE.id, review: "rejected" }),
    );

    const confirmation = await screen.findByRole("status");
    expect(confirmation.textContent).toContain(
      "Revisión registrada. El estudiante verá tu decisión.",
    );
    await waitFor(() => expect(document.activeElement).toBe(confirmation));
  });

  test("dentro del plazo sin entrega solo informa el plazo del estudiante", async () => {
    const port = puertoAgendaBase();
    port.getAppointment = () =>
      Promise.resolve({
        status: "ok",
        appointment: {
          ...ATENCION_BASE,
          status: "no_show",
          startAt: Date.now() - 60 * 60 * 1000,
          endAt: Date.now(),
        },
      });
    comoProfesional(port);
    renderAt("/profesional/agenda/aten-ficticio-1");

    expect(
      await screen.findByText(/El estudiante todavía no entrega la justificación/),
    ).toBeDefined();
    expect(screen.queryByRole("button", { name: /Cerrar como inasistencia/ })).toBeNull();
  });
});

describe("enlace de Google Meet (TI2-164)", () => {
  const EN_LINEA = { ...ATENCION_FUTURA, modality: "online", spaceId: undefined } as const;

  test("la agenda señala las atenciones en línea sin enlace", async () => {
    const port = puertoAgendaBase();
    port.listAppointments = () =>
      Promise.resolve({ status: "ok", appointments: [{ ...EN_LINEA }] });
    port.getOnlineAccess = () => Promise.resolve({ status: "pending" });
    comoProfesional(port);
    renderAt("/profesional/agenda");

    expect(await screen.findByText("Enlace de Meet pendiente")).toBeDefined();
    expect(screen.getByText("1 atención en línea no tiene enlace de Google Meet.")).toBeDefined();
  });

  test("una atención que dejó de necesitar enlace no conserva la marca de la lectura anterior", async () => {
    const port = puertoAgendaBase();
    const OTRA_EN_LINEA = { ...EN_LINEA, id: "aten-ficticio-futura-2" } as const;
    let emitir: ((result: Awaited<ReturnType<AgendaPort["listAppointments"]>>) => void) | undefined;
    port.watchAppointments = (onChange) => {
      emitir = onChange;
      onChange({
        status: "ok",
        appointments: [{ ...EN_LINEA }, { ...OTRA_EN_LINEA }],
      });
      return () => {};
    };
    let hang = false;
    port.getOnlineAccess = () =>
      hang ? new Promise(() => {}) : Promise.resolve({ status: "pending" });
    comoProfesional(port);
    renderAt("/profesional/agenda");

    expect(await screen.findAllByText("Enlace de Meet pendiente")).toHaveLength(2);

    // La segunda atención ya no necesita enlace, pero la lectura de acceso de la
    // primera queda en curso: la marca vieja no debe sobrevivir en la fila.
    hang = true;
    act(() =>
      emitir?.({
        status: "ok",
        appointments: [{ ...EN_LINEA }, { ...OTRA_EN_LINEA, status: "completed" }],
      }),
    );

    expect(screen.getAllByText("Enlace de Meet pendiente")).toHaveLength(1);
    expect(screen.getByText("1 atención en línea no tiene enlace de Google Meet.")).toBeDefined();
  });

  test("agrega el enlace y luego lo muestra como vigente para reemplazarlo", async () => {
    const port = puertoAgendaBase();
    let enlace: string | null = null;
    port.getAppointment = () => Promise.resolve({ status: "ok", appointment: { ...EN_LINEA } });
    port.getOnlineAccess = () =>
      Promise.resolve(
        enlace === null ? { status: "pending" } : { status: "available", link: enlace },
      );
    const setLink = vi.fn<AgendaPort["setOnlineAccessLink"]>((input) => {
      enlace = input.link;
      return Promise.resolve({ status: "saved" });
    });
    port.setOnlineAccessLink = setLink;
    comoProfesional(port);
    renderAt("/profesional/agenda/aten-ficticio-futura");

    expect(await screen.findByText(/Enlace pendiente/)).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "Agregar enlace" }));
    expect(
      await screen.findByText("Pega el enlace de Google Meet de esta atención."),
    ).toBeDefined();
    expect(setLink).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText("Enlace de la reunión"), {
      target: { value: " https://meet.google.com/abc-defg-hij " },
    });
    fireEvent.click(screen.getByRole("button", { name: "Agregar enlace" }));

    expect(await screen.findByText(/Enlace guardado/)).toBeDefined();
    expect(setLink).toHaveBeenCalledWith({
      appointmentId: EN_LINEA.id,
      link: "https://meet.google.com/abc-defg-hij",
    });
    const vigente = await screen.findByRole("link", { name: /se abre en una pestaña nueva/ });
    expect(vigente.getAttribute("href")).toBe("https://meet.google.com/abc-defg-hij");
    expect(screen.getByRole("button", { name: "Reemplazar enlace" })).toBeDefined();
  });

  test("un enlace de otro dominio se explica con la regla del dominio y no se envía", async () => {
    const port = puertoAgendaBase();
    port.getAppointment = () => Promise.resolve({ status: "ok", appointment: { ...EN_LINEA } });
    port.getOnlineAccess = () => Promise.resolve({ status: "pending" });
    const setLink = vi.fn<AgendaPort["setOnlineAccessLink"]>(() =>
      Promise.resolve({ status: "saved" }),
    );
    port.setOnlineAccessLink = setLink;
    comoProfesional(port);
    renderAt("/profesional/agenda/aten-ficticio-futura");

    const campo = await screen.findByLabelText("Enlace de la reunión");
    fireEvent.change(campo, { target: { value: "https://otro.example/sala" } });
    fireEvent.click(screen.getByRole("button", { name: "Agregar enlace" }));

    expect(
      await screen.findByText("El enlace debe ser de Google Meet (meet.google.com)."),
    ).toBeDefined();
    expect(campo.getAttribute("aria-invalid")).toBe("true");
    expect(document.activeElement).toBe(campo);
    expect(setLink).not.toHaveBeenCalled();
  });

  test("un enlace que ya usa otra atención muestra el mensaje público del Backend", async () => {
    const port = puertoAgendaBase();
    port.getAppointment = () => Promise.resolve({ status: "ok", appointment: { ...EN_LINEA } });
    port.getOnlineAccess = () => Promise.resolve({ status: "pending" });
    port.setOnlineAccessLink = () =>
      Promise.resolve({
        status: "error",
        error: { code: "conflict", message: "Ese enlace ya está en otra atención." },
      });
    comoProfesional(port);
    renderAt("/profesional/agenda/aten-ficticio-futura");

    fireEvent.change(await screen.findByLabelText("Enlace de la reunión"), {
      target: { value: "https://meet.google.com/abc-defg-hij" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Agregar enlace" }));

    expect(await screen.findByText("Ese enlace ya está en otra atención.")).toBeDefined();
  });

  test("una atención presencial no muestra la sección del enlace", async () => {
    const port = puertoAgendaBase();
    port.getAppointment = () =>
      Promise.resolve({ status: "ok", appointment: { ...ATENCION_FUTURA } });
    comoProfesional(port);
    renderAt("/profesional/agenda/aten-ficticio-futura");

    await screen.findByLabelText("Cambiar a");
    expect(screen.queryByRole("region", { name: "Enlace de Google Meet" })).toBeNull();
  });
});

describe("archivo .ics del Profesional", () => {
  beforeEach(() => {
    URL.createObjectURL = vi.fn(() => "blob:ics-ficticio");
    URL.revokeObjectURL = vi.fn();
  });

  test("una atención vigente descarga el .ics de esa atención", async () => {
    const port = puertoAgendaBase();
    port.getAppointment = () =>
      Promise.resolve({ status: "ok", appointment: { ...ATENCION_FUTURA } });
    const getFile = vi.fn<AgendaPort["getAppointmentCalendarFile"]>(() =>
      Promise.resolve({
        status: "ok",
        file: { fileName: "atencion-programada.ics", content: "BEGIN:VCALENDAR" },
      }),
    );
    port.getAppointmentCalendarFile = getFile;
    comoProfesional(port);
    renderAt("/profesional/agenda/aten-ficticio-futura");

    fireEvent.click(await screen.findByRole("button", { name: "Descargar .ics" }));

    expect(await screen.findByText("Descargamos el archivo .ics de esta atención.")).toBeDefined();
    expect(getFile).toHaveBeenCalledWith("aten-ficticio-futura");
    expect(URL.createObjectURL).toHaveBeenCalledTimes(1);
  });

  test("un rechazo del Backend se informa sin descargar", async () => {
    const port = puertoAgendaBase();
    port.getAppointment = () =>
      Promise.resolve({ status: "ok", appointment: { ...ATENCION_FUTURA } });
    port.getAppointmentCalendarFile = () => Promise.resolve({ status: "denied" });
    comoProfesional(port);
    renderAt("/profesional/agenda/aten-ficticio-futura");

    fireEvent.click(await screen.findByRole("button", { name: "Descargar .ics" }));

    expect((await screen.findByRole("alert")).textContent).toBe(ACCESS_DENIED_MESSAGE);
    expect(URL.createObjectURL).not.toHaveBeenCalled();
  });

  test("una atención que ya no está vigente no ofrece el .ics", async () => {
    const port = puertoAgendaBase();
    port.getAppointment = () =>
      Promise.resolve({
        status: "ok",
        appointment: { ...ATENCION_FUTURA, status: "cancelled_by_cereti" },
      });
    comoProfesional(port);
    renderAt("/profesional/agenda/aten-ficticio-futura");

    await screen.findByText("Cancelada por CERETI");
    expect(screen.queryByRole("button", { name: "Descargar .ics" })).toBeNull();
  });
});
