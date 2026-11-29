import { afterEach, describe, expect, test } from "vitest";
import type { AgendaPort } from "../application/agenda/agenda-port.ts";
import { filterSlotsByModality } from "../application/agenda/slot-modality.ts";
import * as gestion from "../presentation/gestion/professional-availability-data.ts";
import * as estudiante from "../presentation/estudiante/schedule-search-data.ts";
import * as espacios from "../presentation/gestion/admin-space-editor-data.ts";
import { getAgendaPort, setAgendaPortForTests } from "./agenda.ts";

/** Punto de composición de la agenda Web (TI4-70). */
describe("composición de la agenda (TI4-70)", () => {
  afterEach(() => {
    setAgendaPortForTests(null);
  });

  test("Estudiante y Gestión leen el mismo puerto, sin una instancia por área", () => {
    const port = {} as AgendaPort;
    setAgendaPortForTests(port);

    expect(estudiante.getAgendaPort()).toBe(port);
    expect(gestion.getAgendaPort()).toBe(port);
    expect(getAgendaPort()).toBe(port);
    // Administración ya no obtiene el puerto a través de Disponibilidad.
    expect(Object.keys(espacios)).not.toContain("getAgendaPort");
  });

  test("el filtro de modalidad conserva todos con «all» y si no filtra por modalidad", () => {
    const cupos = [
      { id: "a", modality: "inPerson" },
      { id: "b", modality: "online" },
    ] as const;

    expect(filterSlotsByModality(cupos, "all")).toBe(cupos);
    expect(filterSlotsByModality(cupos, "online").map((cupo) => cupo.id)).toEqual(["b"]);
    expect(filterSlotsByModality(cupos, "inPerson").map((cupo) => cupo.id)).toEqual(["a"]);
  });
});
