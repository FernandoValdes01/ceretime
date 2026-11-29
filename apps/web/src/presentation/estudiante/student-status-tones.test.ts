import { describe, expect, test } from "vitest";
import {
  accompanimentStatusToneClasses,
  appointmentStatusToneClasses,
  privacyRequestStatusToneClasses,
  requestStatusToneClasses,
} from "./student-status-tones.ts";

describe("tonos visuales por estado del Portal del Estudiante", () => {
  test("clasifica estados de solicitud con tokens de DESIGN.md y respaldo neutral", () => {
    expect(requestStatusToneClasses("received").tone).toBe("warning");
    expect(requestStatusToneClasses("under_review").tone).toBe("info");
    expect(requestStatusToneClasses("referred").tone).toBe("info");
    expect(requestStatusToneClasses("awaiting_information_or_acceptance").tone).toBe("attention");
    expect(requestStatusToneClasses("accepted").tone).toBe("success");
    expect(requestStatusToneClasses("cancelled").tone).toBe("neutral");
    expect(requestStatusToneClasses("desconocido").tone).toBe("neutral");
  });

  test("clasifica estados de acompañamiento", () => {
    expect(accompanimentStatusToneClasses("active").tone).toBe("success");
    expect(accompanimentStatusToneClasses("paused").tone).toBe("warning");
    expect(accompanimentStatusToneClasses("closed").tone).toBe("neutral");
    expect(accompanimentStatusToneClasses("desconocido").tone).toBe("neutral");
  });

  test("clasifica estados de atención", () => {
    expect(appointmentStatusToneClasses("scheduled").tone).toBe("info");
    expect(appointmentStatusToneClasses("rescheduled").tone).toBe("info");
    expect(appointmentStatusToneClasses("completed").tone).toBe("success");
    expect(appointmentStatusToneClasses("no_show").tone).toBe("attention");
    expect(appointmentStatusToneClasses("no_show_justified").tone).toBe("warning");
    expect(appointmentStatusToneClasses("cancelled_by_student").tone).toBe("neutral");
    expect(appointmentStatusToneClasses("cancelled_by_cereti").tone).toBe("neutral");
    expect(appointmentStatusToneClasses("no_show_unjustified").tone).toBe("neutral");
  });

  test("clasifica estados de privacidad y destaca prórroga activa en tono de atención", () => {
    expect(privacyRequestStatusToneClasses("received")).toMatchObject({
      tone: "primary",
      border: "border-t-primary",
    });
    expect(privacyRequestStatusToneClasses("in_review", true).tone).toBe("attention");
    expect(privacyRequestStatusToneClasses("awaiting_information").tone).toBe("attention");
    expect(privacyRequestStatusToneClasses("resolved", true).tone).toBe("primary");
    expect(privacyRequestStatusToneClasses("withdrawn", true).tone).toBe("neutral");
    expect(privacyRequestStatusToneClasses("desconocido", true).tone).toBe("neutral");
  });
});
