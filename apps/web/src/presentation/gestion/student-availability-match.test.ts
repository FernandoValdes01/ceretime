import { describe, expect, it } from "vitest";
import { isWithinStudentAvailability } from "./student-availability-match.ts";

/** Instante de una hora de Santiago en diciembre (UTC-3, sin cambio de horario). */
function santiago(date: string, time: string): number {
  return Date.parse(`${date}T${time}:00-03:00`);
}

// 2026-12-07 es lunes y 2026-12-08, martes.
const mondayAt = (from: string, to: string) => ({
  startAt: santiago("2026-12-07", from),
  endAt: santiago("2026-12-07", to),
});

describe("isWithinStudentAvailability", () => {
  it("acepta un horario del día y dentro del rango que indicó el estudiante", () => {
    expect(
      isWithinStudentAvailability(mondayAt("14:00", "15:00"), {
        preferredWeekdays: [1, 3],
        preferredTimeRange: { from: "14:00", to: "18:00" },
      }),
    ).toBe(true);
  });

  it("rechaza otro día de la semana", () => {
    expect(
      isWithinStudentAvailability(
        { startAt: santiago("2026-12-08", "14:00"), endAt: santiago("2026-12-08", "15:00") },
        { preferredWeekdays: [1] },
      ),
    ).toBe(false);
  });

  it("rechaza un horario que se sale del rango por el inicio o por el fin", () => {
    const availability = {
      preferredWeekdays: [1],
      preferredTimeRange: { from: "14:00", to: "18:00" },
    };
    expect(isWithinStudentAvailability(mondayAt("13:30", "14:30"), availability)).toBe(false);
    expect(isWithinStudentAvailability(mondayAt("17:30", "18:30"), availability)).toBe(false);
  });

  it("sin días elegidos solo mira el rango horario", () => {
    expect(
      isWithinStudentAvailability(mondayAt("09:00", "10:00"), {
        preferredWeekdays: [],
        preferredTimeRange: { from: "09:00", to: "12:00" },
      }),
    ).toBe(true);
  });
});
