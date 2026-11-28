import { useState } from "react";
import { useQuery } from "convex/react";
import { api } from "../../../../../convex/_generated/api";
import { GENERIC_AUTH_MESSAGES } from "../../application/session/institutional-login";
import { authClient } from "../../infrastructure/auth/auth-client";

type DemoRole = "student" | "professional" | "intern" | "admin";

const ROLE_LABELS: Record<DemoRole, string> = {
  student: "Estudiante",
  professional: "Profesional",
  intern: "Practicante",
  admin: "Administrador",
};

const DEMO_SIGN_IN_ERROR = "No se pudo entrar. Revisa el código de acceso e inténtalo de nuevo.";
const DEMO_CODE_REQUIRED = "Escribe el código de acceso que te entregó el equipo.";

/**
 * Presentación: acceso de prueba para la evaluación.
 *
 * Aparece solo cuando el backend tiene `DEMO_LOGIN_ENABLED`; sin esa variable
 * la consulta responde deshabilitado y el bloque no existe. Cada botón abre la
 * sesión de la cuenta ficticia de un rol tras pedir el código de acceso
 * compartido, que el equipo entrega en persona; esa cuenta opera
 * con las mismas restricciones de acceso que una cuenta institucional.
 */
export function DemoAccessForm() {
  const demoAccess = useQuery(api.presentation.session.getDemoAccess);
  const [pendingRole, setPendingRole] = useState<DemoRole | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [code, setCode] = useState("");

  if (demoAccess === undefined || !demoAccess.enabled) return null;

  async function handleSignIn(role: DemoRole) {
    if (pendingRole !== null) return;
    if (code.trim() === "") {
      setError(DEMO_CODE_REQUIRED);
      return;
    }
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
        body: { role, code },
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
    <section className="auth-demo" aria-labelledby="auth-demo-title">
      <h2 id="auth-demo-title">Acceso de prueba</h2>
      <p>Cuentas ficticias para la evaluación, una por rol.</p>
      <label className="auth-demo__code">
        <span>Código de acceso</span>
        <input
          type="password"
          autoComplete="off"
          value={code}
          onChange={(event) => setCode(event.target.value)}
        />
      </label>
      {error ? <p role="alert">{error}</p> : null}
      <ul className="auth-demo__roles">
        {demoAccess.accounts.map((account) => (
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
    </section>
  );
}
