import type { FunctionReturnType } from "convex/server";

import { api } from "../../../../convex/_generated/api";
import type { Id } from "../../../../convex/_generated/dataModel";
import type { ProfessionalAccompanimentReader } from "../application/professional-accompaniment-port";
import type { ProfessionalAccompaniment } from "../domain/professional-accompaniment-models";
import type { MobileConvexClient } from "./convex-client";
import { readAllKeysetPages } from "./read-all-pages";

type BackendAccompanimentView = FunctionReturnType<
  typeof api.presentation.accompaniments.getAccompaniment
>;

// El backend no publica el nombre del estudiante en esta vista; se muestra el código de referencia,
// que es el identificador que el personal usa al coordinar por canal oficial.
function mapAccompaniment(view: BackendAccompanimentView): ProfessionalAccompaniment {
  return {
    id: view._id,
    studentName: view.view === "full" ? `Estudiante ${view.referenceCode}` : "Estudiante",
    objective: view.objective,
    status: view.status,
  };
}

/** Acompañamientos asignados al Profesional y su detalle, leídos de Convex (TI2-24, TI2-183). */
export function createConvexProfessionalAccompanimentReader(
  client: Pick<MobileConvexClient, "query">,
): ProfessionalAccompanimentReader {
  return {
    async readAccompaniments() {
      const items = await readAllKeysetPages((limit, after: Id<"accompaniments"> | undefined) =>
        client.query(api.presentation.accompaniments.listAssignedAccompaniments, { limit, after }),
      );
      return items.map(mapAccompaniment);
    },
    async readAccompaniment(accompanimentId) {
      // La app solo reenvía IDs recibidos de Convex; el servidor valida el formato y el permiso.
      const view = await client.query(api.presentation.accompaniments.getAccompaniment, {
        accompanimentId,
      });
      const accompaniment = mapAccompaniment(view);
      if (view.status !== "active" || view.view !== "full") return accompaniment;
      const { assigned } = await client.query(
        api.presentation.accompaniments.listAccompanimentProfessionals,
        {
          accompanimentId: view._id,
        },
      );
      const caller = assigned.find(({ isCaller }) => isCaller);
      if (!caller) return accompaniment;
      return {
        ...accompaniment,
        coordination: {
          professionalId: caller.userId,
          colleagues: assigned
            .filter(({ isCaller }) => !isCaller)
            .map(({ userId, fullName }) => ({ id: userId, fullName })),
        },
      };
    },
  };
}
