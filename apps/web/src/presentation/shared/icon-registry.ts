/**
 * Registro de íconos de la Web (TI2-177): nombres admitidos y contenido de
 * cada SVG de `src/assets/icons/`. Vive aparte de `icon.tsx` para que ese
 * módulo exporte solo el componente.
 *
 * `assets/icons/` guarda también íconos de Lucide que aún no se usan, para
 * tenerlos a mano. El patrón nombra solo los de `ICON_NAMES`, así que los
 * demás no entran al bundle; al usar uno nuevo se agrega en los dos lugares,
 * y la prueba de `icon.test.tsx` exige que coincidan.
 */

const RAW_ICONS = import.meta.glob<string>(
  "../../assets/icons/{arrow-left,arrow-right,bell-ring,building,calendar,calendar-clock,calendar-days,calendar-plus,chart-column,check,chevron-left,chevron-right,circle-check,circle-check-big,clipboard-check,clock,file-text,graduation-cap,handshake,inbox,info,layout-dashboard,list-check,map-pin,scroll-text,send,shield-check,user,user-round-cog,video}.svg",
  { query: "?raw", import: "default", eager: true },
);

/** Íconos que usa la Web; agregar uno aquí exige su archivo en `assets/icons/`. */
export const ICON_NAMES = [
  "arrow-left",
  "arrow-right",
  "bell-ring",
  "building",
  "calendar",
  "calendar-clock",
  "calendar-days",
  "calendar-plus",
  "chart-column",
  "check",
  "chevron-left",
  "chevron-right",
  "circle-check",
  "circle-check-big",
  "clipboard-check",
  "clock",
  "file-text",
  "graduation-cap",
  "handshake",
  "inbox",
  "info",
  "layout-dashboard",
  "list-check",
  "map-pin",
  "scroll-text",
  "send",
  "shield-check",
  "user",
  "user-round-cog",
  "video",
] as const;

export type IconName = (typeof ICON_NAMES)[number];

/** Contenido interior de cada SVG, sin su etiqueta `<svg>` de origen. */
export function iconBody(name: IconName): string {
  const raw = RAW_ICONS[`../../assets/icons/${name}.svg`];
  if (raw === undefined) return "";
  return raw.replace(/^[\s\S]*?<svg[^>]*>/, "").replace(/<\/svg>\s*$/, "");
}

export function hasIconFile(name: IconName): boolean {
  return iconBody(name) !== "";
}

/** Nombres de los SVG que el patrón carga en el bundle. */
export function loadedIconNames(): ReadonlyArray<string> {
  return Object.keys(RAW_ICONS).map((path) => path.replace(/^.*\/|\.svg$/g, ""));
}
