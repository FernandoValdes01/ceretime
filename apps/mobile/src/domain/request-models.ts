import type {
  Accompaniment as SharedAccompaniment,
  AccompanimentRequestContent,
} from "../../../../convex/domain/index";
export { ACCOMPANIMENT_STATUS_LABELS, REQUEST_STATE_LABELS } from "../../../../convex/domain/index";
export type {
  AccessNeed,
  AccompanimentStatus,
  GeneralAvailability,
  ModalityPreference,
  RequestState,
} from "../../../../convex/domain/index";

// Vistas de solicitudes y acompañamientos que comparten el Estudiante y el Profesional. Los conceptos
// del negocio vienen del dominio de Convex; aquí solo cambia la forma: `id` en vez de `_id` y fechas ISO.

export type IsoDateTime = string;

/** Contenido opcional de una solicitud: cada operación pública entrega solo lo que su lector puede ver. */
export type RequestContent = Readonly<
  Partial<
    Pick<
      AccompanimentRequestContent,
      | "needSummary"
      | "expectedOutcome"
      | "modalityPreference"
      | "generalAvailability"
      | "preferredAccessibleInformationChannel"
    >
  > & {
    informationRequest?: string;
    informationResponse?: string;
    closureReason?: string;
  }
>;

/** Vista completa del acompañamiento; la minimizada del Practicante es otra proyección. */
export type Accompaniment = Readonly<
  Pick<SharedAccompaniment, "status" | "objective" | "accessNeeds">
> & {
  readonly id: string;
  readonly requestId?: string;
};
