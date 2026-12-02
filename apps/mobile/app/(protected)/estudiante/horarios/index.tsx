import { useLocalSearchParams } from "expo-router";
import { mobileDependencies } from "../../../../src/composition/mobile-dependencies";
import StudentAvailabilityScreen from "../../../../src/presentation/estudiante/student-availability-screen";

export default function StudentAvailability() {
  const { accompanimentId } = useLocalSearchParams<{ accompanimentId?: string }>();
  return (
    <StudentAvailabilityScreen
      port={mobileDependencies.studentAvailabilityPort}
      accompanimentId={accompanimentId}
      refreshWhenFocused
    />
  );
}
