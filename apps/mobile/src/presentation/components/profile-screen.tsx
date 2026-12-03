import { RoleHome } from "./role-home";

// Perfil común de los cuatro roles mientras la configuración de la cuenta no está disponible.
export function ProfileScreen() {
  return (
    <RoleHome
      title="Perfil"
      description="La configuración de tu perfil estará disponible próximamente."
    />
  );
}
