import { describe, expect, it } from "vitest";
import type { AgendaAppointment } from "../../application/agenda/agenda-port.ts";
import { pickUpcomingAppointments, UPCOMING_PREVIEW_LIMIT } from "./upcoming-appointments.ts";

const NOW = Date.UTC(2026, 11, 1, 12);
const HOUR = 60 * 60 * 1000;

function appointment(
  id: string,
  startOffsetHours: number,
  status: AgendaAppointment["status"] = "scheduled",
  spaceId?: string,
): AgendaAppointment {
  const startAt = NOW + startOffsetHours * HOUR;
  return { id, status, modality: "inPerson", startAt, endAt: startAt + HOUR, spaceId };
}

describe("pickUpcomingAppointments (TI2-177)", () => {
  it("deja solo las que no empezaron y aún pueden realizarse, de la más cercana a la más lejana", () => {
    const picked = pickUpcomingAppointments(
      [
        appointment("lejana", 48),
        appointment("pasada", -2),
        appointment("cancelada", 5, "cancelled_by_student"),
        appointment("cercana", 1),
      ],
      NOW,
      new Map(),
    );
    expect(picked.map(({ appointment: { id } }) => id)).toEqual(["cercana", "lejana"]);
  });

  it(`resume como máximo ${UPCOMING_PREVIEW_LIMIT} y resuelve la sala sin mostrar su identificador`, () => {
    const picked = pickUpcomingAppointments(
      [1, 2, 3, 4].map((hours) => appointment(`a${hours}`, hours, "scheduled", "sala-1")),
      NOW,
      new Map([["sala-1", "Edificio Central · Sala 105"]]),
    );
    expect(picked).toHaveLength(UPCOMING_PREVIEW_LIMIT);
    expect(picked[0].spaceLabel).toBe("Edificio Central · Sala 105");
    expect(
      pickUpcomingAppointments([appointment("sin-sala", 1, "scheduled", "otra")], NOW, new Map())[0]
        .spaceLabel,
    ).toBeUndefined();
  });
});
