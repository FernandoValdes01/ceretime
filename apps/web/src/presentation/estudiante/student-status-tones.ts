/**
 * Tonos visuales por estado para el Portal del Estudiante.
 *
 * Usa únicamente tokens de `DESIGN.md` expuestos en `@theme` (`index.css`).
 * El color solo acompaña la etiqueta textual: ningún estado depende del color
 * para comunicar su significado y todos los pares de chip superan contraste AA.
 */

export type StudentVisualTone =
  | "warning"
  | "info"
  | "attention"
  | "success"
  | "neutral"
  | "primary";

export type StudentStatusToneClasses = {
  readonly tone: StudentVisualTone;
  readonly border: string;
  readonly chip: string;
};

const TONE_CLASSES: Record<StudentVisualTone, StudentStatusToneClasses> = {
  warning: {
    tone: "warning",
    border: "border-t-secondary-container",
    chip: "bg-secondary-fixed text-on-secondary-fixed",
  },
  info: {
    tone: "info",
    border: "border-t-calm-blue",
    chip: "border border-calm-blue bg-surface-container text-on-surface",
  },
  attention: {
    tone: "attention",
    border: "border-t-tertiary",
    chip: "bg-tertiary-fixed text-on-tertiary-fixed",
  },
  success: {
    tone: "success",
    border: "border-t-support-green",
    chip: "bg-primary-fixed text-on-primary-fixed",
  },
  primary: {
    tone: "primary",
    border: "border-t-primary",
    chip: "bg-primary-fixed text-on-primary-fixed",
  },
  neutral: {
    tone: "neutral",
    border: "border-t-outline-variant",
    chip: "bg-surface-container-high text-on-surface-variant",
  },
};

/** Tono visual de un estado de solicitud de acompañamiento. */
export function requestStatusToneClasses(status: string): StudentStatusToneClasses {
  switch (status) {
    case "received":
      return TONE_CLASSES.warning;
    case "under_review":
    case "referred":
      return TONE_CLASSES.info;
    case "awaiting_information_or_acceptance":
      return TONE_CLASSES.attention;
    case "accepted":
      return TONE_CLASSES.success;
    default:
      return TONE_CLASSES.neutral;
  }
}

/** Tono visual de un estado de acompañamiento. */
export function accompanimentStatusToneClasses(status: string): StudentStatusToneClasses {
  switch (status) {
    case "active":
      return TONE_CLASSES.success;
    case "paused":
      return TONE_CLASSES.warning;
    default:
      return TONE_CLASSES.neutral;
  }
}

/** Tono visual de un estado de atención. */
export function appointmentStatusToneClasses(status: string): StudentStatusToneClasses {
  switch (status) {
    case "scheduled":
    case "rescheduled":
      return TONE_CLASSES.info;
    case "completed":
      return TONE_CLASSES.success;
    case "no_show":
      return TONE_CLASSES.attention;
    case "no_show_justified":
      return TONE_CLASSES.warning;
    default:
      return TONE_CLASSES.neutral;
  }
}

/** Tono visual de un estado de solicitud de privacidad del titular. */
export function privacyRequestStatusToneClasses(
  status: string,
  hasExtension = false,
): StudentStatusToneClasses {
  if (status === "resolved") {
    return TONE_CLASSES.primary;
  }
  if (
    status === "awaiting_information" ||
    ((status === "received" || status === "in_review") && hasExtension)
  ) {
    return TONE_CLASSES.attention;
  }
  if (status === "received" || status === "in_review") {
    return {
      tone: "primary",
      border: "border-t-primary",
      chip: "bg-secondary-fixed text-on-secondary-fixed",
    };
  }
  return TONE_CLASSES.neutral;
}
