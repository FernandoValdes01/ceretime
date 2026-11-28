import { describe, expect, test } from "vitest";
import { DEMO_ACCOUNTS, isDemoLoginEnabled, matchesDemoCode } from "./demo_access";
import { getInstitutionalPopulation } from "./institutional_domain";
import { ROLE_VALUES } from "../identity/roles";

describe("acceso de prueba", () => {
  test("se habilita solo con el valor exacto true", () => {
    expect(isDemoLoginEnabled("true")).toBe(true);
    for (const flag of [undefined, "", "TRUE", "1", "false"]) {
      expect(isDemoLoginEnabled(flag)).toBe(false);
    }
  });

  test("el código debe coincidir exactamente y estar configurado", () => {
    expect(matchesDemoCode("codigo-de-prueba", "codigo-de-prueba")).toBe(true);
    for (const given of [
      "",
      "codigo-de-prueb",
      "codigo-de-pruebaX",
      "CODIGO-DE-PRUEBA",
      undefined,
      42,
    ]) {
      expect(matchesDemoCode("codigo-de-prueba", given)).toBe(false);
    }
    expect(matchesDemoCode(undefined, "")).toBe(false);
    expect(matchesDemoCode("", "")).toBe(false);
  });

  test("hay una cuenta institucional por rol", () => {
    expect(DEMO_ACCOUNTS.map((account) => account.role)).toEqual([...ROLE_VALUES]);
    for (const account of DEMO_ACCOUNTS) {
      expect(getInstitutionalPopulation(account.email)).not.toBeNull();
    }
  });
});
