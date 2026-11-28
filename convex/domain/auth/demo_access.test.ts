import { describe, expect, test } from "vitest";
import { DEMO_ACCOUNTS, changesSharedCredentials, isDemoLoginEnabled } from "./demo_access";
import { getInstitutionalPopulation } from "./institutional_domain";
import { ROLE_VALUES } from "../identity/roles";

describe("acceso de prueba", () => {
  test("se habilita solo con el valor exacto true", () => {
    expect(isDemoLoginEnabled("true")).toBe(true);
    for (const flag of [undefined, "", "TRUE", "1", "false"]) {
      expect(isDemoLoginEnabled(flag)).toBe(false);
    }
  });

  test("hay una cuenta institucional por rol", () => {
    expect(DEMO_ACCOUNTS.map((account) => account.role)).toEqual([...ROLE_VALUES]);
    for (const account of DEMO_ACCOUNTS) {
      expect(getInstitutionalPopulation(account.email)).not.toBeNull();
    }
  });

  test("bloquea los cambios de contraseña, correo y cuenta", () => {
    for (const path of [
      "/change-password",
      "/change-email",
      "/reset-password/token",
      "/delete-user",
    ]) {
      expect(changesSharedCredentials(path)).toBe(true);
    }
    for (const path of ["/sign-in/email", "/sign-out", "/get-session", "/change-passwords"]) {
      expect(changesSharedCredentials(path)).toBe(false);
    }
  });
});
