import { act, fireEvent, render, screen, waitFor } from "@testing-library/react-native";
import { renderRouter, screen as routerScreen } from "expo-router/testing-library";
import path from "node:path";

import type {
  AvailableSlot,
  SlotSearchResult,
  StudentAvailabilityPort,
} from "@/application/student-availability-port";
import { createDemoStudentAreaReader } from "@/infrastructure/demo-student-area-reader";
import { StudentAreaProvider } from "@/presentation/estudiante/student-area-provider";
import StudentAvailabilityScreen from "@/presentation/estudiante/student-availability-screen";

const appDirectory = path.resolve(__dirname, "../app");

// 13:00 UTC es 10:00 en Santiago en noviembre (UTC-3).
const at = (day: number, hour: number) => Date.UTC(2026, 10, day, 13 + hour);
const space = {
  campus: "Campus Ficticio",
  building: "Edificio A",
  floor: "2",
  room: "204",
  accessConditions: "Ascensor",
  arrivalInstructions: "Pregunta en recepción",
};
const inPerson = (id: string, day: number, hour: number): AvailableSlot => ({
  id,
  startAt: at(day, hour),
  endAt: at(day, hour + 1),
  modality: "inPerson",
  space,
});
const online = (id: string, day: number, hour: number): AvailableSlot => ({
  id,
  startAt: at(day, hour),
  endAt: at(day, hour + 1),
  modality: "online",
});
const available = (items: AvailableSlot[], nextCursor: string | null = null): SlotSearchResult => ({
  status: "available",
  items,
  hasMore: nextCursor !== null,
  nextCursor,
});

function renderScreen(port: StudentAvailabilityPort) {
  return render(
    <StudentAreaProvider reader={createDemoStudentAreaReader()}>
      <StudentAvailabilityScreen port={port} />
    </StudentAreaProvider>,
  );
}

describe("vista de horarios del Estudiante", () => {
  test("muestra horario, modalidad y lugar, y la elección sobrevive a pedir más y a actualizar", async () => {
    const searchSlots = jest
      .fn<Promise<SlotSearchResult>, [Parameters<StudentAvailabilityPort["searchSlots"]>[0]]>()
      .mockResolvedValueOnce(available([inPerson("a", 12, 0), online("b", 12, 4)], "c1"))
      .mockResolvedValueOnce(available([inPerson("c", 13, 0)]))
      .mockResolvedValueOnce(
        available([inPerson("a", 12, 0), online("b", 12, 4), inPerson("c", 13, 0)]),
      );
    renderScreen({ searchSlots });

    const first = await screen.findByRole("radio", {
      name: /10:00 a 11:00.*Presencial.*Campus Ficticio.*sala 204/,
    });
    expect(screen.getByRole("radio", { name: /14:00 a 15:00.*En línea/ })).toBeOnTheScreen();
    expect(searchSlots.mock.calls[0]?.[0]).toMatchObject({
      accompanimentId: expect.any(String),
      limit: 20,
    });

    fireEvent.press(first);
    expect(first).toBeChecked();
    expect(screen.getByText("Horario elegido")).toBeOnTheScreen();

    fireEvent.press(screen.getByRole("button", { name: "Ver más horarios" }));
    await screen
      .findByRole("radio", { name: /13 de noviembre|13 de noviembre/ })
      .catch(() => undefined);
    await waitFor(() => expect(searchSlots).toHaveBeenCalledTimes(2));
    expect(searchSlots.mock.calls[1]?.[0]).toMatchObject({ cursor: "c1" });
    expect(await screen.findAllByRole("radio")).toHaveLength(3);
    expect(screen.getAllByRole("radio")[0]).toBeChecked();

    fireEvent.press(screen.getByRole("button", { name: "Actualizar horarios" }));
    await waitFor(() => expect(screen.getAllByRole("radio")).toHaveLength(3));
    expect(screen.getAllByRole("radio")[0]).toBeChecked();
  });

  test.each([
    [{ data: { code: "unauthorized" } }, "No tienes permiso para realizar esta acción."],
    [{ data: { code: "conflict" } }, "El horario ya no está disponible. Elige otro de la lista."],
    [
      { data: { code: "no_availability" } },
      "El horario ya no está disponible. Elige otro de la lista.",
    ],
    [{ code: "network_error" }, "No se pudo conectar. Revisa tu conexión e intenta nuevamente."],
    [new Error("private"), "No pudimos actualizar la atención. Intenta nuevamente."],
  ])("muestra el mensaje de reserva correspondiente a %j", async (error, message) => {
    renderScreen({
      searchSlots: async () => available([inPerson("a", 12, 0)]),
      bookSlot: jest.fn().mockRejectedValue(error),
    });
    fireEvent.press(await screen.findByRole("radio", { name: /10:00 a 11:00/ }));
    fireEvent.press(screen.getByRole("button", { name: "Confirmar reserva" }));
    expect(await screen.findByText(message)).toBeOnTheScreen();
  });

  test("confirma la reserva del horario seleccionado", async () => {
    const slot = inPerson("a", 12, 0);
    const bookSlot = jest.fn().mockResolvedValue(undefined);
    renderScreen({ searchSlots: async () => available([slot]), bookSlot });

    fireEvent.press(await screen.findByRole("radio", { name: /10:00 a 11:00/ }));
    expect(bookSlot).not.toHaveBeenCalled();
    fireEvent.press(screen.getByRole("button", { name: "Confirmar reserva" }));

    expect(await screen.findByText("Atención reservada.")).toBeOnTheScreen();
    expect(bookSlot).toHaveBeenCalledWith(expect.any(String), slot, []);
  });

  test("cambia el horario y cancela una atención propia tras confirmar cada cambio", async () => {
    const slot = inPerson("a", 12, 0);
    const rescheduleAppointment = jest.fn().mockResolvedValue(undefined);
    const cancelAppointment = jest.fn().mockResolvedValue(undefined);
    renderScreen({
      searchSlots: async () => available([slot]),
      readAppointments: async () => [{ ...online("appointment-1", 12, 4), status: "scheduled" }],
      bookSlot: jest.fn(),
      rescheduleAppointment,
      cancelAppointment,
    });

    fireEvent.press(await screen.findByRole("button", { name: "Reagendar" }));
    fireEvent.press(await screen.findByRole("radio", { name: /10:00 a 11:00/ }));
    fireEvent.press(screen.getByRole("button", { name: "Confirmar cambio de horario" }));
    expect(await screen.findByText("Atención reagendada.")).toBeOnTheScreen();
    expect(rescheduleAppointment).toHaveBeenCalledWith("appointment-1", slot);

    fireEvent.press(await screen.findByRole("button", { name: "Cancelar atención" }));
    expect(cancelAppointment).not.toHaveBeenCalled();
    fireEvent.press(screen.getByRole("button", { name: "Confirmar cancelación" }));
    expect(await screen.findByText("Atención cancelada.")).toBeOnTheScreen();
    expect(cancelAppointment).toHaveBeenCalledWith("appointment-1");
  });

  test("avisa cuando el horario elegido ya no aparece al actualizar", async () => {
    const searchSlots = jest
      .fn<Promise<SlotSearchResult>, [Parameters<StudentAvailabilityPort["searchSlots"]>[0]]>()
      .mockResolvedValueOnce(available([inPerson("a", 12, 0), inPerson("b", 12, 1)]))
      .mockResolvedValueOnce(available([inPerson("b", 12, 1)]));
    renderScreen({ searchSlots });

    fireEvent.press(await screen.findByRole("radio", { name: /10:00 a 11:00/ }));
    fireEvent.press(screen.getByRole("button", { name: "Actualizar horarios" }));

    expect(await screen.findByText(/ya no está disponible/)).toBeOnTheScreen();
    expect(screen.queryByText("Horario elegido")).not.toBeOnTheScreen();
    expect(screen.getByRole("radio", { name: /11:00 a 12:00/ })).not.toBeChecked();
  });

  test("sin cupos compatibles explica el motivo y ofrece los canales oficiales, sin horarios que elegir", async () => {
    renderScreen({
      searchSlots: async () => ({
        status: "no_compatible_slot",
        reason: "slots_occupied",
        explanation: "Todos los horarios están ocupados.",
        referenceCode: "CER-7KQ2-M9XD",
        channels: [
          {
            id: "ch1",
            kind: "email",
            name: "Correo CERETI",
            hours: "Lunes a viernes",
            address: "ceretime@example.cl",
          },
        ],
      }),
    });

    expect(
      await screen.findByText(
        /Todos los horarios están ocupados\. Código de referencia: CER-7KQ2-M9XD\./,
      ),
    ).toBeOnTheScreen();
    expect(screen.getByText(/Correo CERETI/)).toBeOnTheScreen();
    expect(screen.queryAllByRole("radio")).toHaveLength(0);
  });

  test("distingue carga, error con reintento y acceso denegado", async () => {
    let finish!: (result: SlotSearchResult) => void;
    const searchSlots = jest
      .fn<Promise<SlotSearchResult>, [Parameters<StudentAvailabilityPort["searchSlots"]>[0]]>()
      .mockRejectedValueOnce(new Error("sin red"))
      .mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)));
    const view = renderScreen({ searchSlots });

    expect(await screen.findByText("No pudimos cargar los horarios")).toBeOnTheScreen();
    fireEvent.press(screen.getByRole("button", { name: "Reintentar" }));
    expect(await screen.findByText("Cargando horarios…")).toBeOnTheScreen();
    await act(async () => finish(available([online("a", 12, 0)])));
    expect(await screen.findByRole("radio", { name: /En línea/ })).toBeOnTheScreen();
    view.unmount();

    renderScreen({ searchSlots: jest.fn().mockRejectedValue({ data: { code: "unauthorized" } }) });
    expect(await screen.findByText("No tienes acceso a estos horarios")).toBeOnTheScreen();
    expect(screen.queryByRole("button", { name: "Reintentar" })).not.toBeOnTheScreen();
  });

  test("sin acompañamiento activo no consulta horarios", async () => {
    const searchSlots = jest.fn();
    const reader = {
      readStudentArea: async () => ({
        ...(await createDemoStudentAreaReader().readStudentArea()),
        accompaniments: [],
      }),
    };
    render(
      <StudentAreaProvider reader={reader}>
        <StudentAvailabilityScreen port={{ searchSlots }} />
      </StudentAreaProvider>,
    );

    expect(await screen.findByText("Aún no tienes un acompañamiento activo")).toBeOnTheScreen();
    expect(searchSlots).not.toHaveBeenCalled();
  });
});

describe("pestaña Horarios", () => {
  test("el Estudiante llega a los horarios desde la barra de pestañas", async () => {
    renderRouter(appDirectory);

    fireEvent.press(await routerScreen.findByRole("button", { name: "Entrar como Estudiante" }));
    fireEvent.press(await routerScreen.findByLabelText("Horarios, pestaña, 3 de 4"));

    expect((await routerScreen.findAllByRole("radio")).length).toBeGreaterThan(0);
    expect(routerScreen.getByText(/Elige el horario de tu atención/)).toBeOnTheScreen();
  });
});
