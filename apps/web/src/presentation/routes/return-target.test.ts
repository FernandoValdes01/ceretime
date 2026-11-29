// @vitest-environment jsdom
import { beforeEach, describe, expect, test } from "vitest";
import {
  consumeReturnTarget,
  peekReturnTarget,
  persistReturnTarget,
  resolveReturnTarget,
  returnTargetWithinPortal,
} from "./return-target";

const STORAGE_KEY = "ceretime:post-login-redirect";

beforeEach(() => {
  sessionStorage.clear();
});

describe("resolveReturnTarget", () => {
  test("acepta una ruta interna del portal con query", () => {
    expect(resolveReturnTarget("/estudiante?tab=solicitudes")).toBe("/estudiante?tab=solicitudes");
  });

  test("descarta el hash para no arrastrar fragmentos", () => {
    expect(resolveReturnTarget("/estudiante#inicio")).toBe("/estudiante");
  });

  test("rechaza URLs absolutas, protocolo relativo y no texto", () => {
    expect(resolveReturnTarget("https://malicioso.test/estudiante")).toBe(null);
    expect(resolveReturnTarget("//malicioso.test/estudiante")).toBe(null);
    expect(resolveReturnTarget("estudiante")).toBe(null);
    expect(resolveReturnTarget("")).toBe(null);
    expect(resolveReturnTarget(undefined)).toBe(null);
    expect(resolveReturnTarget(null)).toBe(null);
  });

  test("rechaza el índice, el acceso y el denegado para evitar bucles", () => {
    expect(resolveReturnTarget("/")).toBe(null);
    expect(resolveReturnTarget("/login")).toBe(null);
    expect(resolveReturnTarget("/login?redirect=/estudiante")).toBe(null);
    expect(resolveReturnTarget("/denegado")).toBe(null);
    expect(resolveReturnTarget("/denegado/")).toBe(null);
  });
});

describe("persistencia del retorno", () => {
  test("guarda, muestra y consume una sola vez", () => {
    persistReturnTarget("/estudiante");
    expect(peekReturnTarget()).toBe("/estudiante");
    expect(consumeReturnTarget()).toBe("/estudiante");
    expect(peekReturnTarget()).toBe(null);
    expect(sessionStorage.getItem(STORAGE_KEY)).toBe(null);
  });

  test("un valor inválido limpia el retorno anterior", () => {
    persistReturnTarget("/estudiante");
    persistReturnTarget("/login");
    expect(peekReturnTarget()).toBe(null);
  });
});

describe("retorno dentro del portal de quien entra", () => {
  test("conserva una ruta de su propio portal, con query", () => {
    expect(returnTargetWithinPortal("/profesional/agenda?x=1", "/profesional")).toBe(
      "/profesional/agenda?x=1",
    );
    expect(returnTargetWithinPortal("/estudiante", "/estudiante")).toBe("/estudiante");
  });

  test("conserva una ruta fuera de todos los portales", () => {
    expect(returnTargetWithinPortal("/privacidad", "/administrador")).toBe("/privacidad");
  });

  test("descarta una ruta del portal de otro rol", () => {
    expect(returnTargetWithinPortal("/profesional/solicitudes", "/administrador")).toBe(null);
    expect(returnTargetWithinPortal("/estudiante/atenciones", "/profesional")).toBe(null);
    expect(returnTargetWithinPortal("/administrador", "/estudiante")).toBe(null);
  });

  test("no confunde un prefijo parcial con el portal", () => {
    expect(returnTargetWithinPortal("/estudiantes", "/profesional")).toBe("/estudiantes");
  });

  test("sin retorno no hay destino", () => {
    expect(returnTargetWithinPortal(null, "/profesional")).toBe(null);
  });
});
