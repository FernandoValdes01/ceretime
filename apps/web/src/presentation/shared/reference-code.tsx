/**
 * Código visible de una solicitud, un acompañamiento o una atención.
 *
 * Distingue registros que en una lista se ven iguales (mismo estado y misma
 * fecha). El código lo deriva el dominio compartido, así Web y Mobile muestran
 * el mismo; acá solo se presenta con letra de ancho fijo, que separa
 * caracteres parecidos al leerlo o dictarlo.
 */
export function ReferenceCode({ code }: { code: string }) {
  return <span className="font-mono font-semibold tracking-wide text-on-surface">{code}</span>;
}
