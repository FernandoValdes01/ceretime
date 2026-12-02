import axe from "axe-core";

/**
 * Revisión automática de WCAG 2.2 A y AA para las pruebas de la Web (TI2-178).
 *
 * Corre axe-core sobre lo que montó una prueba y devuelve cada regla que
 * falló con los nodos afectados, para que el mensaje de la aserción diga qué
 * corregir. jsdom no calcula estilos ni geometría, así que se omiten las
 * reglas que dependen de ellos, y las que necesitan saber qué texto se ve
 * (como la etiqueta en el nombre, 2.5.3) no encuentran nada que comparar: el
 * contraste, el tamaño del objetivo, el reflujo y esas reglas se revisan en el
 * navegador real (`docs/evidence/wcag-sprint-3.md`).
 */
const WCAG_TAGS = ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa", "best-practice"];

const LAYOUT_RULES = ["color-contrast", "target-size", "scrollable-region-focusable"];

export async function axeViolations(root: Element = document.body): Promise<string[]> {
  const result = await axe.run(root, {
    runOnly: { type: "tag", values: WCAG_TAGS },
    rules: Object.fromEntries(LAYOUT_RULES.map((rule) => [rule, { enabled: false }])),
  });
  // Sin reglas evaluadas la lista vacía no prueba nada: falla en vez de pasar.
  if (result.passes.length + result.violations.length === 0) {
    throw new Error("axe no evaluó ninguna regla sobre el contenido");
  }
  return result.violations.map(
    (violation) =>
      `${violation.id}: ${violation.nodes.map((node) => node.target.join(" ")).join(" | ")}`,
  );
}
