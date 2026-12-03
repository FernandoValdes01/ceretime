// cspell:ignore HJKMNP
import { describe, expect, test } from "vitest";
import { deriveCoordinationReferenceCode } from "../availability/official_channel";
import {
  deriveAppointmentReferenceCode,
  deriveReferenceCode,
  deriveRequestReferenceCode,
} from "./reference_code";

const CODE_BODY = "[0-9A-HJKMNP-TV-Z]{4}-[0-9A-HJKMNP-TV-Z]{4}";

describe("códigos visibles", () => {
  test("cada tipo de registro tiene su prefijo y el alfabeto sin letras confundibles", () => {
    expect(deriveRequestReferenceCode("req-1")).toMatch(new RegExp(`^SOL-${CODE_BODY}$`));
    expect(deriveAppointmentReferenceCode("app-1")).toMatch(new RegExp(`^ATE-${CODE_BODY}$`));
  });

  test("es determinista e ignora espacios al borde del identificador", () => {
    expect(deriveRequestReferenceCode("req-1")).toBe(deriveRequestReferenceCode(" req-1 "));
  });

  test("registros distintos de una misma lista reciben códigos distintos", () => {
    const codes = Array.from({ length: 500 }, (_, index) =>
      deriveRequestReferenceCode(`req-${index}`),
    );
    expect(new Set(codes).size).toBe(codes.length);
  });

  test("el mismo identificador en otro tipo de registro no repite los caracteres", () => {
    const body = (code: string) => code.slice(4);
    expect(body(deriveRequestReferenceCode("x-1"))).not.toBe(
      body(deriveAppointmentReferenceCode("x-1")),
    );
  });

  test("el acompañamiento conserva su código de referencia de coordinación", () => {
    expect(deriveCoordinationReferenceCode("acc-ficticio-1")).toBe("CER-GF48-8D7W");
    expect(deriveReferenceCode("CER", "coordination", "acc-ficticio-1")).toBe("CER-GF48-8D7W");
  });

  test("rechaza un identificador vacío", () => {
    expect(() => deriveRequestReferenceCode("  ")).toThrow(
      "El código de referencia requiere un identificador.",
    );
  });
});
