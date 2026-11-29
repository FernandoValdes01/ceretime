import type { FunctionReturnType } from "convex/server";

import { api } from "../../../../convex/_generated/api";
import type { Id } from "../../../../convex/_generated/dataModel";
import type { InternAccompanimentReader } from "../application/intern-accompaniment-port";
import type { InternAccompaniment } from "../domain/intern-accompaniment-models";
import type { MobileConvexClient } from "./convex-client";
import { MAX_PAGES, PAGE_SIZE, tooManyPagesMessage } from "./read-all-pages";

type BackendAccompanimentView = FunctionReturnType<
  typeof api.presentation.accompaniments.getAccompaniment
>;

// El Practicante solo conserva id, objetivo y estado, aunque el servidor devolviera más campos.
function toMinimizedAccompaniment(view: BackendAccompanimentView): InternAccompaniment {
  return { id: view._id, objective: view.objective, status: view.status, view: "minimized" };
}

/**
 * Acompañamientos asignados al Practicante y su detalle, leídos de Convex. La identidad sale de la
 * sesión del servidor: el `internId` del puerto no viaja, así que no puede pedirse lo de otra cuenta.
 * Una asignación revocada llega como denegación pública y la pantalla retira los datos.
 */
export function createConvexPractitionerAccompanimentReader(
  client: Pick<MobileConvexClient, "query">,
): InternAccompanimentReader {
  return {
    async readAssignedAccompaniments() {
      const accompaniments: InternAccompaniment[] = [];
      let after: Id<"accompaniments"> | undefined;
      for (let page = 0; page < MAX_PAGES; page += 1) {
        const { items, hasMore, lastId } = await client.query(
          api.presentation.accompaniments.listAssignedAccompaniments,
          { limit: PAGE_SIZE, after },
        );
        accompaniments.push(...items.map(toMinimizedAccompaniment));
        if (!hasMore || !lastId) return accompaniments;
        after = lastId;
      }
      throw new Error(tooManyPagesMessage);
    },
    async readAssignedAccompaniment(_internId, accompanimentId) {
      // La app solo reenvía IDs recibidos de Convex; el servidor valida el formato y el permiso.
      const view = await client.query(api.presentation.accompaniments.getAccompaniment, {
        accompanimentId: accompanimentId as Id<"accompaniments">,
      });
      return toMinimizedAccompaniment(view);
    },
  };
}
