import { RoleHome } from "../components/role-home";
import { InternAccessDeniedNotice } from "./intern-access-denied-notice";

export default function InternUnassignedScreen() {
  return (
    <RoleHome
      title="Sin asignaciones"
      description="Tu cuenta de Practicante sólo puede consultar acompañamientos asignados."
    >
      <InternAccessDeniedNotice />
    </RoleHome>
  );
}
