// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { createMemoryHistory, RouterProvider } from "@tanstack/react-router";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { createAppRouter } from "../routes/router.tsx";
import type { WebSessionRole, WebSessionState } from "../session/session-state.ts";
import type { Space } from "../../../../../convex/domain/index.ts";
import type { AgendaPort } from "../../application/agenda/agenda-port.ts";
import { setAgendaPortForTests } from "../../composition/agenda.ts";

/**
 * Pruebas del editor de espacios del Administrador (TI2-04, escritura real TI2-169).
 *
 * Integración por el router real (incluye guards): la sesión simulada es de
 * Administrador, salvo los casos de denegación. El puerto de agenda se
 * inyecta por pruebas con la API real simulada (crear, editar y deshabilitar
 * persisten en el doble); el cableado real puerto→adaptador lo cubren `tsc`,
 * el build y la verificación manual contra el entorno de TI2-30. Todos los
 * datos son ficticios y el guardado confirma persistencia en el catálogo.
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

let catalogThrows: Error | null = null;

vi.mock("./admin-space-editor-data.ts", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./admin-space-editor-data.ts")>();
  return {
    ...actual,
    useSpaceCatalog: (...args: Parameters<typeof actual.useSpaceCatalog>) => {
      if (catalogThrows !== null) {
        throw catalogThrows;
      }
      return actual.useSpaceCatalog(...args);
    },
  };
});

const SESION_ADMIN: WebSessionState = {
  status: "authenticated",
  email: "admin@uct.cl",
  name: "Administrador Ficticio",
  population: "personal",
};

const PAR_ADMIN: { session: WebSessionState; role: WebSessionRole } = {
  session: SESION_ADMIN,
  role: { status: "authenticated", role: "admin", email: "admin@uct.cl" },
};

const SIN_SESION: WebSessionState = { status: "unauthenticated" };

const PAR_SIN_SESION = {
  session: SIN_SESION,
  role: { status: "unauthenticated" },
} as const;

const ESPACIOS_FICTICIOS: ReadonlyArray<Space> = [
  {
    id: "esp-1",
    campus: "Campus Norte",
    building: "Edificio A",
    floor: "Piso 1",
    room: "Sala 101",
    accessConditions: "Acceso sin escaleras por rampa lateral.",
    arrivalInstructions:
      "Entrar por el acceso norte y seguir la señalización táctil hasta la sala.",
    version: "v1",
  },
  {
    id: "esp-2",
    campus: "Campus Norte",
    building: "Edificio B",
    floor: "Piso 2",
    room: "Sala 205",
    accessConditions: "Ascensor disponible junto al acceso principal.",
    arrivalInstructions: "Subir al segundo piso y girar a la derecha al salir del ascensor.",
    version: "v1",
  },
];

function puertoOk(): AgendaPort {
  return {
    findBookingProfessionals: () => Promise.resolve({ status: "none" }),
    searchSlots: () => Promise.resolve({ status: "empty" }),
    reserveSlot: () =>
      Promise.resolve({
        status: "error",
        error: { code: "no_availability", message: "El cupo ya no está disponible." },
      }),
    // Cancelación visible (TI2-113): el editor del Administrador no cancela.
    cancelReservation: () => Promise.resolve({ status: "denied" }),
    rescheduleAppointment: () => Promise.resolve({ status: "denied" }),
    submitAppointmentJustification: () => Promise.resolve({ status: "denied" }),
    reviewAppointmentJustification: () => Promise.resolve({ status: "denied" }),
    getOnlineAccess: () => Promise.resolve({ status: "denied" }),
    setOnlineAccessLink: () => Promise.resolve({ status: "denied" }),
    getAppointmentCalendarFile: () => Promise.resolve({ status: "denied" }),
    listAvailability: () => Promise.resolve({ status: "empty" }),
    saveBlock: () => Promise.resolve({ status: "saved", blockId: "bloque-ficticio-9" }),
    saveException: () => Promise.resolve({ status: "saved", exceptionId: "excepcion-ficticia-9" }),
    updateBlock: () => Promise.resolve({ status: "saved" }),
    setBlockActive: () => Promise.resolve({ status: "saved" }),
    removeException: () => Promise.resolve({ status: "saved" }),
    listSpaces: () => Promise.resolve({ status: "ok", spaces: ESPACIOS_FICTICIOS }),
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
    setSpaceActive: (input) => {
      const found = ESPACIOS_FICTICIOS.find((space) => space.id === input.spaceId);
      if (found === undefined) {
        return Promise.resolve({ status: "denied" as const });
      }
      return Promise.resolve({ status: "saved" as const, space: found, isActive: false });
    },
    listAppointments: () => Promise.resolve({ status: "empty" }),
    getAppointment: () => Promise.resolve({ status: "denied" }),
    changeAppointmentStatus: () =>
      Promise.resolve({
        status: "rejected",
        cause: "transition_not_allowed",
      }),
  };
}

function comoAdministrador(port: AgendaPort | null = puertoOk()) {
  mockedSession = SESION_ADMIN;
  mockedPair = PAR_ADMIN;
  setAgendaPortForTests(port);
}

function renderAt(path: string) {
  const router = createAppRouter({
    history: createMemoryHistory({ initialEntries: [path] }),
  });
  const view = render(<RouterProvider router={router} />);
  return { router, unmount: view.unmount };
}

function completarEspacioValido() {
  fireEvent.change(screen.getByLabelText("Campus"), { target: { value: "Campus Sur" } });
  fireEvent.change(screen.getByLabelText("Edificio"), { target: { value: "Edificio C" } });
  fireEvent.change(screen.getByLabelText("Piso"), { target: { value: "Piso 3" } });
  fireEvent.change(screen.getByLabelText("Sala"), { target: { value: "Sala 310" } });
  fireEvent.change(screen.getByLabelText("Condiciones de acceso"), {
    target: { value: "Rampa lateral y señalización contrastada." },
  });
  fireEvent.change(screen.getByLabelText("Instrucciones de llegada"), {
    target: { value: "Entrar por el acceso sur y seguir la línea guía hasta el ascensor." },
  });
}

/** Abre el menú de tres puntos de la fila y devuelve la opción pedida. */
async function openSpaceMenuItem(spaceLabel: string, itemName: string) {
  fireEvent.click(screen.getByRole("button", { name: `Acciones para ${spaceLabel}` }));
  return await screen.findByRole("menuitem", { name: itemName });
}

beforeEach(() => {
  vi.stubEnv("VITE_CONVEX_URL", "https://test.convex.cloud");
  vi.stubEnv("VITE_CONVEX_SITE_URL", "https://test.convex.site");
  sessionStorage.clear();
  mockedSession = undefined;
  mockedPair = undefined;
  mockedBackendConfigured = true;
  catalogThrows = null;
  setAgendaPortForTests(null);
});

afterEach(() => {
  cleanup();
  setAgendaPortForTests(null);
});

describe("editor de espacios (TI2-04)", () => {
  test("carga muestra estado y luego los espacios con sus campos", async () => {
    let resolveList!: (value: Awaited<ReturnType<AgendaPort["listSpaces"]>>) => void;
    const pendiente = new Promise<Awaited<ReturnType<AgendaPort["listSpaces"]>>>((resolve) => {
      resolveList = resolve;
    });
    const port = puertoOk();
    port.listSpaces = () => pendiente;
    comoAdministrador(port);
    renderAt("/administrador/espacios");

    expect(await screen.findByText("Cargando los espacios…")).toBeDefined();

    resolveList({ status: "ok", spaces: ESPACIOS_FICTICIOS });

    expect(await screen.findByText("Campus Norte · Edificio A · Piso 1 · Sala 101")).toBeDefined();
    expect(screen.getByText("Campus Norte · Edificio B · Piso 2 · Sala 205")).toBeDefined();
    expect(screen.getAllByText("Presencial").length).toBeGreaterThan(0);
    expect(screen.getByText(/Acceso sin escaleras por rampa lateral\./)).toBeDefined();
    expect(screen.getByText(/Subir al segundo piso/)).toBeDefined();
  });

  test("fallo de lectura muestra error y reintenta", async () => {
    const port = puertoOk();
    port.listSpaces = () =>
      Promise.resolve({
        status: "error",
        message: "No pudimos cargar los espacios. Inténtalo de nuevo.",
      });
    comoAdministrador(port);
    renderAt("/administrador/espacios");

    expect(
      await screen.findByText("No pudimos cargar los espacios. Inténtalo de nuevo."),
    ).toBeDefined();

    port.listSpaces = () => Promise.resolve({ status: "empty" });
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));

    expect(await screen.findByText("Sin espacios registrados.")).toBeDefined();
  });

  test("una caída inesperada muestra el aviso blanco con reintento", async () => {
    catalogThrows = new Error("caída ficticia");
    comoAdministrador();
    renderAt("/administrador/espacios");

    expect(
      await screen.findByText("No pudimos cargar el editor de espacios. Inténtalo de nuevo."),
    ).toBeDefined();

    catalogThrows = null;
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));

    expect(await screen.findByText("Campus Norte · Edificio A · Piso 1 · Sala 101")).toBeDefined();
  });

  test("denegación de lectura muestra aviso genérico sin datos", async () => {
    const port = puertoOk();
    port.listSpaces = () => Promise.resolve({ status: "denied" });
    comoAdministrador(port);
    renderAt("/administrador/espacios");

    expect(
      await screen.findByText("No autorizado. Pide acceso por el canal oficial si corresponde."),
    ).toBeDefined();
    expect(screen.queryByText("Sala 101")).toBeNull();
  });

  test("catálogo vacío muestra estado vacío", async () => {
    const port = puertoOk();
    port.listSpaces = () => Promise.resolve({ status: "empty" });
    comoAdministrador(port);
    renderAt("/administrador/espacios");

    expect(await screen.findByText("Sin espacios registrados.")).toBeDefined();
    expect(screen.queryByText("Sala 101")).toBeNull();
  });

  test("formulario vacío muestra errores visibles por campo y avisa con el flotante", async () => {
    comoAdministrador();
    renderAt("/administrador/espacios");

    expect(await screen.findByText("Campus Norte · Edificio A · Piso 1 · Sala 101")).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: "Guardar espacio" }));

    // El aviso flotante es un extra: cada error queda fijo y visible junto a su campo.
    expect(
      await screen.findByText("Revisa los campos marcados e inténtalo de nuevo."),
    ).toBeDefined();
    for (const mensaje of [
      "Indica el campus del espacio.",
      "Indica el edificio del espacio.",
      "Indica el piso del espacio.",
      "Indica la sala del espacio.",
      "Describe las condiciones de acceso del espacio.",
      "Describe las instrucciones de llegada al espacio.",
    ]) {
      const aviso = screen.getByText(mensaje);
      expect(aviso).toBeDefined();
      expect(aviso.className).not.toContain("sr-only");
    }
  });

  test("guardado válido de un espacio nuevo confirma persistencia y lo agrega", async () => {
    comoAdministrador();
    renderAt("/administrador/espacios");

    expect(await screen.findByText("Campus Norte · Edificio A · Piso 1 · Sala 101")).toBeDefined();

    completarEspacioValido();
    const guardar = screen.getByRole("button", { name: "Guardar espacio" });
    guardar.focus();
    expect(document.activeElement).toBe(guardar);
    fireEvent.click(guardar);

    expect(await screen.findByText("Espacio guardado")).toBeDefined();
    expect(
      await screen.findByText(/Código esp-ficticio-9\. Cambios guardados en el catálogo/, {
        exact: false,
      }),
    ).toBeDefined();
    expect(screen.queryByText(/Guardado simulado/)).toBeNull();
    const catalogo = screen
      .getByRole("heading", { name: "Espacios registrados" })
      .closest("section");
    if (catalogo === null) {
      throw new Error("Se esperaba la sección del catálogo");
    }
    expect(
      await within(catalogo).findByText("Campus Sur · Edificio C · Piso 3 · Sala 310"),
    ).toBeDefined();
  });

  test("reenviar tras crear no duplica el registro: el formulario parte vacío", async () => {
    const port = puertoOk();
    let guardados = 0;
    const guardadoBase = port.saveSpace;
    port.saveSpace = (input) => {
      guardados += 1;
      return guardadoBase(input);
    };
    comoAdministrador(port);
    renderAt("/administrador/espacios");

    expect(await screen.findByText("Campus Norte · Edificio A · Piso 1 · Sala 101")).toBeDefined();

    completarEspacioValido();
    fireEvent.click(screen.getByRole("button", { name: "Guardar espacio" }));

    expect(await screen.findByText("Espacio guardado")).toBeDefined();
    // Tras confirmar la creación el formulario remonta vacío en modo nuevo.
    expect(await screen.findByRole("heading", { name: "Nuevo espacio" })).toBeDefined();
    const campus = screen.getByLabelText("Campus") as HTMLInputElement;
    expect(campus.value).toBe("");

    fireEvent.click(screen.getByRole("button", { name: "Guardar espacio" }));

    // El reenvío parte de un formulario vacío: queda en validación y no
    // envía otra creación sin identidad al puerto.
    expect(await screen.findByText("Indica el campus del espacio.")).toBeDefined();
    expect(guardados).toBe(1);
    const catalogo = screen
      .getByRole("heading", { name: "Espacios registrados" })
      .closest("section");
    if (catalogo === null) {
      throw new Error("Se esperaba la sección del catálogo");
    }
    expect(
      within(catalogo).getAllByText("Campus Sur · Edificio C · Piso 3 · Sala 310").length,
    ).toBe(1);
  });

  test("editar un espacio completa el formulario, conserva identidad y actualiza la lista", async () => {
    comoAdministrador();
    renderAt("/administrador/espacios");

    expect(await screen.findByText("Campus Norte · Edificio A · Piso 1 · Sala 101")).toBeDefined();

    fireEvent.click(
      await openSpaceMenuItem("Campus Norte · Edificio A · Piso 1 · Sala 101", "Editar"),
    );

    expect(await screen.findByRole("heading", { name: "Editar espacio" })).toBeDefined();
    expect(
      screen.getByText(/Estás editando Campus Norte · Edificio A · Piso 1 · Sala 101/),
    ).toBeDefined();
    const campus = screen.getByLabelText("Campus") as HTMLInputElement;
    expect(campus.value).toBe("Campus Norte");

    fireEvent.change(screen.getByLabelText("Condiciones de acceso"), {
      target: { value: "Rampa lateral y ascensor amplio en el hall." },
    });
    fireEvent.click(screen.getByRole("button", { name: "Guardar espacio" }));

    expect(await screen.findByText("Espacio guardado")).toBeDefined();
    expect(
      screen.getAllByText(/Rampa lateral y ascensor amplio en el hall\./).length,
    ).toBeGreaterThan(0);
    expect(screen.queryByText(/Acceso sin escaleras por rampa lateral\./)).toBeNull();
    // La lista del catálogo refleja el espacio actualizado; el mismo texto
    // también aparece en la confirmación, así que se consulta por sección.
    const catalogo = screen
      .getByRole("heading", { name: "Espacios registrados" })
      .closest("section");
    if (catalogo === null) {
      throw new Error("Se esperaba la sección del catálogo");
    }
    expect(
      within(catalogo).getByText("Campus Norte · Edificio A · Piso 1 · Sala 101"),
    ).toBeDefined();
  });

  test("la respuesta de un guardado anterior no descarta el borrador de otra edición", async () => {
    let resolveSave!: (value: Awaited<ReturnType<AgendaPort["saveSpace"]>>) => void;
    const pendiente = new Promise<Awaited<ReturnType<AgendaPort["saveSpace"]>>>((resolve) => {
      resolveSave = resolve;
    });
    const port = puertoOk();
    port.saveSpace = () => pendiente;
    comoAdministrador(port);
    renderAt("/administrador/espacios");

    expect(await screen.findByText("Campus Norte · Edificio A · Piso 1 · Sala 101")).toBeDefined();

    completarEspacioValido();
    fireEvent.click(screen.getByRole("button", { name: "Guardar espacio" }));

    expect(await screen.findByText("Guardando…")).toBeDefined();

    // Con la creación aún pendiente se entra a editar otro espacio y se
    // escribe un borrador distinto.
    fireEvent.click(
      await openSpaceMenuItem("Campus Norte · Edificio B · Piso 2 · Sala 205", "Editar"),
    );
    expect(await screen.findByRole("heading", { name: "Editar espacio" })).toBeDefined();
    const borrador = "Ascensor amplio y pasillo despejado en el hall del piso 2.";
    fireEvent.change(screen.getByLabelText("Condiciones de acceso"), {
      target: { value: borrador },
    });

    resolveSave({
      status: "saved",
      space: {
        id: "esp-ficticio-9",
        campus: "Campus Sur",
        building: "Edificio C",
        floor: "Piso 3",
        room: "Sala 310",
        accessConditions: "Rampa lateral y señalización contrastada.",
        arrivalInstructions: "Entrar por el acceso sur y seguir la línea guía hasta el ascensor.",
        version: "v1",
      },
    });

    // La respuesta se aplica al catálogo, pero no toca la edición vigente:
    // el borrador de esp-2 sobrevive y no aparece la confirmación de la
    // creación anterior.
    expect(await screen.findByText("Campus Sur · Edificio C · Piso 3 · Sala 310")).toBeDefined();
    const acceso = screen.getByLabelText("Condiciones de acceso") as HTMLTextAreaElement;
    expect(acceso.value).toBe(borrador);
    expect(screen.getByRole("heading", { name: "Editar espacio" })).toBeDefined();
    expect(
      screen.getByText(/Estás editando Campus Norte · Edificio B · Piso 2 · Sala 205/),
    ).toBeDefined();
    expect(screen.queryByText("Espacio guardado")).toBeNull();
  });

  test("la respuesta de un guardado anterior no descarta el borrador al reeditar el mismo espacio", async () => {
    let resolveSave!: (value: Awaited<ReturnType<AgendaPort["saveSpace"]>>) => void;
    const pendiente = new Promise<Awaited<ReturnType<AgendaPort["saveSpace"]>>>((resolve) => {
      resolveSave = resolve;
    });
    const port = puertoOk();
    port.saveSpace = () => pendiente;
    comoAdministrador(port);
    renderAt("/administrador/espacios");

    expect(await screen.findByText("Campus Norte · Edificio A · Piso 1 · Sala 101")).toBeDefined();

    fireEvent.click(
      await openSpaceMenuItem("Campus Norte · Edificio A · Piso 1 · Sala 101", "Editar"),
    );
    expect(await screen.findByRole("heading", { name: "Editar espacio" })).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "Guardar espacio" }));

    expect(await screen.findByText("Guardando…")).toBeDefined();

    // Con el guardado pendiente, cancelar y volver a editar el mismo espacio
    // abre una sesión nueva con un borrador distinto.
    fireEvent.click(screen.getByRole("button", { name: "Cancelar edición" }));
    expect(await screen.findByRole("heading", { name: "Nuevo espacio" })).toBeDefined();
    fireEvent.click(
      await openSpaceMenuItem("Campus Norte · Edificio A · Piso 1 · Sala 101", "Editar"),
    );
    expect(await screen.findByRole("heading", { name: "Editar espacio" })).toBeDefined();
    const borrador = "Ventana amplia y hall reservado para sillas de ruedas.";
    fireEvent.change(screen.getByLabelText("Condiciones de acceso"), {
      target: { value: borrador },
    });

    resolveSave({
      status: "saved",
      space: {
        id: "esp-1",
        campus: "Campus Norte",
        building: "Edificio A",
        floor: "Piso 1",
        room: "Sala 101",
        accessConditions: "Rampa lateral con aviso sonoro en el acceso.",
        arrivalInstructions: "Entrar por el acceso norte y seguir la señalización táctil.",
        version: "v1",
      },
    });

    // La respuesta anterior se refleja en el catálogo, pero la sesión
    // vigente sigue en edición: el borrador sobrevive y no hay confirmación.
    expect(await screen.findByText(/Rampa lateral con aviso sonoro/)).toBeDefined();
    const acceso = screen.getByLabelText("Condiciones de acceso") as HTMLTextAreaElement;
    expect(acceso.value).toBe(borrador);
    expect(screen.getByRole("heading", { name: "Editar espacio" })).toBeDefined();
    expect(
      screen.getByText(/Estás editando Campus Norte · Edificio A · Piso 1 · Sala 101/),
    ).toBeDefined();
    expect(screen.queryByText("Espacio guardado")).toBeNull();
  });

  test("la respuesta de una creación anterior no descarta el borrador del modo nuevo", async () => {
    let resolveSave!: (value: Awaited<ReturnType<AgendaPort["saveSpace"]>>) => void;
    const pendiente = new Promise<Awaited<ReturnType<AgendaPort["saveSpace"]>>>((resolve) => {
      resolveSave = resolve;
    });
    const port = puertoOk();
    port.saveSpace = () => pendiente;
    comoAdministrador(port);
    renderAt("/administrador/espacios");

    expect(await screen.findByText("Campus Norte · Edificio A · Piso 1 · Sala 101")).toBeDefined();

    completarEspacioValido();
    fireEvent.click(screen.getByRole("button", { name: "Guardar espacio" }));

    expect(await screen.findByText("Guardando…")).toBeDefined();

    // Con la creación pendiente, entrar a editar y cancelar retoma el modo
    // nuevo, donde se escribe un borrador distinto.
    fireEvent.click(
      await openSpaceMenuItem("Campus Norte · Edificio B · Piso 2 · Sala 205", "Editar"),
    );
    expect(await screen.findByRole("heading", { name: "Editar espacio" })).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "Cancelar edición" }));
    expect(await screen.findByRole("heading", { name: "Nuevo espacio" })).toBeDefined();
    const borradorCampus = "Campus Centro";
    fireEvent.change(screen.getByLabelText("Campus"), {
      target: { value: borradorCampus },
    });
    fireEvent.change(screen.getByLabelText("Condiciones de acceso"), {
      target: { value: "Puerta ancha y apoyo del personal en el hall." },
    });

    resolveSave({
      status: "saved",
      space: {
        id: "esp-ficticio-9",
        campus: "Campus Sur",
        building: "Edificio C",
        floor: "Piso 3",
        room: "Sala 310",
        accessConditions: "Rampa lateral y señalización contrastada.",
        arrivalInstructions: "Entrar por el acceso sur y seguir la línea guía hasta el ascensor.",
        version: "v1",
      },
    });

    // La creación anterior se agrega al catálogo, pero la sesión vigente no
    // se confirma ni remonta: el borrador del modo nuevo sobrevive.
    expect(await screen.findByText("Campus Sur · Edificio C · Piso 3 · Sala 310")).toBeDefined();
    const campus = screen.getByLabelText("Campus") as HTMLInputElement;
    expect(campus.value).toBe(borradorCampus);
    expect(screen.getByRole("heading", { name: "Nuevo espacio" })).toBeDefined();
    expect(screen.queryByText("Espacio guardado")).toBeNull();
  });

  test("cancelar la edición vuelve al modo nuevo sin datos del espacio", async () => {
    comoAdministrador();
    renderAt("/administrador/espacios");

    expect(await screen.findByText("Campus Norte · Edificio A · Piso 1 · Sala 101")).toBeDefined();

    fireEvent.click(
      await openSpaceMenuItem("Campus Norte · Edificio A · Piso 1 · Sala 101", "Editar"),
    );
    expect(await screen.findByRole("heading", { name: "Editar espacio" })).toBeDefined();

    fireEvent.click(screen.getByRole("button", { name: "Cancelar edición" }));

    const heading = await screen.findByRole("heading", { name: "Nuevo espacio" });
    expect(heading).toBeDefined();
    const campus = screen.getByLabelText("Campus") as HTMLInputElement;
    expect(campus.value).toBe("");
  });

  test("fallo de guardado conserva el formulario y muestra el mensaje", async () => {
    const port = puertoOk();
    port.saveSpace = () =>
      Promise.resolve({
        status: "error",
        error: {
          code: "conflict",
          message: "El espacio entra en conflicto con el estado actual.",
        },
      });
    comoAdministrador(port);
    renderAt("/administrador/espacios");

    expect(await screen.findByText("Campus Norte · Edificio A · Piso 1 · Sala 101")).toBeDefined();

    completarEspacioValido();
    fireEvent.click(screen.getByRole("button", { name: "Guardar espacio" }));

    expect(
      await screen.findByText("El espacio entra en conflicto con el estado actual."),
    ).toBeDefined();
    expect(screen.queryByText("Espacio guardado")).toBeNull();
  });

  test("guardado denegado muestra aviso sin filtrar", async () => {
    const port = puertoOk();
    port.saveSpace = () => Promise.resolve({ status: "denied" });
    comoAdministrador(port);
    renderAt("/administrador/espacios");

    expect(await screen.findByText("Campus Norte · Edificio A · Piso 1 · Sala 101")).toBeDefined();

    completarEspacioValido();
    fireEvent.click(screen.getByRole("button", { name: "Guardar espacio" }));

    expect(
      await screen.findByText("No autorizado. Pide acceso por el canal oficial si corresponde."),
    ).toBeDefined();
    expect(screen.queryByText("Espacio guardado")).toBeNull();
  });

  test("la modalidad se anuncia como presencial y sin opción híbrida", async () => {
    comoAdministrador();
    renderAt("/administrador/espacios");

    expect(await screen.findByText("Campus Norte · Edificio A · Piso 1 · Sala 101")).toBeDefined();

    expect(screen.getByText(/Modalidad: Presencial\./)).toBeDefined();
    expect(screen.queryByText(/Híbrida/)).toBeNull();
    // El formulario de espacios no decide modalidades: no hay selector.
    const formHeading = screen.getByRole("heading", { name: "Nuevo espacio" });
    const formSection = formHeading.closest("section");
    if (formSection === null) {
      throw new Error("Se esperaba la sección del formulario");
    }
    expect(within(formSection).queryByRole("combobox")).toBeNull();
  });

  test("controles cumplen alto táctil, foco por teclado y ancho fluido", async () => {
    comoAdministrador();
    renderAt("/administrador/espacios");

    await screen.findByRole("heading", { name: "Nuevo espacio" });

    const fields = [...screen.getAllByRole("textbox")];
    // Cuatro campos de ubicación y dos cuadros de varias líneas de acceso.
    expect(fields.length).toBe(6);
    for (const field of fields) {
      // Ancho fluido y min-w-0 para refluir dentro de la cuadrícula estrecha.
      expect(field.className).toContain("w-full");
      expect(field.className).toContain("min-w-0");
      // Alto táctil mínimo de 44px según DESIGN.md mediante las clases compartidas.
      expect(field.className.includes("min-h-[44px]") || field.className.includes("min-h-32")).toBe(
        true,
      );
      expect(field.getAttribute("style") ?? "").not.toContain("width");
      // Operable por teclado.
      field.focus();
      expect(document.activeElement).toBe(field);
    }

    for (const label of [
      "Campus Norte · Edificio A · Piso 1 · Sala 101",
      "Campus Norte · Edificio B · Piso 2 · Sala 205",
    ]) {
      const button = screen.getByRole("button", { name: `Acciones para ${label}` });
      button.focus();
      expect(document.activeElement).toBe(button);
    }
  });

  test("navegación del administrador conserva enlaces visibles y operables por teclado", async () => {
    comoAdministrador();
    renderAt("/administrador/espacios");

    const nav = await screen.findByRole("navigation", { name: "Portal de Administración" });
    const links = within(nav).getAllByRole("link");
    expect(links.map((link) => link.textContent?.trim())).toEqual([
      "Inicio",
      "Cuentas",
      "Espacios",
      "Privacidad",
      "Conservación",
      "Reportes",
      "Auditoría",
    ]);
    for (const link of links) {
      link.focus();
      expect(document.activeElement).toBe(link);
    }
    expect(screen.getByRole("button", { name: "Cerrar sesión" })).toBeDefined();
  });

  test("la portada del Administrador enlaza cuentas y editor de espacios", async () => {
    comoAdministrador();
    renderAt("/administrador");

    const heading = await screen.findByRole("heading", { name: "Portal de Administración" });
    expect(heading).toBeDefined();
    const cuentas = screen.getAllByRole("link", { name: "Cuentas" });
    expect(cuentas.length).toBeGreaterThan(0);
    for (const enlace of cuentas) {
      expect(enlace.getAttribute("href")).toBe("/administrador/cuentas");
    }
    const espacios = screen.getAllByRole("link", { name: "Espacios" });
    expect(espacios.length).toBeGreaterThan(0);
    for (const enlace of espacios) {
      expect(enlace.getAttribute("href")).toBe("/administrador/espacios");
    }
  });

  test("deshabilitar un espacio lo retira del catálogo y avisa sin borrar historial", async () => {
    comoAdministrador();
    renderAt("/administrador/espacios");

    expect(await screen.findByText("Campus Norte · Edificio A · Piso 1 · Sala 101")).toBeDefined();

    fireEvent.click(
      await openSpaceMenuItem("Campus Norte · Edificio A · Piso 1 · Sala 101", "Deshabilitar"),
    );

    expect(
      await screen.findByText(
        "La sala dejará de ofrecerse en la disponibilidad y por ahora no se podrá volver a habilitar.",
      ),
    ).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "Deshabilitar espacio" }));

    expect(await screen.findByText("Espacio deshabilitado.")).toBeDefined();
    const catalogo = screen
      .getByRole("heading", { name: "Espacios registrados" })
      .closest("section");
    if (catalogo === null) {
      throw new Error("Se esperaba la sección del catálogo");
    }
    const { queryByText } = within(catalogo);
    expect(queryByText("Campus Norte · Edificio A · Piso 1 · Sala 101")).toBeNull();
    expect(screen.getByText("Campus Norte · Edificio B · Piso 2 · Sala 205")).toBeDefined();
  });

  test("deshabilitar denegado muestra acceso denegado junto a la sala", async () => {
    const port = puertoOk();
    port.setSpaceActive = () => Promise.resolve({ status: "denied" });
    comoAdministrador(port);
    renderAt("/administrador/espacios");

    expect(await screen.findByText("Campus Norte · Edificio A · Piso 1 · Sala 101")).toBeDefined();

    fireEvent.click(
      await openSpaceMenuItem("Campus Norte · Edificio A · Piso 1 · Sala 101", "Deshabilitar"),
    );

    fireEvent.click(screen.getByRole("button", { name: "Deshabilitar espacio" }));

    const alerta = await screen.findByRole("alert");
    expect(alerta.textContent).toContain("Campus Norte · Edificio A · Piso 1 · Sala 101");
    expect(alerta.textContent).toContain(
      "No autorizado. Pide acceso por el canal oficial si corresponde.",
    );
    expect(screen.queryByText("Espacio deshabilitado")).toBeNull();
  });

  test("el error de deshabilitar sigue visible tras el tiempo del aviso flotante", async () => {
    const port = puertoOk();
    port.setSpaceActive = () =>
      Promise.resolve({
        status: "error",
        error: { code: "conflict", message: "La sala está reservada." },
      });
    comoAdministrador(port);
    renderAt("/administrador/espacios");

    expect(await screen.findByText("Campus Norte · Edificio A · Piso 1 · Sala 101")).toBeDefined();

    fireEvent.click(
      await openSpaceMenuItem("Campus Norte · Edificio A · Piso 1 · Sala 101", "Deshabilitar"),
    );
    fireEvent.click(screen.getByRole("button", { name: "Deshabilitar espacio" }));

    const alerta = await screen.findByRole("alert");
    expect(alerta.textContent).toContain("Campus Norte · Edificio A · Piso 1 · Sala 101");

    vi.useFakeTimers();
    try {
      vi.advanceTimersByTime(5000);
    } finally {
      vi.useRealTimers();
    }

    const persistente = screen.getByRole("alert");
    expect(persistente.textContent).toContain("Campus Norte · Edificio A · Piso 1 · Sala 101");
    expect(persistente.textContent).toContain("La sala está reservada.");
  });

  test("cancelar la baja cierra el diálogo sin escribir", async () => {
    const port = puertoOk();
    const setActive = vi.fn(port.setSpaceActive);
    port.setSpaceActive = setActive;
    comoAdministrador(port);
    renderAt("/administrador/espacios");

    expect(await screen.findByText("Campus Norte · Edificio A · Piso 1 · Sala 101")).toBeDefined();

    fireEvent.click(
      await openSpaceMenuItem("Campus Norte · Edificio A · Piso 1 · Sala 101", "Deshabilitar"),
    );

    expect(
      await screen.findByText(
        "La sala dejará de ofrecerse en la disponibilidad y por ahora no se podrá volver a habilitar.",
      ),
    ).toBeDefined();
    fireEvent.click(screen.getByRole("button", { name: "Cancelar" }));

    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(setActive).not.toHaveBeenCalled();
    expect(screen.getByText("Campus Norte · Edificio A · Piso 1 · Sala 101")).toBeDefined();
  });
});

describe("guard de la ruta de espacios (TI2-04)", () => {
  test("sin sesión redirige al acceso conservando el retorno", async () => {
    mockedSession = SIN_SESION;
    mockedPair = PAR_SIN_SESION;
    const { router } = renderAt("/administrador/espacios");

    await waitFor(() => expect(router.state.location.pathname).toBe("/login"));
    expect(router.state.location.search).toMatchObject({
      redirect: "/administrador/espacios",
    });
    expect(screen.queryByRole("heading", { name: "Espacios de atención" })).toBeNull();
  });

  // TI2-126: una cuenta autenticada sin perfil institucional no es
  // Administrador. El guard la manda a denegado y el Backend vuelve a negar
  // la lectura del catálogo si se intentara por API.
  test("la sesión autenticada sin perfil ve denegado sin contenido del editor", async () => {
    mockedSession = {
      status: "authenticated",
      email: "sin-perfil@uct.cl",
      name: "Cuenta Sin Perfil",
      population: "personal",
    };
    mockedPair = { session: mockedSession, role: { status: "unauthenticated" } };
    const { router } = renderAt("/administrador/espacios");

    await waitFor(() => expect(router.state.location.pathname).toBe("/denegado"));
    expect(await screen.findByRole("heading", { name: "Acceso denegado" })).toBeDefined();
    expect(screen.queryByRole("heading", { name: "Espacios de atención" })).toBeNull();
  });

  test.each(["professional", "intern", "student"] as const)(
    "el rol %s ve denegado sin contenido del editor",
    async (rolAjeno) => {
      const emailAjeno = rolAjeno === "student" ? "estudiante@alu.uct.cl" : `${rolAjeno}@uct.cl`;
      mockedSession =
        rolAjeno === "student"
          ? {
              status: "authenticated",
              email: emailAjeno,
              name: "Estudiante Ficticio",
              population: "estudiante",
            }
          : {
              status: "authenticated",
              email: emailAjeno,
              name: "Personal Ficticio",
              population: "personal",
            };
      mockedPair = {
        session: mockedSession,
        role: { status: "authenticated", role: rolAjeno, email: emailAjeno },
      };
      const { router } = renderAt("/administrador/espacios");

      await waitFor(() => expect(router.state.location.pathname).toBe("/denegado"));
      expect(screen.queryByRole("heading", { name: "Espacios de atención" })).toBeNull();
    },
  );
});
