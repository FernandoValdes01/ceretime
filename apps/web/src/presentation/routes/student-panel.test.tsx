// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";
import { AccessibilityProvider } from "../accessibility/AccessibilityProvider";
import { StudentHome } from "./student-portal";
import {
  accompanimentStatusLabel,
  formatPanelDate,
  requestStatusLabel,
} from "./student-panel-labels";

// El portal enlaza cada acompañamiento con su detalle (TI2-90) mediante el
// `Link` de TanStack, que exige contexto de router. Este harness monta
// `StudentHome` sin proveedor, así que el enlace se degrada a ancla simple
// solo aquí; la navegación real la cubren las pruebas con router de TI2-90.
vi.mock("@tanstack/react-router", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@tanstack/react-router")>();
  const TestLink = ({
    to,
    params,
    children,
    ...rest
  }: {
    to: string;
    params?: Record<string, string>;
    children: ReactNode;
    [key: string]: unknown;
  }) => {
    const href = to.replace(
      /\$([A-Za-z0-9_]+)/g,
      (_match: string, key: string) => params?.[key] ?? "",
    );
    return (
      <a href={href} {...rest}>
        {children}
      </a>
    );
  };
  return { ...actual, Link: TestLink };
});

// El mock responde por hook: es puro entre renders (React puede reintentar
// un render tras un error y un mock con consumo rompería ese flujo).
let mockSession: unknown;
let mockRequests: unknown;
let mockAccompaniments: unknown;
let mockUpcoming: unknown;
let shouldThrowRequests = false;
let shouldThrowAccompaniments = false;

vi.mock("./student-panel-data", () => ({
  useStudentSession: () => mockSession,
  useStudentRequests: () => {
    if (shouldThrowRequests) {
      throw new Error("backend caído");
    }
    return mockRequests;
  },
  useStudentAccompaniments: () => {
    if (shouldThrowAccompaniments) {
      throw new Error("backend caído");
    }
    return mockAccompaniments;
  },
  useStudentUpcomingAppointments: () => mockUpcoming,
}));

function renderPanel() {
  return render(
    <AccessibilityProvider>
      <StudentHome />
    </AccessibilityProvider>,
  );
}

const SESSION = {
  status: "authenticated",
  email: "estudiante@alu.uct.cl",
  name: "Estudiante Ficticio",
  population: "estudiante",
} as const;

const EMPTY_PAGE = { page: [], isDone: true, continueCursor: null };

/** El saludo es el título de la página una vez que la sesión resuelve. */
function greetingText() {
  return (_content: string, element: Element | null) =>
    element?.tagName === "H1" && /hola, estudiante ficticio/i.test(element.textContent ?? "");
}

beforeEach(() => {
  mockSession = undefined;
  mockRequests = undefined;
  mockAccompaniments = undefined;
  mockUpcoming = { status: "ok", appointments: [] };
  shouldThrowRequests = false;
  shouldThrowAccompaniments = false;
  localStorage.clear();
});

afterEach(() => {
  cleanup();
});

describe("panel inicial del Estudiante", () => {
  test("muestra carga mientras las queries no resuelven", async () => {
    renderPanel();

    await screen.findByRole("heading", { name: "Portal del Estudiante" });
    expect(screen.getAllByRole("status")[0].textContent).toMatch(/cargando/i);
    expect(screen.queryByText(greetingText())).toBeNull();
  });

  test("sin datos muestra vacíos explícitos y saludo", async () => {
    mockSession = SESSION;
    mockRequests = EMPTY_PAGE;
    mockAccompaniments = EMPTY_PAGE;
    renderPanel();

    expect(await screen.findByText(greetingText())).toBeDefined();
    expect(screen.getByText("Aún no tienes solicitudes registradas.")).toBeDefined();
    expect(screen.getByText("Aún no tienes acompañamientos asignados.")).toBeDefined();
    expect(screen.getByText("No tienes atenciones próximas.")).toBeDefined();
    expect(screen.queryByText(/cargando/i)).toBeNull();
    // TI2-149: la acción principal lleva al formulario de solicitud.
    expect(
      screen.getByRole("link", { name: "Solicitar acompañamiento" }).getAttribute("href"),
    ).toBe("/estudiante/solicitudes/nueva");
  });

  test("la sección de atenciones enlaza la lista sin afirmar que no hay atenciones", async () => {
    mockSession = SESSION;
    mockRequests = EMPTY_PAGE;
    mockAccompaniments = EMPTY_PAGE;
    renderPanel();

    expect(await screen.findByText(greetingText())).toBeDefined();
    expect(screen.getByRole("link", { name: "Ver mis atenciones" }).getAttribute("href")).toBe(
      "/estudiante/atenciones",
    );
    expect(screen.queryByText("Aún no tienes atenciones agendadas.")).toBeNull();
  });

  test("acuerdos, tareas y necesidades llevan a los acompañamientos, sin «Próximamente» (TI2-166)", async () => {
    mockSession = SESSION;
    mockRequests = EMPTY_PAGE;
    mockAccompaniments = EMPTY_PAGE;
    renderPanel();

    expect(await screen.findByText(greetingText())).toBeDefined();
    const section = screen.getByRole("region", {
      name: "Acuerdos, tareas y necesidades de acceso",
    });
    expect(section.textContent).not.toMatch(/Próximamente/);
    expect(screen.queryByText("Aún no tienes acuerdos ni tareas.")).toBeNull();
    expect(screen.queryByText("Aún no registras necesidades de acceso.")).toBeNull();
    expect(screen.getByRole("link", { name: "Ver mis acompañamientos" }).getAttribute("href")).toBe(
      "#acompanamientos",
    );
    expect(screen.getByRole("region", { name: "Acompañamientos" }).id).toBe("acompanamientos");
  });

  test("privacidad lleva a las solicitudes de derechos, sin «Próximamente» (TI2-171)", async () => {
    mockSession = SESSION;
    mockRequests = EMPTY_PAGE;
    mockAccompaniments = EMPTY_PAGE;
    renderPanel();

    expect(await screen.findByText(greetingText())).toBeDefined();
    const section = screen.getByRole("region", { name: "Solicitudes de privacidad" });
    expect(section.textContent).not.toMatch(/Próximamente/);
    expect(screen.queryByText("Sin solicitudes de privacidad.")).toBeNull();
    expect(screen.getByRole("link", { name: "Ir a privacidad" }).getAttribute("href")).toBe(
      "/estudiante/privacidad",
    );
  });

  test("con datos muestra estados con etiquetas en español", async () => {
    mockSession = SESSION;
    mockRequests = {
      page: [
        {
          _id: "request1",
          studentId: "student1",
          status: "under_review",
          accessNeeds: "Intérprete de lengua de señas",
          createdAt: new Date(2026, 8, 12).getTime(),
        },
      ],
      isDone: true,
      continueCursor: null,
    };
    mockAccompaniments = {
      page: [
        {
          _id: "acc1",
          status: "active",
          objective: "Organizar el estudio semanal",
          view: "minimized",
        },
      ],
      isDone: false,
      continueCursor: "acc1",
    };
    renderPanel();

    expect(await screen.findByText("En revisión")).toBeDefined();
    expect(screen.getByText("Activo")).toBeDefined();
    expect(screen.getByText("Organizar el estudio semanal")).toBeDefined();
    expect(screen.getByText("Mostrando los más recientes.")).toBeDefined();
    // Las necesidades de acceso no se vuelcan en el resumen.
    expect(screen.queryByText(/intérprete/i)).toBeNull();
  });

  test("una sección caída no tumba el resto y su reintento recupera", async () => {
    mockSession = SESSION;
    mockRequests = EMPTY_PAGE;
    mockAccompaniments = {
      page: [
        {
          _id: "acc1",
          status: "active",
          objective: "Organizar el estudio semanal",
          view: "minimized",
        },
      ],
      isDone: true,
      continueCursor: null,
    };
    shouldThrowRequests = true;
    renderPanel();

    expect(await screen.findByText(greetingText())).toBeDefined();
    expect(screen.getByText(/no pudimos cargar tus solicitudes/i)).toBeDefined();
    expect(screen.getByText("Organizar el estudio semanal")).toBeDefined();

    shouldThrowRequests = false;
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByText("Aún no tienes solicitudes registradas.")).toBeDefined();
  });

  test("sin sesión no expone contenido protegido", async () => {
    mockSession = { status: "unauthenticated" };
    mockRequests = EMPTY_PAGE;
    mockAccompaniments = EMPTY_PAGE;
    renderPanel();

    await screen.findByRole("heading", { name: "Portal del Estudiante" });
    expect(screen.getByText(/vuelve al acceso/i)).toBeDefined();
    expect(screen.getByText("Estudiante")).toBeDefined();
    expect(screen.queryByText("Estudiante acompañado")).toBeNull();
    expect(screen.queryByText(greetingText())).toBeNull();
    expect(screen.queryByText("Solicitar acompañamiento")).toBeNull();
  });

  test("ante una query caída muestra error con reintento", async () => {
    shouldThrowRequests = true;
    mockSession = SESSION;
    mockAccompaniments = EMPTY_PAGE;
    renderPanel();

    expect(await screen.findByRole("alert")).toBeDefined();
    expect(screen.getByText(/no pudimos cargar tus solicitudes/i)).toBeDefined();

    shouldThrowRequests = false;
    mockRequests = EMPTY_PAGE;
    fireEvent.click(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByText("Aún no tienes solicitudes registradas.")).toBeDefined();
  });

  test("la insignia dice solo el rol y no afirma un acompañamiento (TI2-185)", async () => {
    mockSession = SESSION;
    mockRequests = EMPTY_PAGE;
    mockAccompaniments = EMPTY_PAGE;
    renderPanel();

    expect(await screen.findByText(greetingText())).toBeDefined();
    expect(screen.getByText("Estudiante")).toBeDefined();
    expect(screen.queryByText("Estudiante acompañado")).toBeNull();
  });
});

describe("próximas atenciones del inicio (TI2-177)", () => {
  test("muestra cada atención con fecha completa, estado y lugar, y enlaza su detalle", async () => {
    mockSession = SESSION;
    mockRequests = EMPTY_PAGE;
    mockAccompaniments = EMPTY_PAGE;
    const startAt = Date.UTC(2026, 11, 8, 13, 30);
    mockUpcoming = {
      status: "ok",
      appointments: [
        {
          appointment: {
            id: "appointment-1",
            status: "scheduled",
            modality: "inPerson",
            startAt,
            endAt: startAt + 45 * 60_000,
          },
          spaceLabel: "Edificio Central, oficina 105",
        },
      ],
    };
    renderPanel();

    const link = await screen.findByRole("link", { name: /Presencial · Edificio Central/ });
    expect(link.getAttribute("href")).toBe("/estudiante/atenciones/appointment-1");
    expect(link.textContent).toMatch(/America\/Santiago/);
    expect(screen.getByRole("link", { name: "Ver mis atenciones" }).getAttribute("href")).toBe(
      "/estudiante/atenciones",
    );
  });

  test("anuncia la carga y permite reintentar un error", async () => {
    mockSession = SESSION;
    mockRequests = EMPTY_PAGE;
    mockAccompaniments = EMPTY_PAGE;
    mockUpcoming = undefined;
    const { rerender } = renderPanel();
    expect(await screen.findByText("Cargando tus próximas atenciones…")).toBeDefined();

    mockUpcoming = { status: "error", message: "No pudimos cargar tus atenciones." };
    rerender(
      <AccessibilityProvider>
        <StudentHome />
      </AccessibilityProvider>,
    );
    expect(await screen.findByText("No pudimos cargar tus atenciones.")).toBeDefined();
    expect(screen.getByRole("button", { name: "Reintentar" })).toBeDefined();
  });
});

test("la insignia dice solo el rol en cuenta no habilitada (TI2-185)", async () => {
  mockSession = { status: "unauthenticated" };
  mockRequests = EMPTY_PAGE;
  mockAccompaniments = EMPTY_PAGE;
  renderPanel();

  expect(await screen.findByRole("heading", { name: "Portal del Estudiante" })).toBeDefined();
  expect(screen.getByText("Estudiante")).toBeDefined();
  expect(screen.queryByText("Estudiante acompañado")).toBeNull();
});

describe("etiquetas del panel", () => {
  test("traducen estados conocidos y conservan desconocidos", () => {
    expect(requestStatusLabel("received")).toBe("Recibida");
    expect(requestStatusLabel("awaiting_information_or_acceptance")).toBe(
      "Esperando información o aceptación",
    );
    expect(requestStatusLabel("futuro")).toBe("futuro");
    expect(accompanimentStatusLabel("paused")).toBe("Pausado");
    expect(accompanimentStatusLabel("closed")).toBe("Cerrado");
  });

  test("la fecha incluye día, mes y año", () => {
    const text = formatPanelDate(Date.UTC(2026, 8, 12, 12, 0));
    expect(text).toMatch(/12/);
    expect(text).toMatch(/2026/);
  });

  test("la fecha no cambia de día con el navegador en otra zona", () => {
    // 02:30 UTC del 13 todavía es la noche del 12 en Santiago.
    expect(formatPanelDate(Date.UTC(2026, 8, 13, 2, 30))).toBe("12 sept 2026");
  });
});
