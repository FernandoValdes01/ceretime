import type { AccompanimentStatus } from "../../domain/request-models";
import type { AppIconName } from "../components/app-icon";

export const internAccompanimentStatusMeta: Record<
  AccompanimentStatus,
  {
    readonly icon: Extract<AppIconName, "circleCheck" | "clock" | "circleX">;
    readonly tone: "success" | "warning" | "muted";
  }
> = {
  active: { tone: "success", icon: "circleCheck" },
  paused: { tone: "warning", icon: "clock" },
  closed: { tone: "muted", icon: "circleX" },
};
