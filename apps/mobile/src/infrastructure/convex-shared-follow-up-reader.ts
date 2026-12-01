import { api } from "../../../../convex/_generated/api";
import type { SharedFollowUp } from "../domain/intern-accompaniment-models";
import type { MobileConvexClient } from "./convex-client";
import { readAllCursorPages } from "./read-all-pages";

export async function readSharedFollowUp(
  client: Pick<MobileConvexClient, "query">,
  accompanimentId: string,
  view: "shared" | "minimized",
): Promise<SharedFollowUp[]> {
  const records = await readAllCursorPages(
    (limit, cursor) =>
      client.query(api.presentation.follow_up.listAccompanimentFollowUpRecords, {
        accompanimentId,
        limit,
        ...(cursor === undefined ? {} : { cursor }),
        version: "v1",
      }),
    20,
  );
  return records
    .filter((record) => record.view === view)
    .map(({ appointmentId, appointmentStartsAt, agreements, tasks, nextSteps }) => ({
      appointmentId,
      appointmentStartsAt,
      agreements: agreements.map(({ description }) => ({ description })),
      tasks: tasks.map(({ description }) => ({ description })),
      nextSteps,
    }));
}
