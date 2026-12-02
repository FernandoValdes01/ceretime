import { api } from "../../../convex/_generated/api";
import { createConvexStudentAvailabilityAdapter } from "../src/infrastructure/convex-student-availability-adapter";

const futureSlot = {
  id: "slot-1",
  professionalId: "professional-1",
  spaceId: "room-1",
  modality: "inPerson" as const,
  startAt: 2000,
  endAt: 3000,
};

afterEach(() => jest.restoreAllMocks());

test("omite los cupos vencidos y no envía una reserva que vence después de la consulta", async () => {
  const now = jest.spyOn(Date, "now").mockReturnValue(1000);
  const query = jest.fn().mockResolvedValue({
    status: "available",
    items: [{ ...futureSlot, id: "started", startAt: 500, endAt: 1500 }, futureSlot],
    hasMore: false,
    nextCursor: null,
    version: "v1",
  });
  const mutation = jest.fn();
  const port = createConvexStudentAvailabilityAdapter({ query, mutation, action: jest.fn() });

  const result = await port.searchSlots({
    accompanimentId: "accompaniment-1",
    from: "2026-12-01",
    to: "2026-12-14",
    limit: 20,
  });
  expect(result).toMatchObject({ status: "available", items: [futureSlot] });
  now.mockReturnValue(2000);
  await expect(port.bookSlot?.("accompaniment-1", futureSlot)).rejects.toMatchObject({
    code: "conflict",
  });
  expect(mutation).not.toHaveBeenCalled();
});

test("envía la sala, el profesional y los instantes autorizados en cada cambio", async () => {
  jest.spyOn(Date, "now").mockReturnValue(1000);
  const mutation = jest.fn();
  const port = createConvexStudentAvailabilityAdapter({
    query: jest.fn(),
    mutation,
    action: jest.fn(),
  });

  await port.bookSlot?.("accompaniment-1", futureSlot);
  await port.rescheduleAppointment?.("appointment-1", futureSlot);
  await port.cancelAppointment?.("appointment-1");

  const slot = {
    professionalId: "professional-1",
    spaceId: "room-1",
    modality: "inPerson",
    startAt: 2000,
    endAt: 3000,
    version: "v1",
  };
  expect(mutation.mock.calls).toEqual([
    [
      api.presentation.appointments.bookAppointment,
      { ...slot, accompanimentId: "accompaniment-1" },
    ],
    [
      api.presentation.appointments.rescheduleAppointment,
      { ...slot, appointmentId: "appointment-1" },
    ],
    [
      api.presentation.appointments.cancelAppointment,
      { appointmentId: "appointment-1", version: "v1" },
    ],
  ]);
});

test("conserva las atenciones en curso y excluye las que ya terminaron o fueron canceladas", async () => {
  jest.spyOn(Date, "now").mockReturnValue(1000);
  const ongoing = {
    id: "ongoing",
    startAt: 500,
    endAt: 1500,
    modality: "online",
    status: "scheduled",
  };
  const upcoming = {
    ...ongoing,
    id: "upcoming",
    startAt: 2000,
    endAt: 3000,
    status: "rescheduled",
  };
  const query = jest.fn().mockResolvedValue({
    items: [
      { ...ongoing, id: "ended", endAt: 1000 },
      ongoing,
      upcoming,
      { ...ongoing, id: "cancelled", status: "cancelled_by_student" },
    ],
    hasMore: false,
    nextCursor: null,
  });
  const port = createConvexStudentAvailabilityAdapter({
    query,
    mutation: jest.fn(),
    action: jest.fn(),
  });

  await expect(
    port.readAppointments?.("accompaniment-1", "2026-12-01", "2026-12-14"),
  ).resolves.toEqual([ongoing, upcoming]);
});
