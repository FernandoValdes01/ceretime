import { mobileDependencies } from "../../../src/composition/mobile-dependencies";
import ProfessionalLayout from "../../../src/presentation/navigation/professional-layout";
import { RoleGuard } from "../../../src/presentation/navigation/role-guard";
import { ProfessionalAgendaProvider } from "../../../src/presentation/profesional/professional-agenda-provider";
import { ProfessionalReviewProvider } from "../../../src/presentation/profesional/professional-review-provider";

export default function ProfessionalRoleLayout() {
  return (
    <RoleGuard requiredRole="professional">
      <ProfessionalReviewProvider port={mobileDependencies.professionalReviewPort}>
        <ProfessionalAgendaProvider reader={mobileDependencies.professionalAgendaReader}>
          <ProfessionalLayout />
        </ProfessionalAgendaProvider>
      </ProfessionalReviewProvider>
    </RoleGuard>
  );
}
