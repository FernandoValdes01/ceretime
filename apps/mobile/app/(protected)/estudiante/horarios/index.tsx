import { createDemoStudentAvailabilityAdapter } from "../../../../src/infrastructure/demo-student-availability-adapter";
import StudentAvailabilityScreen from "../../../../src/presentation/estudiante/student-availability-screen";

// Horarios de demostración hasta «Conectar disponibilidad y confirmación de reserva», que compone el adaptador real.
const availabilityPort = createDemoStudentAvailabilityAdapter();

export default function StudentAvailability() {
  return <StudentAvailabilityScreen port={availabilityPort} />;
}
