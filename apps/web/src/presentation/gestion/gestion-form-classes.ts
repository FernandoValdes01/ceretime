/**
 * Clases de los formularios de la agenda del Profesional (TI2-115, TI2-164).
 *
 * Las comparten el detalle de la atención, sus secciones de reagendar, revisar
 * la justificación y el enlace en línea, y la coordinación desde el
 * acompañamiento, para que todos los campos se vean y enfoquen igual.
 */

/** Foco visible de 3px según DESIGN.md, compartido por enlaces y campos. */
export const GESTION_FOCUS_VISIBLE =
  "focus-visible:outline-[3px] focus-visible:outline-solid focus-visible:outline-focus-ring focus-visible:outline-offset-[2px]";

/**
 * Campos de gestión según DESIGN.md: etiqueta visible arriba, borde de 1px
 * en el tono `outline` para que el campo se reconozca antes del foco, radio
 * de 0.5rem, fondo blanco, alto táctil mínimo de 44px y foco visible. El
 * error suma borde rojo al mensaje de texto, sin depender solo del color.
 */
export const GESTION_LABEL = "mb-2 block text-sm font-semibold text-on-surface";
const GESTION_FIELD = `min-h-[44px] w-full min-w-0 box-border rounded-[0.5rem] border bg-surface-container-lowest px-3 py-2 text-base text-on-surface ${GESTION_FOCUS_VISIBLE}`;
// El color del borde va solo en una clase: dos en el mismo elemento compiten
// por el orden del CSS generado y el rojo del error podría no aplicarse.
export const GESTION_FIELD_CLASS = `${GESTION_FIELD} border-outline`;
export const GESTION_FIELD_ERROR_CLASS = `${GESTION_FIELD} border-error`;
const GESTION_TEXTAREA = `${GESTION_FIELD} min-h-32 resize-y`;
export const GESTION_TEXTAREA_CLASS = `${GESTION_TEXTAREA} border-outline`;
export const GESTION_TEXTAREA_ERROR_CLASS = `${GESTION_TEXTAREA} border-error`;

/** Pista bajo la etiqueta de un campo. */
export const GESTION_HINT = "m-0 mb-2 text-sm text-on-surface-variant";

/** Chip de estado o aviso de una atención: texto en negrita, nunca solo color. */
export const GESTION_CHIP =
  "inline-flex w-fit items-center rounded-full bg-surface-container-low px-3 py-1 text-sm font-bold";

/** Chip de una atención que requiere acción del Profesional. */
export const GESTION_ATTENTION_CHIP =
  "inline-flex w-fit items-center rounded-full border border-error px-3 py-1 text-sm font-bold text-error";
