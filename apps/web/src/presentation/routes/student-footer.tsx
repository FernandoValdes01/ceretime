import { Link } from "@tanstack/react-router";
import {
  OFFICIAL_CHANNELS,
  type EmailOfficialChannel,
  type InPersonOfficialChannel,
  type PhoneOfficialChannel,
} from "../../../../../convex/domain/index.ts";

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
 * Muestra la identidad de CERETI (Universidad Católica de Temuco) con los
 * mismos canales oficiales de `OFFICIAL_CHANNELS` que el panel «Canales
 * oficiales»: teléfono, correo, ubicación presencial y horario general, más el
 * enlace al Aviso de privacidad. Solo se presenta en `area="student"`.
 */
export function StudentFooter() {
  const phoneChannel = OFFICIAL_CHANNELS.find(
    (channel): channel is PhoneOfficialChannel => channel.kind === "phone",
  );
  const emailChannel = OFFICIAL_CHANNELS.find(
    (channel): channel is EmailOfficialChannel => channel.kind === "email",
  );
  const inPersonChannel = OFFICIAL_CHANNELS.find(
    (channel): channel is InPersonOfficialChannel => channel.kind === "inPerson",
  );
  const schedule = inPersonChannel?.hours ?? phoneChannel?.hours ?? "";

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
            {phoneChannel ? (
              <li>
                <a
                  href={`tel:${phoneChannel.phoneNumber.replace(/\s/g, "")}`}
                  className="app-shell__footer-link"
                >
                  <PhoneIcon />
                  <span>{phoneChannel.phoneNumber}</span>
                </a>
              </li>
            ) : null}
            {emailChannel ? (
              <li>
                <a href={`mailto:${emailChannel.address}`} className="app-shell__footer-link">
                  <MailIcon />
                  <span>{emailChannel.address}</span>
                </a>
              </li>
            ) : null}
            {inPersonChannel ? (
              <li className="app-shell__footer-row">
                <LocationIcon />
                <span>
                  {inPersonChannel.location.campus}, {inPersonChannel.location.building},{" "}
                  {inPersonChannel.location.floor}, {inPersonChannel.location.room}
                </span>
              </li>
            ) : null}
          </ul>
        </section>

        <section aria-labelledby="student-footer-hours">
          <h2 id="student-footer-hours" className="app-shell__footer-heading">
            Horario de atención
          </h2>
          <p className="app-shell__footer-row app-shell__footer-hours">
            <ClockIcon />
            <span>{schedule}</span>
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
