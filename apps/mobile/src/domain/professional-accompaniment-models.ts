import type { AccompanimentStatus } from "../../../../convex/domain/accompaniments/accompaniment";

export type ProfessionalAccompanimentStatus = AccompanimentStatus;

export interface ProfessionalAccompaniment {
  readonly id: string;
  readonly studentName: string;
  readonly objective: string;
  readonly coordination?: {
    readonly professionalId: string;
    readonly colleagues: readonly { readonly id: string; readonly fullName: string }[];
  };
  readonly status: ProfessionalAccompanimentStatus;
}
