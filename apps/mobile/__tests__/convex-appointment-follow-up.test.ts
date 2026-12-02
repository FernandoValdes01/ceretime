import { api } from "../../../convex/_generated/api";
import { createConvexProfessionalAgendaReader } from "@/infrastructure/convex-professional-agenda-reader";
import { readSharedFollowUp } from "@/infrastructure/convex-shared-follow-up-reader";

test("la agenda usa el día civil, omite cancelaciones y conserva la vista minimizada", async () => {
  const now = Date.UTC(2026, 11, 2, 1);
  const clock = jest.spyOn(Date, "now").mockReturnValue(now);
  const appointment = {
    id: "appointment-1",
    startAt: now,
    endAt: now + 3600000,
    status: "scheduled",
    modality: "online",
    view: "minimized",
    accompanimentId: "accompaniment-1",
  };
  const query = jest.fn().mockResolvedValue({
    items: [appointment, { ...appointment, id: "cancelled", status: "cancelled_by_student" }],
    hasMore: false,
    nextCursor: null,
  });
  const readAccompaniments = jest
    .fn()
    .mockResolvedValue([
      { id: "accompaniment-1", studentName: "Ana", objective: "Objetivo reservado" },
    ]);
  const reader = createConvexProfessionalAgendaReader(
    { query, mutation: jest.fn(), action: jest.fn() },
    { readAccompaniments, readAccompaniment: jest.fn() },
  );

  try {
    const agenda = await reader.readProfessionalAgenda();
    expect(query).toHaveBeenCalledWith(api.presentation.appointments.listAppointments, {
      from: "2026-12-01",
      to: "2026-12-01",
      limit: 50,
      version: "v1",
    });
    expect(agenda.appointments).toMatchObject([
      {
        id: appointment.id,
        studentName: "Atención",
        title: "Atención programada",
        location: "En línea",
      },
    ]);
  } finally {
    clock.mockRestore();
  }
});

test("la agenda registra asistencia y guarda el seguimiento con el contrato de Convex", async () => {
  const query = jest.fn().mockResolvedValueOnce(null).mockResolvedValueOnce({ id: "record-1" });
  const mutation = jest.fn();
  const action = jest.fn();
  const reader = createConvexProfessionalAgendaReader(
    { query, mutation, action },
    { readAccompaniments: jest.fn(), readAccompaniment: jest.fn() },
  );

  await reader.recordAttendance?.("appointment-1", "no_show");
  expect(mutation).toHaveBeenCalledWith(api.presentation.appointments.recordAppointmentAttendance, {
    appointmentId: "appointment-1",
    outcome: "no_show",
    version: "v1",
  });
  await expect(reader.hasFollowUp?.("appointment-1")).resolves.toBe(false);
  await reader.saveFollowUp?.("appointment-1", {
    agreements: ["Acordar apoyo"],
    tasks: ["Revisar horario"],
    nextSteps: "Volver a coordinar",
    internalNote: "",
  });
  expect(action).toHaveBeenCalledWith(api.presentation.follow_up.saveFollowUpRecord, {
    appointmentId: "appointment-1",
    agreements: [{ description: "Acordar apoyo" }],
    tasks: [{ description: "Revisar horario", responsible: "student", status: "pending" }],
    nextSteps: "Volver a coordinar",
    version: "v1",
  });
  await expect(reader.hasFollowUp?.("appointment-1")).resolves.toBe(true);
});

test.each(["shared", "minimized"] as const)(
  "lee el seguimiento paginado y conserva la vista %s",
  async (view) => {
    const record = {
      appointmentId: "appointment-1",
      appointmentStartsAt: 1000,
      agreements: [{ description: "Acordar apoyo" }],
      tasks: [{ description: "Revisar horario", status: "pending" }],
      nextSteps: "Volver a coordinar",
      internalNote: "Nota privada",
    };
    const query = jest
      .fn()
      .mockResolvedValueOnce({
        items: [{ ...record, view: "full" }],
        hasMore: true,
        nextCursor: "next",
      })
      .mockResolvedValueOnce({ items: [{ ...record, view }], hasMore: false, nextCursor: null });

    await expect(readSharedFollowUp({ query }, "accompaniment-1", view)).resolves.toEqual([
      {
        appointmentId: "appointment-1",
        appointmentStartsAt: 1000,
        agreements: [{ description: "Acordar apoyo" }],
        tasks: [{ description: "Revisar horario" }],
        nextSteps: "Volver a coordinar",
      },
    ]);
    expect(query).toHaveBeenNthCalledWith(
      2,
      api.presentation.follow_up.listAccompanimentFollowUpRecords,
      {
        accompanimentId: "accompaniment-1",
        cursor: "next",
        limit: 20,
        version: "v1",
      },
    );
  },
);
