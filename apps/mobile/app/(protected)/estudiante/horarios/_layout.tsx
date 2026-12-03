import { Stack } from "expo-router";

import { mobileDependencies } from "../../../../src/composition/mobile-dependencies";
import { StudentAreaProvider } from "../../../../src/presentation/estudiante/student-area-provider";

export default function StudentAvailabilityLayout() {
  return (
    <StudentAreaProvider reader={mobileDependencies.studentAreaReader}>
      <Stack screenOptions={{ headerShown: false }} />
    </StudentAreaProvider>
  );
}
