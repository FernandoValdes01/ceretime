import { Stack } from "expo-router";

import { InternAssignmentGuard } from "../../../../src/presentation/navigation/intern-assignment-guard";

export default function InternAssignmentsLayout() {
  return (
    <InternAssignmentGuard state="assigned">
      <Stack screenOptions={{ headerShown: false }}>
        <Stack.Screen name="index" options={{ headerShown: false }} />
        <Stack.Screen name="[accompanimentId]" options={{ headerShown: false }} />
      </Stack>
    </InternAssignmentGuard>
  );
}
