import { describe, expect, test } from "vitest";
import {
  DEMO_ACCOUNTS,
  crossesDemoScope,
  isDemoEmail,
  isDemoLoginEnabled,
  isDemoOperator,
} from "./demo_access";
import { getInstitutionalPopulation } from "./institutional_domain";
import { ROLE_VALUES } from "../identity/roles";

describe("acceso de prueba", () => {
  test("se habilita solo con el valor exacto true", () => {
    expect(isDemoLoginEnabled("true")).toBe(true);
    for (const flag of [undefined, "", "TRUE", "1", "false"]) {
      expect(isDemoLoginEnabled(flag)).toBe(false);
    }
  });

  test("reconoce los correos ficticios", () => {
    for (const account of DEMO_ACCOUNTS) expect(isDemoEmail(account.email)).toBe(true);
    expect(isDemoEmail("demo.apoyo1@alu.uct.cl")).toBe(true);
    for (const email of ["ana.perez@uct.cl", "demo.x@gmail.com", "xdemo.a@uct.cl"]) {
      expect(isDemoEmail(email)).toBe(false);
    }
  });

  test("una cuenta de prueba no opera sobre una cuenta real", () => {
    expect(crossesDemoScope("demo.administrador@uct.cl", "ana.perez@uct.cl")).toBe(true);
    expect(crossesDemoScope("demo.administrador@uct.cl", "demo.profesional@uct.cl")).toBe(false);
    expect(crossesDemoScope("ana.perez@uct.cl", "luis.soto@uct.cl")).toBe(false);
  });

  test("solo elige rol un correo @alu.uct.cl de la lista", () => {
    const list = " Ana.Perez@alu.uct.cl, luis.soto@uct.cl ";
    expect(isDemoOperator(list, "ana.perez@alu.uct.cl")).toBe(true);
    expect(isDemoOperator(list, "luis.soto@uct.cl")).toBe(false);
    expect(isDemoOperator(list, "otra@alu.uct.cl")).toBe(false);
    expect(isDemoOperator(undefined, "ana.perez@alu.uct.cl")).toBe(false);
    expect(isDemoOperator("demo.estudiante@alu.uct.cl", "demo.estudiante@alu.uct.cl")).toBe(false);
  });

  test("hay una cuenta institucional por rol", () => {
    expect(DEMO_ACCOUNTS.map((account) => account.role)).toEqual([...ROLE_VALUES]);
    for (const account of DEMO_ACCOUNTS) {
      expect(getInstitutionalPopulation(account.email)).not.toBeNull();
    }
  });
});
