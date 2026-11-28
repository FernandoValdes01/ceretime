import { useState, type FormEvent } from "react";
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

const DEMO_SIGN_IN_ERROR = "No se pudo iniciar sesión. Revisa la contraseña e inténtalo de nuevo.";

/**
 * Presentación: acceso de prueba para la evaluación.
 *
 * Aparece solo cuando el backend tiene `DEMO_LOGIN_ENABLED`; sin esa variable
 * la consulta responde deshabilitado y el formulario no existe. Cada cuenta
 * ficticia entra con su rol real, así que las restricciones de acceso son las
 * mismas de una cuenta institucional. La contraseña se entrega fuera de la
 * aplicación y nunca se muestra aquí.
 */
export function DemoAccessForm() {
  const demoAccess = useQuery(api.presentation.session.getDemoAccess);
  const [selectedRole, setSelectedRole] = useState<DemoRole>("student");
  const [password, setPassword] = useState("");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (demoAccess === undefined || !demoAccess.enabled) return null;
  const accounts = demoAccess.accounts;
  const selected = accounts.find((account) => account.role === selectedRole) ?? accounts[0];
  if (selected === undefined) return null;

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (isSubmitting || selected === undefined) return;
    setIsSubmitting(true);
    setError(null);
    try {
      // El cliente resuelve `{data, error}` sin lanzar ante un rechazo.
      const result = await authClient.signIn.email({ email: selected.email, password });
      if (result?.error) {
        setError(DEMO_SIGN_IN_ERROR);
        setIsSubmitting(false);
      }
    } catch {
      setError(DEMO_SIGN_IN_ERROR);
      setIsSubmitting(false);
    }
  }

  return (
    <form className="auth-demo" aria-labelledby="auth-demo-title" onSubmit={handleSubmit}>
      <h2 id="auth-demo-title">Acceso de prueba</h2>
      <p>Cuentas ficticias para la evaluación, una por rol.</p>
      <fieldset className="auth-demo__roles">
        <legend>Rol</legend>
        {accounts.map((account) => (
          <label key={account.role} className="auth-demo__role">
            <input
              type="radio"
              name="demo-role"
              value={account.role}
              checked={account.role === selected.role}
              onChange={() => setSelectedRole(account.role)}
            />
            <span>
              {ROLE_LABELS[account.role]}
              <span className="auth-email">{account.email}</span>
            </span>
          </label>
        ))}
      </fieldset>
      <label className="auth-demo__field" htmlFor="auth-demo-password">
        Contraseña de prueba
      </label>
      <input
        id="auth-demo-password"
        className="auth-demo__input"
        type="password"
        autoComplete="current-password"
        required
        value={password}
        onChange={(event) => setPassword(event.target.value)}
      />
      {error ? <p role="alert">{error}</p> : null}
      <button
        type="submit"
        className="auth-button auth-button--primary auth-button--block"
        disabled={isSubmitting}
        aria-busy={isSubmitting}
      >
        {isSubmitting ? GENERIC_AUTH_MESSAGES.loading : `Entrar como ${ROLE_LABELS[selected.role]}`}
      </button>
    </form>
  );
}
