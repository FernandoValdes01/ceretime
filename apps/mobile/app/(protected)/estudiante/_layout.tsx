import { RoleGuard } from "../../../src/presentation/navigation/role-guard";
import StudentLayout from "../../../src/presentation/navigation/student-layout";

export default function StudentRoleLayout() {
  return (
    <RoleGuard requiredRole="estudiante">
      <StudentLayout />
    </RoleGuard>
  );
}
