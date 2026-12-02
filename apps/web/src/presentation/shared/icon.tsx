/**
 * Íconos de la Web (TI2-177).
 *
 * Los SVG de `src/assets/icons/` son la única fuente: vienen de Lucide con
 * trazo `currentColor`, así que toman el color del texto que los rodea y
 * siguen el alto contraste sin variantes por color. Se insertan en línea
 * (no como `<img>`) para que `currentColor` funcione; el contenido es un
 * archivo del repositorio resuelto al compilar, nunca un dato de la persona.
 *
 * Son decorativos: el texto vecino nombra la acción o el dato. Miden 1.25em
 * para crecer con el tamaño de texto del panel de accesibilidad.
 */

import { iconBody, type IconName } from "./icon-registry.ts";

export type { IconName } from "./icon-registry.ts";

export function Icon({ name, className }: { name: IconName; className?: string }) {
  return (
    <svg
      aria-hidden="true"
      focusable="false"
      className={`ct-icon${className === undefined ? "" : ` ${className}`}`}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      dangerouslySetInnerHTML={{ __html: iconBody(name) }}
    />
  );
}
