import type { AgendaPort } from "../application/agenda/agenda-port.ts";
import { createConvexAgendaAdapter } from "../infrastructure/agenda/convex-agenda-adapter.ts";
import { convexClient } from "../infrastructure/convex/convex-client.ts";

/**
 * Punto de composición de la agenda Web (TI4-70), como
 * `apps/mobile/src/composition/mobile-dependencies.ts`.
 *
 * El adaptador Convex se construye una sola vez para toda la aplicación:
 * Estudiante, Gestión y Administración leen el mismo puerto y ninguna área
 * depende de otra para obtenerlo. Sin Backend configurado, las vistas muestran
 * el error real del adaptador; los fixtures quedan solo para pruebas.
 */

let agendaPort: AgendaPort | null = null;

/** Puerto de agenda vigente. */
export function getAgendaPort(): AgendaPort {
  if (agendaPort === null) {
    agendaPort = createConvexAgendaAdapter(convexClient);
  }
  return agendaPort;
}

/** Fija el puerto en pruebas; `null` vuelve al adaptador real. */
export function setAgendaPortForTests(next: AgendaPort | null): void {
  agendaPort = next;
}
