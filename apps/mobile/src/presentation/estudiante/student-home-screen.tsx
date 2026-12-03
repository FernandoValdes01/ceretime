import { router } from "expo-router";

import { AccessDeniedNotice } from "../components/role-home";
import { StudentAction, StudentScreen } from "./student-screen";
import { StudentText } from "./student-text";
import { useNavigationSession } from "../navigation/session";

// Inicio del Estudiante con accesos a nueva solicitud y a sus solicitudes.
export default function StudentHomeScreen() {
  const { accessDeniedRole, dismissAccessDenied, status } = useNavigationSession();
  const isSigningOut = status === "loading";

  return (
    <StudentScreen
      title="Inicio de Estudiante"
      description="Cuéntanos qué apoyo necesitas para participar en la vida universitaria."
    >
      {accessDeniedRole ? (
        <AccessDeniedNotice role={accessDeniedRole} onDismiss={dismissAccessDenied} />
      ) : null}
      <StudentAction
        label="Nueva solicitud"
        description="Cuéntanos qué acompañamiento necesitas"
        onPress={() => router.push("/estudiante/nueva-solicitud")}
        disabled={isSigningOut}
      />
      <StudentAction
        label="Mis solicitudes"
        description="Consulta tus solicitudes enviadas"
        onPress={() => router.push("/estudiante/solicitudes")}
        disabled={isSigningOut}
        secondary
      />
      {isSigningOut ? (
        <StudentText
          accessibilityLabel="Cerrando sesión"
          accessibilityLiveRegion="polite"
          accessibilityRole="progressbar"
          accessibilityState={{ busy: true }}
          className="text-center text-base text-student-primary"
        >
          Cerrando sesión…
        </StudentText>
      ) : null}
    </StudentScreen>
  );
}
