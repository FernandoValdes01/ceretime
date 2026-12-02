import { Link } from "@tanstack/react-router";
import { AppShell } from "./app-shell.tsx";

/**
 * Portales del personal con cuenta institucional (TI2-20, TI2-103, TI2-04,
 * TI2-116, TI2-133, TI2-169, TI2-170).
 *
 * La estructura, la navegación por rol y el cierre de sesión viven en
 * `AppShell`; cada portal solo fija su área. Las vistas funcionales (bandejas,
 * agenda, administración) cuelgan de estos layouts tras el mismo guard.
 *
 * El portal de Administración enlaza cuentas de personal (TI2-169) y el editor
 * de espacios (TI2-04, escritura real TI2-169) y no enlaza acompañamientos ni
 * notas internas (coherente con la matriz TI2-5, donde el Administrador no
 * lista ni lee esos recursos). El portal del Practicante enlaza solo su
 * listado de acompañamientos asignados (TI2-116), en solo lectura; el Backend
 * decide qué acompañamientos incluye. El portal del Profesional enlaza
 * solicitudes (TI2-91), acompañamientos (TI2-165), practicantes (TI2-170),
 * agenda (TI2-115) y disponibilidad (TI2-103).
 */

export function ProfessionalLayout() {
  return <AppShell area="professional" />;
}

export function PractitionerLayout() {
  return <AppShell area="practitioner" />;
}

export function AdminLayout() {
  return <AppShell area="admin" />;
}

/**
 * El inicio enlaza las secciones que ya existen (TI4-91 y TI4-70): antes las
 * anunciaba como futuras. El orden y los nombres son los de la navegación.
 */
export function ProfessionalHome() {
  return (
    <section aria-labelledby="professional-home-title">
      <h1 id="professional-home-title">Portal del Profesional</h1>
      <ul>
        <li>
          Revisa, toma y responde las solicitudes desde{" "}
          <Link to="/profesional/solicitudes">Solicitudes</Link>.
        </li>
        <li>
          Consulta tus acompañamientos y registra su seguimiento desde{" "}
          <Link to="/profesional/acompanamientos">Acompañamientos</Link>.
        </li>
        <li>
          Habilita practicantes desde <Link to="/profesional/practicantes">Practicantes</Link>; la
          asignación se hace en el detalle de cada acompañamiento.
        </li>
        <li>
          Revisa tus atenciones desde <Link to="/profesional/agenda">Agenda</Link> y publica tus
          horarios desde <Link to="/profesional/disponibilidad">Disponibilidad</Link>.
        </li>
      </ul>
    </section>
  );
}

export function PractitionerHome() {
  return (
    <section aria-labelledby="practitioner-home-title">
      <h1 id="practitioner-home-title">Portal del Practicante</h1>
      <p>
        Consulta en solo lectura tus acompañamientos asignados, con sus atenciones y su seguimiento,
        desde <Link to="/practicante/acompanamientos">Acompañamientos</Link>. Tus novedades están en{" "}
        <Link to="/practicante/avisos">Avisos</Link>.
      </p>
    </section>
  );
}

export function AdminHome() {
  return (
    <section aria-labelledby="admin-home-title">
      <h1 id="admin-home-title">Portal de Administración</h1>
      <p>
        Gestiona las cuentas del personal desde <Link to="/administrador/cuentas">Cuentas</Link>,
        los espacios de atención desde <Link to="/administrador/espacios">Espacios</Link>, los
        indicadores agregados desde <Link to="/administrador/reportes">Reportes</Link> y la bitácora
        de eventos desde <Link to="/administrador/auditoria">Auditoría</Link>.
      </p>
    </section>
  );
}
