// @vitest-environment jsdom
import { render } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Icon } from "./icon.tsx";
import { ICON_NAMES, hasIconFile, loadedIconNames } from "./icon-registry.ts";

describe("Icon", () => {
  it("cada nombre declarado tiene su archivo en assets/icons", () => {
    const missing = ICON_NAMES.filter((name) => !hasIconFile(name));
    expect(missing).toEqual([]);
  });

  it("el bundle carga solo los íconos declarados", () => {
    expect(loadedIconNames().toSorted()).toEqual([...ICON_NAMES].toSorted());
  });

  it("es decorativo y toma el color del texto", () => {
    const { container } = render(<Icon name="clock" className="text-primary" />);
    const svg = container.querySelector("svg");
    expect(svg?.getAttribute("aria-hidden")).toBe("true");
    expect(svg?.getAttribute("stroke")).toBe("currentColor");
    expect(svg?.getAttribute("class")).toBe("ct-icon text-primary");
    expect(svg?.innerHTML).toContain("<circle");
    expect(svg?.innerHTML).not.toContain("<svg");
  });
});
