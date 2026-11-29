import { useState } from "react";
import { GENERIC_AUTH_MESSAGES } from "../../application/session/institutional-login";
import { authClient } from "../../infrastructure/auth/auth-client";

type DemoRole = "student" | "professional" | "intern" | "admin";

export type DemoAccount = { readonly role: DemoRole; readonly email: string };

const ROLE_LABELS: Record<DemoRole, string> = {
  student: "Estudiante",
  professional: "Profesional",
  intern: "Practicante",
  admin: "Administrador",
};

const DEMO_SIGN_IN_ERROR = "No se pudo entrar con la cuenta de prueba. Inténtalo de nuevo.";

/**
 * Presentación: elección de rol del acceso de prueba para la evaluación.
 *
 * Se muestra al volver de Google institucional a quien el backend habilita
 * (`DEMO_LOGIN_ENABLED` y `DEMO_ALLOWED_EMAILS`). Cada botón reemplaza la
 * sesión por la de la cuenta ficticia de un rol, que opera con las mismas
 * restricciones de acceso; «Seguir con mi cuenta» va al portal habitual.
 */
export function DemoAccessForm({
  accounts,
  onContinue,
}: {
  readonly accounts: readonly DemoAccount[];
  readonly onContinue: () => void;
}) {
  const [pendingRole, setPendingRole] = useState<DemoRole | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function handleSignIn(role: DemoRole) {
    if (pendingRole !== null) return;
    setPendingRole(role);
    setError(null);
    const fail = () => {
      setError(DEMO_SIGN_IN_ERROR);
      setPendingRole(null);
    };
    try {
      // `$fetch` resuelve `{data, error}` sin lanzar ante un rechazo. La señal
      // de sesión hace que el cliente lea la sesión recién abierta.
      const result = await authClient.$fetch("/sign-in/demo", {
        method: "POST",
        body: { role },
      });
      if (result.error) {
        fail();
        return;
      }
      authClient.$store.notify("$sessionSignal");
    } catch {
      fail();
    }
  }

  return (
    <section className="auth-card auth-demo" aria-labelledby="auth-demo-title">
      <h1 id="auth-demo-title">Acceso de prueba</h1>
      <p>Elige un rol para entrar con su cuenta ficticia, o sigue con tu cuenta.</p>
      {error ? <p role="alert">{error}</p> : null}
      <ul className="auth-demo__roles">
        {accounts.map((account) => (
          <li key={account.role}>
            <button
              type="button"
              className="auth-button auth-demo__role"
              aria-disabled={pendingRole !== null}
              aria-busy={pendingRole === account.role}
              onClick={() => void handleSignIn(account.role)}
            >
              <span>
                {pendingRole === account.role
                  ? GENERIC_AUTH_MESSAGES.loading
                  : `Entrar como ${ROLE_LABELS[account.role]}`}
              </span>
              <span className="auth-email">{account.email}</span>
            </button>
          </li>
        ))}
      </ul>
      <button
        type="button"
        className="auth-button"
        aria-disabled={pendingRole !== null}
        onClick={() => {
          if (pendingRole === null) onContinue();
        }}
      >
        Seguir con mi cuenta
      </button>
    </section>
  );
}
