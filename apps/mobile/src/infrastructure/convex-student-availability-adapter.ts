import { api } from "../../../../convex/_generated/api";
import type {
  AvailableSlot,
  StudentAppointment,
  StudentAvailabilityPort,
} from "../application/student-availability-port";
import type { MobileConvexClient } from "./convex-client";

import { readSharedFollowUp } from "./convex-shared-follow-up-reader";
import { readAllCursorPages } from "./read-all-pages";

function bookableSlot({ professionalId, spaceId, startAt, endAt, modality }: AvailableSlot) {
  if (startAt <= Date.now() || !professionalId) {
    throw Object.assign(new Error("El horario ya no está disponible."), { code: "conflict" });
  }
  return {
    professionalId,
    startAt,
    endAt,
    modality,
    ...(spaceId === undefined ? {} : { spaceId }),
    version: "v1" as const,
  };
}

export function createConvexStudentAvailabilityAdapter(
  client: Pick<MobileConvexClient, "query" | "mutation" | "action">,
): StudentAvailabilityPort {
  return {
    readFollowUp: (accompanimentId) => readSharedFollowUp(client, accompanimentId, "shared"),
    async downloadCalendarFile(appointmentId) {
      const { fileName, content } = await client.query(
        api.presentation.appointments.getAppointmentCalendarFile,
        { appointmentId },
      );
      const { StorageAccessFramework } = await import("expo-file-system/legacy");
      const directory = await StorageAccessFramework.requestDirectoryPermissionsAsync();
      if (!directory.granted) return false;
      const file = await StorageAccessFramework.createFileAsync(
        directory.directoryUri,
        fileName.replace(/\.ics$/i, ""),
        "text/calendar",
      );
      await StorageAccessFramework.writeAsStringAsync(file, content);
      return true;
    },
    async addToGoogleCalendar(appointmentId) {
      const result = await client.action(
        api.presentation.appointments.addAppointmentToGoogleCalendar,
        { appointmentId },
      );
      return result.status !== "fallback";
    },
    async searchSlots({ professionalId, ...search }) {
      const args = { ...search, version: "v1" as const };
      const response = professionalId
        ? await client.query(api.presentation.availability.searchSlots, { ...args, professionalId })
        : await client.query(api.presentation.availability.searchAccompanimentSlots, args);
      if (response.status === "no_compatible_slot") {
        return { status: response.status, ...response.coordination };
      }
      return { ...response, items: response.items.filter(({ startAt }) => startAt > Date.now()) };
    },
    async bookSlot(accompanimentId, slot, additionalProfessionalIds) {
      await client.mutation(api.presentation.appointments.bookAppointment, {
        accompanimentId,
        ...bookableSlot(slot),
        ...(additionalProfessionalIds?.length
          ? { additionalProfessionalIds: [...additionalProfessionalIds] }
          : {}),
      });
    },
    async readAppointments(accompanimentId, from, to) {
      const appointments = await readAllCursorPages((limit, cursor) =>
        client.query(api.presentation.appointments.listAppointments, {
          accompanimentId,
          from,
          to,
          limit,
          ...(cursor === undefined ? {} : { cursor }),
          version: "v1",
        }),
      );
      const now = Date.now();
      return appointments.reduce<StudentAppointment[]>(
        (upcoming, { id, startAt, endAt, modality, status }) => {
          if ((status === "scheduled" || status === "rescheduled") && endAt > now) {
            upcoming.push({ id, startAt, endAt, modality, status });
          }
          return upcoming;
        },
        [],
      );
    },
    async cancelAppointment(appointmentId) {
      await client.mutation(api.presentation.appointments.cancelAppointment, {
        appointmentId,
        version: "v1",
      });
    },
    async rescheduleAppointment(appointmentId, slot) {
      await client.mutation(api.presentation.appointments.rescheduleAppointment, {
        appointmentId,
        ...bookableSlot(slot),
      });
    },
  };
}
