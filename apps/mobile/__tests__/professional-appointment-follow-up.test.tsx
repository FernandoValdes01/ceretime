import { fireEvent, render, screen } from "@testing-library/react-native";
import type { ProfessionalAgendaAppointmentViewModel } from "@/application/professional-agenda-view-models";
import { ProfessionalAppointmentFollowUp } from "@/presentation/profesional/professional-appointment-follow-up";

const appointment = {
  id: "appointment-1",
  endAt: 1000,
  status: "scheduled",
  startTime: "10:00",
  endTime: "11:00",
  studentName: "Ana",
  title: "Atención",
  location: "En línea",
  modality: "online",
  color: "teal",
  summary: "",
} satisfies ProfessionalAgendaAppointmentViewModel;

test("registra asistencia y guarda el seguimiento después de ingresar los próximos pasos", async () => {
  const recordAttendance = jest.fn().mockResolvedValue(undefined);
  const saveFollowUp = jest.fn().mockResolvedValue(undefined);
  render(
    <ProfessionalAppointmentFollowUp
      appointment={appointment}
      port={{
        readProfessionalAgenda: jest.fn(),
        recordAttendance,
        hasFollowUp: jest.fn().mockResolvedValue(false),
        saveFollowUp,
      }}
    />,
  );

  fireEvent.press(screen.getByRole("button", { name: "Registrar asistencia" }));
  expect(await screen.findByText("Asistencia registrada.")).toBeOnTheScreen();
  expect(recordAttendance).toHaveBeenCalledWith(appointment.id, "completed");

  const save = await screen.findByRole("button", { name: "Guardar seguimiento" });
  expect(save).toBeDisabled();
  fireEvent.changeText(screen.getByLabelText("Acuerdos (uno por línea)"), " Acordar apoyo\n\n");
  fireEvent.changeText(screen.getByLabelText("Próximos pasos"), " Coordinar próxima atención ");
  fireEvent.press(save);
  expect(await screen.findByText("Seguimiento guardado.")).toBeOnTheScreen();
  expect(saveFollowUp).toHaveBeenCalledWith(appointment.id, {
    agreements: ["Acordar apoyo"],
    tasks: [],
    nextSteps: "Coordinar próxima atención",
    internalNote: "",
  });
});

test("un seguimiento existente se muestra como guardado y no se puede reenviar", async () => {
  render(
    <ProfessionalAppointmentFollowUp
      appointment={{ ...appointment, status: "completed" }}
      port={{
        readProfessionalAgenda: jest.fn(),
        hasFollowUp: jest.fn().mockResolvedValue(true),
        saveFollowUp: jest.fn(),
      }}
    />,
  );

  expect(
    await screen.findByText("El seguimiento de esta atención ya está guardado."),
  ).toBeOnTheScreen();
  expect(screen.queryByRole("button", { name: "Guardar seguimiento" })).toBeNull();
});
