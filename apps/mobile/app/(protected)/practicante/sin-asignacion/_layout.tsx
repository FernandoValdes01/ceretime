import { Slot } from "expo-router";

import { InternAssignmentGuard } from "../../../../src/presentation/navigation/intern-assignment-guard";

export default function UnassignedInternLayout() {
  return (
    <InternAssignmentGuard state="unassigned">
      <Slot />
    </InternAssignmentGuard>
  );
}
