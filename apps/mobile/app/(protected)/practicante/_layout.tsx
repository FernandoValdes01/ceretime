import InternLayout from "../../../src/presentation/navigation/intern-layout";
import { RoleGuard } from "../../../src/presentation/navigation/role-guard";

export default function InternRoleLayout() {
  return (
    <RoleGuard requiredRole="practicante">
      <InternLayout />
    </RoleGuard>
  );
}
