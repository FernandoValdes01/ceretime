import { api } from "../../../../convex/_generated/api";
import { AGENDA_TIME_ZONE } from "../../../../convex/domain/availability/availability";
import { addCivilDays } from "../../../../convex/domain/calendar/civil_days";
import type { ProfessionalAccompanimentReader } from "../application/professional-accompaniment-port";
import type { ProfessionalAgendaReader } from "../application/professional-agenda-port";
import type { MobileConvexClient } from "./convex-client";
import { readAllCursorPages } from "./read-all-pages";

const civilDate = new Intl.DateTimeFormat("en-CA", { timeZone: AGENDA_TIME_ZONE });
const dateLabel = new Intl.DateTimeFormat("es-CL", {
  day: "numeric",
  month: "long",
  year: "numeric",
  timeZone: "UTC",
});
const weekdayLabel = new Intl.DateTimeFormat("es-CL", { weekday: "long", timeZone: "UTC" });
const time = new Intl.DateTimeFormat("es-CL", {
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
  timeZone: AGENDA_TIME_ZONE,
});

export function createConvexProfessionalAgendaReader(
  client: Pick<MobileConvexClient, "query" | "mutation" | "action">,
  accompaniments: ProfessionalAccompanimentReader,
): ProfessionalAgendaReader {
  return {
    async recordAttendance(appointmentId, outcome) {
      await client.mutation(api.presentation.appointments.recordAppointmentAttendance, {
        appointmentId,
        outcome,
        version: "v1",
      });
    },
    async hasFollowUp(appointmentId) {
      const record = await client.query(api.presentation.follow_up.getFollowUpRecord, {
        appointmentId,
        version: "v1",
      });
      return record !== null;
    },
    async saveFollowUp(appointmentId, draft) {
      await client.action(api.presentation.follow_up.saveFollowUpRecord, {
        appointmentId,
        agreements: draft.agreements.map((description) => ({ description })),
        tasks: draft.tasks.map((description) => ({
          description,
          responsible: "student" as const,
          status: "pending" as const,
        })),
        nextSteps: draft.nextSteps,
        ...(draft.internalNote ? { internalNote: draft.internalNote } : {}),
        version: "v1",
      });
    },
    async readProfessionalAgenda(dayOffset = 0) {
      const day = addCivilDays(civilDate.format(Date.now()), dayOffset);
      const date = Date.parse(day);
      const appointments = await readAllCursorPages((limit, cursor) =>
        client.query(api.presentation.appointments.listAppointments, {
          from: day,
          to: day,
          limit,
          ...(cursor === undefined ? {} : { cursor }),
          version: "v1",
        }),
      );
      const visible = appointments.filter(({ status }) => !status.startsWith("cancelled_"));
      const needsSpaces = visible.some((item) => item.view !== "minimized" && item.spaceId);
      const [assigned, spaces] = await Promise.all([
        visible.length > 0 ? accompaniments.readAccompaniments() : [],
        needsSpaces
          ? readAllCursorPages((limit, cursor) =>
              client.query(api.presentation.spaces.listSpaces, {
                limit,
                ...(cursor === undefined ? {} : { cursor }),
                version: "v1",
              }),
            )
          : [],
      ]);
      const accompanimentById = new Map(assigned.map((item) => [item.id, item]));
      const spaceById = new Map<string, (typeof spaces)[number]>(
        spaces.map((item) => [item.id, item]),
      );

      return {
        id: day,
        dateLabel: dateLabel.format(date),
        weekdayLabel: weekdayLabel.format(date),
        appointments: visible.map((item) => {
          const { id, startAt, endAt, modality, status } = item;
          const accompaniment =
            item.view !== "minimized" ? accompanimentById.get(item.accompanimentId) : undefined;
          const space =
            item.view !== "minimized" && item.spaceId ? spaceById.get(item.spaceId) : undefined;
          return {
            id,
            endAt,
            status,
            startTime: time.format(startAt),
            endTime: time.format(endAt),
            studentName: accompaniment?.studentName ?? "Atención",
            title: accompaniment?.objective ?? "Atención programada",
            location:
              modality === "online"
                ? "En línea"
                : space
                  ? `${space.building}, piso ${space.floor}, sala ${space.room}`
                  : "Presencial",
            modality,
            color: "teal",
            summary: "",
          };
        }),
      };
    },
  };
}
