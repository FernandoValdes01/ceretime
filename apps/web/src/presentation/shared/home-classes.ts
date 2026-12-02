/*
 * Lenguaje visual de los inicios por rol (TI2-177), tomado del mockup sobre
 * los tokens de DESIGN.md: secciones sin caja con título e ícono, tarjetas
 * blancas de borde suave y botones con radio de 0.5rem (la píldora queda para
 * los chips). Las tarjetas con destino son enlaces completos.
 */
export const HOME_FOCUS =
  "focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-focus-ring";

export const HOME_CARD = "rounded-xl border border-border-low bg-surface-container-lowest p-5";

export const HOME_CARD_LINK = `${HOME_CARD} flex items-center gap-4 text-on-surface no-underline hover:border-outline ${HOME_FOCUS}`;

export const HOME_PRIMARY_ACTION = `inline-flex min-h-12 items-center gap-3 rounded-[0.5rem] bg-primary px-6 py-2.5 font-semibold text-on-primary no-underline hover:bg-on-primary-fixed-variant ${HOME_FOCUS}`;

export const HOME_SECONDARY_ACTION = `inline-flex min-h-12 items-center gap-3 rounded-[0.5rem] border-2 border-primary bg-surface-container-lowest px-6 py-2.5 font-semibold text-primary no-underline hover:bg-surface-container-low ${HOME_FOCUS}`;

export const HOME_LINK = `inline-flex min-h-11 w-fit items-center gap-2 rounded-[0.5rem] font-semibold text-primary underline underline-offset-4 ${HOME_FOCUS}`;

/** Recuadro del ícono de una tarjeta; en móvil se oculta para dejar el ancho al texto. */
export const HOME_ICON_TILE =
  "hidden size-12 shrink-0 sm:flex items-center justify-center rounded-[0.75rem] bg-surface-container text-primary";

/** Con texto «Muy grande» en móvil el chip no cabe en su columna: se ajusta y corta la palabra (TI2-178). */
export const HOME_CHIP =
  "inline-flex w-fit max-w-full items-center gap-1.5 [overflow-wrap:anywhere] rounded-full bg-surface-container px-3 py-0.5 text-sm font-semibold text-on-surface";
