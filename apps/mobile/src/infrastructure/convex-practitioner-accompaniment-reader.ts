import type { FunctionReturnType } from "convex/server";

import { api } from "../../../../convex/_generated/api";
import type { Id } from "../../../../convex/_generated/dataModel";
import type { InternAccompanimentReader } from "../application/intern-accompaniment-port";
import type { InternAccompaniment } from "../domain/intern-accompaniment-models";
import type { MobileConvexClient } from "./convex-client";
import { readSharedFollowUp } from "./convex-shared-follow-up-reader";
import { readAllKeysetPages } from "./read-all-pages";

type BackendAccompanimentView = FunctionReturnType<
  typeof api.presentation.accompaniments.getAccompaniment
>;

// La lista conserva solamente los datos necesarios para identificar cada asignación.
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
    checksRemoteAccess: true,
    async readAssignedAccompaniments() {
      const items = await readAllKeysetPages((limit, after: Id<"accompaniments"> | undefined) =>
        client.query(api.presentation.accompaniments.listAssignedAccompaniments, { limit, after }),
      );
      return items.map(toMinimizedAccompaniment);
    },
    async readAssignedAccompaniment(_internId, accompanimentId) {
      // La app solo reenvía IDs recibidos de Convex; el servidor valida el formato y el permiso.
      const view = await client.query(api.presentation.accompaniments.getAccompaniment, {
        accompanimentId,
      });
      return {
        ...toMinimizedAccompaniment(view),
        followUp: await readSharedFollowUp(client, accompanimentId, "minimized"),
      };
    },
  };
}
