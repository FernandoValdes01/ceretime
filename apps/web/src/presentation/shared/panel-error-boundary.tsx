import { Component, type ReactNode } from "react";
import { isAuthorizationDenial } from "./authorization-denial.ts";
import { DeniedState, ErrorState } from "./view-states.tsx";

/**
 * Límite de error de una sección del personal: Gestión, Practicante,
 * Administración y Privacidad (TI4-70). Antes reutilizaban el del portal del
 * Estudiante.
 *
 * Distingue dos desenlaces sin leer el texto del error:
 * - La denegación del Backend (`unauthorized`, también la forma anterior con
 *   el texto en `error.data`) es permanente: muestra el aviso genérico, sin
 *   reintento y sin revelar si el recurso existe.
 * - Cualquier otro fallo, como una caída de red, es pasajero: muestra qué no
 *   se pudo cargar y ofrece reintentar solo esta sección.
 *
 * La habilitación de la cuenta no se deduce de aquí: la decide el perfil en
 * la guardia del área.
 */
export class PanelErrorBoundary extends Component<
  {
    children: ReactNode;
    /** Qué se estaba cargando, en minúscula: «la agenda». */
    subject: string;
    /** Variante visual de administración: caja blanca de bordes rectos. */
    tone?: "admin";
  },
  { error: { value: unknown } | null }
> {
  state: { error: { value: unknown } | null } = { error: null };

  static getDerivedStateFromError(error: unknown): { error: { value: unknown } } {
    return { error: { value: error } };
  }

  render() {
    const { error } = this.state;
    if (error === null) {
      return this.props.children;
    }
    if (isAuthorizationDenial(error.value)) {
      return <DeniedState tone={this.props.tone} />;
    }
    return (
      <ErrorState
        tone={this.props.tone}
        message={`No pudimos cargar ${this.props.subject}. Inténtalo de nuevo.`}
        onRetry={() => this.setState({ error: null })}
      />
    );
  }
}
