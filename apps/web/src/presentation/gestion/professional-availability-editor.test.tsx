// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { createAppRouter } from "../routes/router.tsx";
import type { WebSessionRole, WebSessionState } from "../session/session-state.ts";
import type { AgendaPort } from "../../application/agenda/agenda-port.ts";
import { setAgendaPortForTests } from "./professional-availability-data.ts";

/**
 * Pruebas del editor de disponibilidad del Profesional (TI2-103).
 *
 * Integración por el router real (incluye guards): la sesión simulada es de
 * Profesional, salvo los casos de denegación. El puerto de agenda se inyecta
 * por pruebas para fijar respuestas; el cableado real puerto→adaptador lo
 * cubren las pruebas del adaptador, `tsc` y el build. Todos los datos son
 * ficticios y la confirmación visible la emite el Backend.
 */

let mockedSession: WebSessionState;
let mockedPair:
  | {
      session: WebSessionState;
      role: WebSessionRole;
    }
  | undefined;
let mockedBackendConfigured = true;

vi.mock("convex/react", () => ({ useQuery: () => mockedSession }));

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

function puertoOk(): AgendaPort {
  return {
    findBookingProfessionals: () => Promise.resolve({ status: "none" }),
    searchSlots: () => Promise.resolve({ status: "empty" }),
    reserveSlot: () =>
      Promise.resolve({
        status: "error",
        error: { code: "no_availability", message: "El cupo ya no está disponible." },
      }),
    // Cancelación visible (TI2-113): el editor del Profesional no cancela.
    cancelReservation: () => Promise.resolve({ status: "denied" }),
    rescheduleAppointment: () => Promise.resolve({ status: "denied" }),
    submitAppointmentJustification: () => Promise.resolve({ status: "denied" }),
    reviewAppointmentJustification: () => Promise.resolve({ status: "denied" }),
    getOnlineAccess: () => Promise.resolve({ status: "denied" }),
    setOnlineAccessLink: () => Promise.resolve({ status: "denied" }),
    getAppointmentCalendarFile: () => Promise.resolve({ status: "denied" }),
    listAvailability: () =>
      Promise.resolve({
        status: "ok",
        blocks: [
          {
            id: "bloque-ficticio-1",
            professionalId: "pro-ficticio-1",
            weekday: 1,
            startMinute: 540,
            endMinute: 720,
            slotMinutes: 60,
            modality: "inPerson",
            spaceId: "esp-1",
            version: "v1",
          },
        ],
        exceptions: [
          { id: "excepcion-ficticia-1", date: "2026-05-04", kind: "cancelled", version: "v1" },
          {
            id: "excepcion-ficticia-2",
            date: "2026-05-05",
            kind: "cancelled",
            blockId: "bloque-ficticio-1",
            version: "v1",
          },
          {
            id: "excepcion-ficticia-3",
            date: "2026-05-06",
            kind: "added",
            windows: [
              {
                startMinute: 600,
                endMinute: 660,
                slotMinutes: 30,
                modality: "inPerson",
                spaceId: "esp-2",
              },
            ],
            version: "v1",
          },
        ],
      }),
    saveBlock: () => Promise.resolve({ status: "saved", blockId: "bloque-ficticio-9" }),
    saveException: () => Promise.resolve({ status: "saved", exceptionId: "excepcion-ficticia-9" }),
    updateBlock: () => Promise.resolve({ status: "saved" }),
    setBlockActive: () => Promise.resolve({ status: "saved" }),
    removeException: () => Promise.resolve({ status: "saved" }),
    listAppointments: () => Promise.resolve({ status: "empty" }),
    getAppointment: () => Promise.resolve({ status: "denied" }),
    changeAppointmentStatus: () =>
      Promise.resolve({
        status: "rejected",
        cause: "transition_not_allowed",
      }),
    // Solo salas vigentes: `listSpaces` no entrega las deshabilitadas.
    listSpaces: () =>
      Promise.resolve({
        status: "ok",
        spaces: [
          {
            id: "esp-1",
            campus: "Campus Norte",
            building: "Edificio A",
            floor: "Piso 1",
            room: "Sala 101",
            accessConditions: "Rampa lateral.",
            arrivalInstructions: "Entrar por el acceso norte.",
            version: "v1",
          },
          {
            id: "esp-2",
            campus: "Campus Norte",
            building: "Edificio B",
            floor: "Piso 2",
            room: "Sala 204",
            accessConditions: "Ascensor.",
            arrivalInstructions: "Subir por el ascensor central.",
            version: "v1",
          },
        ],
      }),
    saveSpace: (input) =>
      Promise.resolve({
        status: "saved",
        space: {
          id: input.id ?? "esp-ficticio-9",
          campus: input.campus,
          building: input.building,
          floor: input.floor,
          room: input.room,
          accessConditions: input.accessConditions,
          arrivalInstructions: input.arrivalInstructions,
          version: "v1",
        },
      }),
    setSpaceActive: (input) =>
      Promise.resolve({
        status: "saved",
        space: {
          id: input.spaceId,
          campus: "Campus Norte",
          building: "Edificio A",
          floor: "Piso 1",
          room: "Sala 101",
          accessConditions: "Rampa lateral.",
          arrivalInstructions: "Entrar por el acceso norte.",
          version: "v1",
        },
        isActive: input.isActive,
      }),
  };
}

function comoProfesional(port: AgendaPort | null = puertoOk()) {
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

/**
 * Puerto cuya disponibilidad vive en memoria: crear, editar, desactivar y
 * retirar cambian lo que devuelve la siguiente lectura, como el Backend.
 */
function conDisponibilidadEnMemoria(port: AgendaPort): AgendaPort {
  type Lectura = Extract<Awaited<ReturnType<AgendaPort["listAvailability"]>>, { status: "ok" }>;
  let bloques: Lectura["blocks"] = [];
  let excepciones: Lectura["exceptions"] = [];
  let cargado = false;
  const leerBase = port.listAvailability;
  async function asegurar() {
    if (!cargado) {
      const base = await leerBase();
      if (base.status === "ok") {
        bloques = base.blocks;
        excepciones = base.exceptions;
      }
      cargado = true;
    }
  }
  return {
    ...port,
    async listAvailability() {
      await asegurar();
      return bloques.length === 0 && excepciones.length === 0
        ? { status: "empty" }
        : { status: "ok", blocks: bloques, exceptions: excepciones };
    },
    async saveBlock(input) {
      await asegurar();
      bloques = [
        ...bloques,
        { ...input, id: "bloque-ficticio-9", professionalId: "pro-ficticio-1", version: "v1" },
      ];
      return { status: "saved", blockId: "bloque-ficticio-9" };
    },
    async updateBlock({ blockId, ...campos }) {
      await asegurar();
      bloques = bloques.map((bloque) =>
        bloque.id === blockId
          ? { ...campos, id: bloque.id, professionalId: bloque.professionalId, version: "v1" }
          : bloque,
      );
      return { status: "saved" };
    },
    async setBlockActive({ blockId }) {
      await asegurar();
      bloques = bloques.filter((bloque) => bloque.id !== blockId);
      return { status: "saved" };
    },
    async removeException({ exceptionId }) {
      await asegurar();
      excepciones = excepciones.filter((excepcion) => excepcion.id !== exceptionId);
      return { status: "saved" };
    },
  };
}

async function abrirBloque() {
  fireEvent.click(await screen.findByRole("button", { name: "Nuevo bloque" }));
  return screen.getByRole("dialog", { name: "Nuevo bloque recurrente" });
}

async function abrirExcepcion() {
  fireEvent.click(await screen.findByRole("button", { name: "Nueva excepción" }));
  return screen.getByRole("dialog", { name: "Nueva excepción" });
}

function completarBloqueValido() {
  fireEvent.change(screen.getByLabelText("Día de la semana"), { target: { value: "2" } });
  fireEvent.change(screen.getByLabelText("Inicio (HH:MM)"), { target: { value: "09:00" } });
  fireEvent.change(screen.getByLabelText("Término (HH:MM)"), { target: { value: "10:00" } });
  fireEvent.change(screen.getByLabelText("Duración del cupo (minutos)"), {
    target: { value: "30" },
  });
  fireEvent.change(screen.getByLabelText("Modalidad"), { target: { value: "online" } });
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

describe("editor de disponibilidad (TI2-103)", () => {
  test("carga muestra estado y luego bloques y excepciones", async () => {
    let resolveList!: (value: Awaited<ReturnType<AgendaPort["listAvailability"]>>) => void;
    const pendiente = new Promise<Awaited<ReturnType<AgendaPort["listAvailability"]>>>(
      (resolve) => {
        resolveList = resolve;
      },
    );
    const port = puertoOk();
    port.listAvailability = () => pendiente;
    comoProfesional(port);
    renderAt("/profesional/disponibilidad");

    expect(await screen.findByText("Cargando la disponibilidad…")).toBeDefined();

    resolveList({
      status: "ok",
      blocks: [
        {
          id: "bloque-ficticio-1",
          professionalId: "pro-ficticio-1",
          weekday: 1,
          startMinute: 540,
          endMinute: 720,
          slotMinutes: 60,
          modality: "inPerson",
          spaceId: "esp-1",
          version: "v1",
        },
      ],
      exceptions: [
        { id: "excepcion-ficticia-1", date: "2026-05-04", kind: "cancelled", version: "v1" },
      ],
    });

    expect(await screen.findByText("2026-05-04")).toBeDefined();
    expect(await screen.findByRole("heading", { name: "Bloques recurrentes" })).toBeDefined();
    expect(screen.getAllByText("Lunes").length).toBeGreaterThan(0);
  });

  test("fallo de lectura muestra error y reintenta", async () => {
    const port = puertoOk();
    port.listAvailability = () =>
      Promise.resolve({
        status: "error",
        message: "No pudimos cargar la disponibilidad. Inténtalo de nuevo.",
      });
    comoProfesional(port);
    renderAt("/profesional/disponibilidad");

    expect(
      await screen.findByText("No pudimos cargar la disponibilidad. Inténtalo de nuevo."),
    ).toBeDefined();

    port.listAvailability = () => Promise.resolve({ status: "empty" });
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));

    expect(await screen.findByText("Sin bloques ni excepciones.")).toBeDefined();
  });

  test("denegación muestra aviso genérico sin detalles", async () => {
    const port = puertoOk();
    port.listAvailability = () => Promise.resolve({ status: "denied" });
    comoProfesional(port);
    renderAt("/profesional/disponibilidad");

    expect(
      await screen.findByText("No autorizado. Pide acceso por el canal oficial si corresponde."),
    ).toBeDefined();
    expect(screen.queryByText("Lunes")).toBeNull();
  });

  test("formulario vacío muestra errores de campo legibles", async () => {
    comoProfesional();
    renderAt("/profesional/disponibilidad");

    expect(await screen.findByRole("heading", { name: "Bloques recurrentes" })).toBeDefined();
    expect(screen.getAllByText("Lunes").length).toBeGreaterThan(0);

    await abrirBloque();
    const guardarBloque = screen.getByRole("button", { name: "Guardar bloque" });
    fireEvent.click(guardarBloque);

    expect(
      await screen.findByText("Elige un día de la semana entre domingo y sábado."),
    ).toBeDefined();
    expect(screen.getAllByText("Usa el formato HH:MM de 24 horas.").length).toBeGreaterThan(0);
  });

  test("rango invertido y modalidad inconsistente muestran errores asociados", async () => {
    comoProfesional();
    renderAt("/profesional/disponibilidad");

    expect(await screen.findByRole("heading", { name: "Bloques recurrentes" })).toBeDefined();
    expect(screen.getAllByText("Lunes").length).toBeGreaterThan(0);

    await abrirBloque();
    fireEvent.change(screen.getByLabelText("Día de la semana"), { target: { value: "1" } });
    fireEvent.change(screen.getByLabelText("Inicio (HH:MM)"), { target: { value: "12:00" } });
    fireEvent.change(screen.getByLabelText("Término (HH:MM)"), { target: { value: "10:00" } });
    fireEvent.change(screen.getByLabelText("Duración del cupo (minutos)"), {
      target: { value: "30" },
    });
    fireEvent.change(screen.getByLabelText("Modalidad"), { target: { value: "inPerson" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar bloque" }));

    expect(
      await screen.findByText("La hora de término debe ser posterior al inicio."),
    ).toBeDefined();
    expect(await screen.findByText("Elige la sala de la atención presencial.")).toBeDefined();
    expect(screen.getByLabelText("Sala").getAttribute("aria-invalid")).toBe("true");
  });

  test("TI4-70: la sala se elige entre las vigentes del catálogo y solo en la modalidad presencial", async () => {
    comoProfesional();
    renderAt("/profesional/disponibilidad");
    expect(await screen.findByRole("heading", { name: "Bloques recurrentes" })).toBeDefined();

    await abrirBloque();
    expect(screen.queryByLabelText("Sala")).toBeNull();
    fireEvent.change(screen.getByLabelText("Modalidad"), { target: { value: "inPerson" } });

    const sala = (await screen.findByRole("option", {
      name: "Campus Norte · Edificio A · Piso 1 · Sala 101",
    })) as HTMLOptionElement;
    expect(sala.value).toBe("esp-1");
    const opciones = Array.from(
      (screen.getByLabelText("Sala") as HTMLSelectElement).options,
      (option) => option.textContent,
    );
    expect(opciones).toEqual([
      "Elige una sala",
      "Campus Norte · Edificio A · Piso 1 · Sala 101",
      "Campus Norte · Edificio B · Piso 2 · Sala 204",
    ]);
    expect(screen.queryByPlaceholderText("esp-1")).toBeNull();

    fireEvent.change(screen.getByLabelText("Sala"), { target: { value: "esp-2" } });
    fireEvent.change(screen.getByLabelText("Modalidad"), { target: { value: "online" } });
    expect(screen.queryByLabelText("Sala")).toBeNull();
    fireEvent.change(screen.getByLabelText("Modalidad"), { target: { value: "inPerson" } });
    // Al volver a presencial la sala anterior no se conserva en silencio.
    expect((await screen.findByLabelText("Sala")) as HTMLSelectElement).toHaveProperty("value", "");
  });

  test("TI4-70: sin salas vigentes el selector lo explica y no se puede elegir", async () => {
    comoProfesional();
    const port = puertoOk();
    port.listSpaces = () => Promise.resolve({ status: "empty" });
    setAgendaPortForTests(port);
    renderAt("/profesional/disponibilidad");
    expect(await screen.findByRole("heading", { name: "Bloques recurrentes" })).toBeDefined();

    await abrirBloque();
    fireEvent.change(screen.getByLabelText("Modalidad"), { target: { value: "inPerson" } });
    expect(
      await screen.findByText("No hay salas vigentes. Pide a Administración que registre una."),
    ).toBeDefined();
    expect((screen.getByLabelText("Sala") as HTMLSelectElement).disabled).toBe(true);
  });

  test("guardado válido confirma con la respuesta del Backend por teclado", async () => {
    comoProfesional();
    renderAt("/profesional/disponibilidad");

    expect(await screen.findByRole("heading", { name: "Bloques recurrentes" })).toBeDefined();
    expect(screen.getAllByText("Lunes").length).toBeGreaterThan(0);

    await abrirBloque();
    completarBloqueValido();
    const guardar = screen.getByRole("button", { name: "Guardar bloque" });
    guardar.focus();
    expect(document.activeElement).toBe(guardar);
    fireEvent.click(guardar);

    expect(await screen.findByText("Bloque guardado")).toBeDefined();
    expect(
      await screen.findByText("Código bloque-ficticio-9. Guardado confirmado por el Backend.", {
        exact: false,
      }),
    ).toBeDefined();
  });

  test("fallo de guardado conserva el formulario y muestra el mensaje", async () => {
    const port = puertoOk();
    port.saveBlock = () =>
      Promise.resolve({
        status: "error",
        error: {
          code: "conflict",
          message: "La solicitud entra en conflicto con el estado actual.",
        },
      });
    comoProfesional(port);
    renderAt("/profesional/disponibilidad");

    expect(await screen.findByRole("heading", { name: "Bloques recurrentes" })).toBeDefined();
    expect(screen.getAllByText("Lunes").length).toBeGreaterThan(0);

    await abrirBloque();
    completarBloqueValido();
    fireEvent.click(screen.getByRole("button", { name: "Guardar bloque" }));

    expect(
      await screen.findByText("La solicitud entra en conflicto con el estado actual."),
    ).toBeDefined();
    expect(screen.queryByText("Bloque guardado")).toBeNull();
    // El diálogo sigue abierto y conserva lo escrito para reintentar.
    expect(screen.getByRole("dialog", { name: "Nuevo bloque recurrente" })).toBeDefined();
    expect((screen.getByLabelText("Inicio (HH:MM)") as HTMLInputElement).value).toBe("09:00");
  });

  test("guardado denegado muestra aviso sin filtrar", async () => {
    const port = puertoOk();
    port.saveBlock = () => Promise.resolve({ status: "denied" });
    comoProfesional(port);
    renderAt("/profesional/disponibilidad");

    expect(await screen.findByRole("heading", { name: "Bloques recurrentes" })).toBeDefined();
    expect(screen.getAllByText("Lunes").length).toBeGreaterThan(0);

    await abrirBloque();
    completarBloqueValido();
    fireEvent.click(screen.getByRole("button", { name: "Guardar bloque" }));

    expect(
      await screen.findByText("No autorizado. Pide acceso por el canal oficial si corresponde."),
    ).toBeDefined();
  });

  test("TI4-70: la cancelación puntual elige uno de los bloques propios", async () => {
    comoProfesional();
    renderAt("/profesional/disponibilidad");

    expect(await screen.findByRole("heading", { name: "Bloques recurrentes" })).toBeDefined();
    expect(screen.getAllByText("Lunes").length).toBeGreaterThan(0);

    await abrirExcepcion();
    fireEvent.change(screen.getByLabelText("Fecha (AAAA-MM-DD)"), {
      target: { value: "2026-05-05" },
    });
    fireEvent.change(screen.getByLabelText("Clase"), { target: { value: "cancelled" } });
    expect(
      Array.from(
        (screen.getByLabelText("Qué se cancela") as HTMLSelectElement).options,
        (option) => [option.value, option.textContent],
      ),
    ).toEqual([
      ["", "Todo el día"],
      ["bloque-ficticio-1", "Lunes, 09:00 – 12:00, presencial"],
    ]);
    expect(screen.queryByPlaceholderText("bloque-ficticio-1")).toBeNull();
    fireEvent.change(screen.getByLabelText("Qué se cancela"), {
      target: { value: "bloque-ficticio-1" },
    });

    // El agregado trae su propia ventana: el bloque elegido se descarta.
    fireEvent.change(screen.getByLabelText("Clase"), { target: { value: "added" } });
    expect(screen.queryByLabelText("Qué se cancela")).toBeNull();
    fireEvent.change(screen.getByLabelText("Clase"), { target: { value: "cancelled" } });
    expect((screen.getByLabelText("Qué se cancela") as HTMLSelectElement).value).toBe("");
  });

  test("una fecha imposible no se acepta aunque tenga forma correcta", async () => {
    comoProfesional();
    renderAt("/profesional/disponibilidad");

    expect(await screen.findByRole("heading", { name: "Bloques recurrentes" })).toBeDefined();
    expect(screen.getAllByText("Lunes").length).toBeGreaterThan(0);

    await abrirExcepcion();
    fireEvent.change(screen.getByLabelText("Fecha (AAAA-MM-DD)"), {
      target: { value: "2026-02-29" },
    });
    fireEvent.change(screen.getByLabelText("Clase"), { target: { value: "cancelled" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar excepción" }));

    expect(await screen.findByText("Esa fecha no existe en el calendario.")).toBeDefined();
    expect(screen.queryByText("Excepción guardada")).toBeNull();
  });

  test("excepción válida confirma con la respuesta del Backend y conserva el detalle", async () => {
    comoProfesional();
    renderAt("/profesional/disponibilidad");

    expect(await screen.findByRole("heading", { name: "Bloques recurrentes" })).toBeDefined();
    expect(screen.getAllByText("Lunes").length).toBeGreaterThan(0);

    await abrirExcepcion();
    fireEvent.change(screen.getByLabelText("Fecha (AAAA-MM-DD)"), {
      target: { value: "2026-05-07" },
    });
    fireEvent.change(screen.getByLabelText("Clase"), { target: { value: "cancelled" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar excepción" }));

    const confirmationHeading = await screen.findByText("Excepción guardada");
    const confirmation = confirmationHeading.closest("div");
    if (confirmation === null) {
      throw new Error("Se esperaba el bloque de confirmación de la excepción");
    }
    const view = within(confirmation);
    // El detalle sobrevive al limpiarse el formulario.
    expect(view.getByText("2026-05-07")).toBeDefined();
    expect(view.getByText("Día completo")).toBeDefined();
    expect(view.getByText("Guardado confirmado por el Backend.")).toBeDefined();
  });

  test("distingue el alcance de las cancelaciones y detalla el agregado", async () => {
    comoProfesional();
    renderAt("/profesional/disponibilidad");

    const heading = await screen.findByRole("heading", { name: "Excepciones" });
    const section = heading.closest("section");
    if (section === null) {
      throw new Error("Se esperaba la sección de excepciones");
    }
    const view = within(section);

    expect(view.getByText("2026-05-04")).toBeDefined();
    expect(view.getByText("Día completo")).toBeDefined();
    expect(view.getByText("2026-05-05")).toBeDefined();
    expect(view.getByText("Bloque del Lunes, 09:00 – 12:00, presencial")).toBeDefined();
    expect(view.queryByText(/bloque-ficticio-1/)).toBeNull();
    expect(view.getByText("2026-05-06")).toBeDefined();
    expect(view.getByText("10:00 – 11:00", { exact: false })).toBeDefined();
    expect(view.getByText("30 minutos", { exact: false })).toBeDefined();
    expect(view.getAllByText("Presencial", { exact: false }).length).toBeGreaterThan(0);
    // La sala se nombra con el catálogo vigente, sin su identificador.
    expect(
      await view.findByText("Campus Norte · Edificio B · Piso 2 · Sala 204", { exact: false }),
    ).toBeDefined();
    expect(view.queryByText(/esp-2/)).toBeNull();
  });

  test("controles cumplen alto táctil, foco por teclado y ancho fluido", async () => {
    comoProfesional();
    renderAt("/profesional/disponibilidad");

    function comprobarCampos(cantidad: number) {
      const fields = [...screen.getAllByRole("textbox"), ...screen.getAllByRole("combobox")];
      expect(fields.length).toBe(cantidad);
      for (const field of fields) {
        // Alto táctil de 44px según DESIGN.md mediante la clase compartida.
        expect(field.className).toContain("min-h-[44px]");
        // Ancho fluido y min-w-0 para refluir dentro de la cuadrícula estrecha.
        expect(field.className).toContain("w-full");
        expect(field.className).toContain("min-w-0");
        // Borde visible antes del foco, según DESIGN.md.
        expect(field.className).toContain("border-outline");
        expect(field.getAttribute("style") ?? "").not.toContain("width");
        // Operable por teclado.
        field.focus();
        expect(document.activeElement).toBe(field);
      }
    }

    await abrirBloque();
    // Revela el selector de sala de la modalidad presencial.
    fireEvent.change(screen.getByLabelText("Modalidad"), { target: { value: "inPerson" } });
    await screen.findByRole("option", { name: "Campus Norte · Edificio A · Piso 1 · Sala 101" });
    comprobarCampos(6);
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));

    await abrirExcepcion();
    fireEvent.change(screen.getByLabelText("Clase"), { target: { value: "cancelled" } });
    comprobarCampos(3);
    // Revela los campos del agregado con su sala.
    fireEvent.change(screen.getByLabelText("Clase"), { target: { value: "added" } });
    fireEvent.change(screen.getByLabelText("Modalidad del agregado"), {
      target: { value: "inPerson" },
    });
    await screen.findByRole("option", { name: "Campus Norte · Edificio A · Piso 1 · Sala 101" });
    comprobarCampos(7);
  });

  test("las acciones van antes de los listados y ningún formulario queda desplegado", async () => {
    comoProfesional();
    renderAt("/profesional/disponibilidad");

    const nuevoBloque = await screen.findByRole("button", { name: "Nuevo bloque" });
    const nuevaExcepcion = screen.getByRole("button", { name: "Nueva excepción" });
    const listado = screen.getByRole("heading", { name: "Bloques recurrentes" });

    expect(nuevoBloque.compareDocumentPosition(listado)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(nuevaExcepcion.compareDocumentPosition(listado)).toBe(Node.DOCUMENT_POSITION_FOLLOWING);
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(screen.queryByLabelText("Día de la semana")).toBeNull();
    expect(screen.queryByLabelText("Fecha (AAAA-MM-DD)")).toBeNull();
  });

  test("cada acción abre su formulario con el foco en el primer campo", async () => {
    comoProfesional();
    renderAt("/profesional/disponibilidad");

    const bloque = await abrirBloque();
    expect(bloque.getAttribute("aria-modal")).toBe("true");
    expect(document.activeElement).toBe(screen.getByLabelText("Día de la semana"));
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));

    await abrirExcepcion();
    expect(document.activeElement).toBe(screen.getByLabelText("Fecha (AAAA-MM-DD)"));
  });

  test("cancelar no guarda, descarta lo escrito y devuelve el foco al botón", async () => {
    const port = puertoOk();
    const saveBlock = vi.fn(port.saveBlock);
    port.saveBlock = saveBlock;
    comoProfesional(port);
    renderAt("/profesional/disponibilidad");

    await abrirBloque();
    fireEvent.change(screen.getByLabelText("Inicio (HH:MM)"), { target: { value: "09:00" } });
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));

    expect(screen.queryByRole("dialog")).toBeNull();
    expect(saveBlock).not.toHaveBeenCalled();
    expect(screen.queryByText("Bloque guardado")).toBeNull();
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole("button", { name: "Nuevo bloque" })),
    );

    await abrirBloque();
    expect((screen.getByLabelText("Inicio (HH:MM)") as HTMLInputElement).value).toBe("");
  });

  test("Escape cierra el diálogo y devuelve el foco a su botón", async () => {
    comoProfesional();
    renderAt("/profesional/disponibilidad");

    await abrirExcepcion();
    fireEvent.keyDown(screen.getByLabelText("Fecha (AAAA-MM-DD)"), { key: "Escape" });

    expect(screen.queryByRole("dialog")).toBeNull();
    await waitFor(() =>
      expect(document.activeElement).toBe(screen.getByRole("button", { name: "Nueva excepción" })),
    );
  });

  test("Tab no sale del diálogo en ninguna dirección", async () => {
    comoProfesional();
    renderAt("/profesional/disponibilidad");

    await abrirBloque();
    const primero = screen.getByLabelText("Día de la semana");
    const ultimo = screen.getByRole("button", { name: "Guardar bloque" });

    ultimo.focus();
    fireEvent.keyDown(ultimo, { key: "Tab" });
    expect(document.activeElement).toBe(primero);

    fireEvent.keyDown(primero, { key: "Tab", shiftKey: true });
    expect(document.activeElement).toBe(ultimo);
  });

  test("con campos inválidos el diálogo sigue abierto y enfoca el primero", async () => {
    comoProfesional();
    renderAt("/profesional/disponibilidad");

    await abrirBloque();
    fireEvent.click(screen.getByRole("button", { name: "Guardar bloque" }));

    expect(
      await screen.findByText("Elige un día de la semana entre domingo y sábado."),
    ).toBeDefined();
    const dia = screen.getByLabelText("Día de la semana");
    expect(screen.getByRole("dialog", { name: "Nuevo bloque recurrente" })).toBeDefined();
    expect(document.activeElement).toBe(dia);
    expect(dia.className).toContain("border-error");
    expect(dia.className).not.toContain("border-outline");
  });

  test("guardar cierra el diálogo, relee el listado del Backend y enfoca la confirmación", async () => {
    const port = conDisponibilidadEnMemoria(puertoOk());
    comoProfesional(port);
    renderAt("/profesional/disponibilidad");

    await abrirBloque();
    completarBloqueValido();
    fireEvent.click(screen.getByRole("button", { name: "Guardar bloque" }));

    const mensajeGuardado = await screen.findByRole("heading", { name: "Bloque guardado" });
    expect(screen.queryByRole("dialog")).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(mensajeGuardado));

    const listaBloques = screen
      .getByRole("heading", { name: "Bloques recurrentes" })
      .closest("section");
    if (listaBloques === null) {
      throw new Error("Se esperaba la sección de bloques");
    }
    expect(await within(listaBloques).findByText("Martes")).toBeDefined();
  });

  test("TI4-70: si la relectura falla tras guardar, confirma el guardado y «Actualizar» solo vuelve a leer", async () => {
    const port = puertoOk();
    const saveBlock = vi.fn(port.saveBlock);
    port.saveBlock = saveBlock;
    let lecturas = 0;
    const lecturaInicial = port.listAvailability;
    port.listAvailability = () => {
      lecturas += 1;
      return lecturas === 2
        ? Promise.resolve({ status: "error", message: "Lectura caída" })
        : lecturaInicial();
    };
    comoProfesional(port);
    renderAt("/profesional/disponibilidad");

    await abrirBloque();
    completarBloqueValido();
    fireEvent.click(screen.getByRole("button", { name: "Guardar bloque" }));

    expect(await screen.findByRole("heading", { name: "Bloque guardado" })).toBeDefined();
    expect(await screen.findByText("No pudimos actualizar la lista.")).toBeDefined();
    // El listado anterior sigue a la vista; no hay invitación a guardar de nuevo.
    expect(screen.getAllByText("Lunes").length).toBeGreaterThan(0);
    expect(screen.queryByRole("button", { name: "Reintentar" })).toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Actualizar" }));
    await waitFor(() => expect(screen.queryByText("No pudimos actualizar la lista.")).toBeNull());
    expect(lecturas).toBe(3);
    expect(saveBlock).toHaveBeenCalledTimes(1);
  });

  test("TI4-70: editar un bloque abre el formulario con sus datos y el cambio se ve tras releer", async () => {
    const port = conDisponibilidadEnMemoria(puertoOk());
    const updateBlock = vi.fn(port.updateBlock);
    port.updateBlock = updateBlock;
    comoProfesional(port);
    renderAt("/profesional/disponibilidad");

    fireEvent.click(
      await screen.findByRole("button", {
        name: "Editar el bloque del Lunes, 09:00 – 12:00, presencial",
      }),
    );
    expect(screen.getByRole("dialog", { name: "Editar bloque recurrente" })).toBeDefined();
    expect((screen.getByLabelText("Día de la semana") as HTMLSelectElement).value).toBe("1");
    expect((screen.getByLabelText("Inicio (HH:MM)") as HTMLInputElement).value).toBe("09:00");
    expect(((await screen.findByLabelText("Sala")) as HTMLSelectElement).value).toBe("esp-1");

    fireEvent.change(screen.getByLabelText("Día de la semana"), { target: { value: "4" } });
    fireEvent.click(screen.getByRole("button", { name: "Guardar cambios" }));

    expect(await screen.findByRole("heading", { name: "Bloque actualizado" })).toBeDefined();
    expect(updateBlock).toHaveBeenCalledWith({
      blockId: "bloque-ficticio-1",
      weekday: 4,
      startMinute: 540,
      endMinute: 720,
      slotMinutes: 60,
      modality: "inPerson",
      spaceId: "esp-1",
    });
    expect(await screen.findByText("Jueves")).toBeDefined();
  });

  test("TI4-70: desactivar pide confirmación y el bloque deja de listarse", async () => {
    const port = conDisponibilidadEnMemoria(puertoOk());
    const setBlockActive = vi.fn(port.setBlockActive);
    port.setBlockActive = setBlockActive;
    comoProfesional(port);
    renderAt("/profesional/disponibilidad");

    const desactivar = await screen.findByRole("button", {
      name: "Desactivar el bloque del Lunes, 09:00 – 12:00, presencial",
    });
    fireEvent.click(desactivar);
    const confirmacion = screen.getByRole("dialog", { name: "Desactivar bloque" });
    // Mientras no se pueda reactivar desde la Web, la confirmación lo advierte (TI4-70).
    expect(confirmacion.textContent).toContain(
      "Por ahora no se puede volver a activar desde esta pantalla.",
    );
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));
    expect(setBlockActive).not.toHaveBeenCalled();
    await waitFor(() => expect(document.activeElement).toBe(desactivar));

    fireEvent.click(desactivar);
    fireEvent.click(screen.getByRole("button", { name: "Desactivar bloque" }));

    expect(await screen.findByRole("heading", { name: "Bloque desactivado" })).toBeDefined();
    expect(setBlockActive).toHaveBeenCalledWith({ blockId: "bloque-ficticio-1", isActive: false });
    expect(await screen.findByText("No hay bloques vigentes.")).toBeDefined();
  });

  test("TI4-70: retirar una excepción la quita del listado; un rechazo se muestra sin cerrar", async () => {
    const port = conDisponibilidadEnMemoria(puertoOk());
    let primerIntento = true;
    const retirarEnMemoria = port.removeException;
    port.removeException = (input) => {
      if (primerIntento) {
        primerIntento = false;
        return Promise.resolve({
          status: "error",
          error: { code: "conflict", message: "La excepción cambió. Vuelve a intentarlo." },
        });
      }
      return retirarEnMemoria(input);
    };
    comoProfesional(port);
    renderAt("/profesional/disponibilidad");

    fireEvent.click(
      await screen.findByRole("button", { name: "Retirar la excepción del 2026-05-04" }),
    );
    fireEvent.click(screen.getByRole("button", { name: "Retirar excepción" }));
    expect(await screen.findByText("La excepción cambió. Vuelve a intentarlo.")).toBeDefined();
    expect(screen.getByRole("dialog", { name: "Retirar excepción" })).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: "Retirar excepción" }));
    expect(await screen.findByRole("heading", { name: "Excepción retirada" })).toBeDefined();
    await waitFor(() => expect(screen.queryByText("2026-05-04")).toBeNull());
  });

  test("abrir otro formulario retira la confirmación anterior", async () => {
    comoProfesional();
    renderAt("/profesional/disponibilidad");

    await abrirBloque();
    completarBloqueValido();
    fireEvent.click(screen.getByRole("button", { name: "Guardar bloque" }));
    await screen.findByRole("heading", { name: "Bloque guardado" });

    await abrirExcepcion();
    expect(screen.queryByRole("heading", { name: "Bloque guardado" })).toBeNull();
  });

  test("sin lectura autorizada no se ofrecen las acciones de crear", async () => {
    const port = puertoOk();
    port.listAvailability = () => Promise.resolve({ status: "denied" });
    comoProfesional(port);
    renderAt("/profesional/disponibilidad");

    await screen.findByText("No autorizado. Pide acceso por el canal oficial si corresponde.");
    expect(screen.queryByRole("button", { name: "Nuevo bloque" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Nueva excepción" })).toBeNull();
  });

  test("el retorno a solicitudes se distingue del texto normal", async () => {
    comoProfesional();
    renderAt("/profesional/disponibilidad");

    const volver = await screen.findByRole("link", { name: "Volver a solicitudes" });
    expect(volver.getAttribute("href")).toBe("/profesional/solicitudes");
    expect(volver.className).toContain("underline");
    expect(volver.className).not.toContain("no-underline");
    expect(volver.className).toContain("text-primary");
  });

  test("navegación del profesional conserva enlaces visibles y operables por teclado", async () => {
    comoProfesional();
    renderAt("/profesional/disponibilidad");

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
    expect(
      within(nav).getByRole("link", { name: "Disponibilidad" }).getAttribute("aria-current"),
    ).toBe("page");
    for (const link of links) {
      link.focus();
      expect(document.activeElement).toBe(link);
    }
    expect(screen.getByRole("button", { name: "Cerrar sesión" })).toBeDefined();
  });
});

describe("guard de la ruta de disponibilidad (TI2-103)", () => {
  test("sin sesión redirige al acceso conservando el retorno", async () => {
    mockedSession = SIN_SESION;
    mockedPair = PAR_SIN_SESION;
    const { router } = renderAt("/profesional/disponibilidad");

    await waitFor(() => expect(router.state.location.pathname).toBe("/login"));
    expect(router.state.location.search).toMatchObject({
      redirect: "/profesional/disponibilidad",
    });
    expect(screen.queryByRole("heading", { name: "Disponibilidad" })).toBeNull();
  });

  test("otro rol va a denegado sin contenido del editor", async () => {
    mockedSession = SESION_INTERN;
    mockedPair = PAR_INTERN;
    const { router } = renderAt("/profesional/disponibilidad");

    await waitFor(() => expect(router.state.location.pathname).toBe("/denegado"));
    expect(screen.queryByRole("heading", { name: "Disponibilidad" })).toBeNull();
  });

  // TI2-126: editar disponibilidad es exclusivo del Profesional dueño de sus
  // bloques. El Administrador no la edita (matriz TI2-5) y la ruta se deniega.
  test("el Administrador ve denegado sin contenido del editor", async () => {
    mockedSession = SESION_ADMIN;
    mockedPair = PAR_ADMIN;
    const { router } = renderAt("/profesional/disponibilidad");

    await waitFor(() => expect(router.state.location.pathname).toBe("/denegado"));
    expect(await screen.findByRole("heading", { name: "Acceso denegado" })).toBeDefined();
    expect(screen.queryByRole("heading", { name: "Disponibilidad" })).toBeNull();
  });
});
