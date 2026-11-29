import { Link } from "@tanstack/react-router";

const ICON_PROPS = {
  "aria-hidden": true,
  focusable: false,
  className: "app-shell__footer-icon",
  viewBox: "0 0 24 24",
  fill: "none",
  stroke: "currentColor",
  strokeWidth: 1.75,
  strokeLinecap: "round",
  strokeLinejoin: "round",
} as const;

function PhoneIcon() {
  return (
    <svg {...ICON_PROPS}>
      <path d="M22 16.92v3a2 2 0 0 1-2.18 2 19.79 19.79 0 0 1-8.63-3.07 19.5 19.5 0 0 1-6-6 19.79 19.79 0 0 1-3.07-8.67A2 2 0 0 1 4.11 2h3a2 2 0 0 1 2 1.72c.127.96.362 1.903.7 2.81a2 2 0 0 1-.45 2.11L8.09 9.91a16 16 0 0 0 6 6l1.27-1.27a2 2 0 0 1 2.11-.45c.907.338 1.85.573 2.81.7A2 2 0 0 1 22 16.92z" />
    </svg>
  );
}

function MailIcon() {
  return (
    <svg {...ICON_PROPS}>
      <rect x="2" y="4" width="20" height="16" rx="2" />
      <path d="m22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7" />
    </svg>
  );
}

function LocationIcon() {
  return (
    <svg {...ICON_PROPS}>
      <path d="M20 10c0 6-8 12-8 12s-8-6-8-12a8 8 0 0 1 16 0Z" />
      <circle cx="12" cy="10" r="3" />
    </svg>
  );
}

function ClockIcon() {
  return (
    <svg {...ICON_PROPS}>
      <circle cx="12" cy="12" r="10" />
      <path d="M12 6v6l4 2" />
    </svg>
  );
}

/**
 * Pie de página institucional del portal del Estudiante (TI2-188).
 *
 * Muestra la identidad de CERETI (Universidad Católica de Temuco), sus canales
 * oficiales de contacto, ubicaciones en campus, horario general de atención y
 * el enlace al Aviso de privacidad. Solo se presenta en `area="student"`.
 */
export function StudentFooter() {
  return (
    <footer className="app-shell__footer" aria-label="Información de contacto de CERETI">
      <div className="app-shell__footer-grid">
        <section aria-labelledby="student-footer-brand">
          <h2 id="student-footer-brand" className="app-shell__footer-heading">
            CERETI · UCT
          </h2>
          <p className="app-shell__footer-text">
            Centro de Recursos Tecnológicos Inclusivos de la Universidad Católica de Temuco.
            Acompañamos a estudiantes para una vida universitaria plena y accesible.
          </p>
        </section>

        <section aria-labelledby="student-footer-contact">
          <h2 id="student-footer-contact" className="app-shell__footer-heading">
            Contacto
          </h2>
          <ul className="app-shell__footer-list">
            <li>
              <a href="tel:+56452553779" className="app-shell__footer-link">
                <PhoneIcon />
                <span>+56 45 255 3779</span>
              </a>
            </li>
            <li>
              <a href="mailto:cereti@uct.cl" className="app-shell__footer-link">
                <MailIcon />
                <span>cereti@uct.cl</span>
              </a>
            </li>
            <li className="app-shell__footer-row">
              <LocationIcon />
              <span>
                Campus San Juan Pablo II (Portal del Estudiante, piso 1) y Campus San Francisco
                (Portal TEVU, piso 1)
              </span>
            </li>
          </ul>
        </section>

        <section aria-labelledby="student-footer-hours">
          <h2 id="student-footer-hours" className="app-shell__footer-heading">
            Horario de atención
          </h2>
          <p className="app-shell__footer-row app-shell__footer-hours">
            <ClockIcon />
            <span>Lunes a viernes, 09:00 a 17:00</span>
          </p>
          <p className="app-shell__footer-note">
            Para consultas o coordinaciones de apoyo, comunícate por nuestros canales oficiales.
          </p>
          <p className="app-shell__footer-privacy-wrap">
            <Link to="/privacidad" className="app-shell__footer-privacy">
              Aviso de privacidad
            </Link>
          </p>
        </section>
      </div>
    </footer>
  );
}
