import { Link } from "@tanstack/react-router";
import { Icon } from "../shared/icon.tsx";
import { AppShell } from "./app-shell.tsx";
import { PORTAL_NAVIGATION } from "./navigation.ts";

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
 * Inicio de Administración (TI4-91, TI4-70, TI2-177): enlaza las secciones que
 * ya existen, cada una en una tarjeta con su ícono y una frase. Destinos,
 * nombres, íconos y orden salen de `navigation.ts`. El trabajo de
 * Administración se reparte entre herramientas sin una agenda diaria, así que
 * su inicio orienta entre ellas; los inicios del Profesional y del
 * Practicante resumen su trabajo pendiente en `professional-home.tsx`.
 */

/** Qué se hace en cada sección; la clave es la ruta de la navegación. */
const SECTION_DESCRIPTIONS: Record<string, string> = {
  "/administrador/cuentas": "Gestiona las cuentas del personal.",
  "/administrador/espacios": "Administra los espacios de atención y sus condiciones de acceso.",
  "/administrador/privacidad": "Atiende las solicitudes de privacidad y su plazo.",
  "/administrador/conservacion": "Define cuánto se conservan los datos de cada categoría.",
  "/administrador/reportes": "Consulta y exporta los indicadores agregados.",
  "/administrador/auditoria": "Revisa la bitácora de eventos.",
};

const FOCUS =
  "focus-visible:outline-[3px] focus-visible:outline-offset-2 focus-visible:outline-focus-ring";

export function AdminHome() {
  const navigation = PORTAL_NAVIGATION.admin;
  const titleId = "admin-home-title";
  const sections = navigation.items.filter((item) => item.to !== navigation.brandHome);
  return (
    <section aria-labelledby={titleId} className="flex flex-col gap-6 text-left">
      <div className="flex flex-col gap-1">
        <h1 id={titleId} className="m-0">
          {navigation.title}
        </h1>
        <p className="m-0 text-on-surface-variant">Elige la sección con la que quieres trabajar.</p>
      </div>
      <ul className="m-0 grid list-none gap-4 p-0 sm:grid-cols-2 lg:grid-cols-3">
        {sections.map((item) => (
          <li
            key={item.to}
            className="relative flex h-full gap-4 rounded-xl border border-border-low bg-surface-container-lowest p-5 hover:border-outline"
          >
            <span className="flex size-12 shrink-0 items-center justify-center rounded-[0.75rem] bg-surface-container text-primary">
              <Icon name={item.icon} className="size-6" />
            </span>
            <span className="flex min-w-0 flex-col gap-1">
              {/* El enlace se nombra solo con la sección y cubre toda la
                  tarjeta con su pseudo-elemento: la frase queda fuera del
                  nombre accesible. */}
              <Link
                to={item.to}
                className={`w-fit rounded-[0.5rem] text-lg font-semibold text-primary underline underline-offset-4 after:absolute after:inset-0 after:rounded-xl after:content-[''] ${FOCUS}`}
              >
                {item.label}
              </Link>
              <span className="text-on-surface-variant">{SECTION_DESCRIPTIONS[item.to]}</span>
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
