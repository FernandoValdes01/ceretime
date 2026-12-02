/**
 * Códigos visibles de solicitudes, acompañamientos y atenciones.
 *
 * Dominio puro: Web y Mobile los derivan del identificador opaco con la misma función, así una persona puede distinguir dos registros parecidos en una lista y nombrarlos por el mismo código en cualquier cliente. No se persisten ni cambian el contrato: cada cliente ya recibe el identificador.
 *
 * Se derivan con FNV-1a de 64 bits y se escriben en base32 de Crockford, como `SOL-7KQ2-M9XD`. No contienen nombre, correo, RUT, necesidades ni fechas y no se pueden revertir al identificador. Son 40 bits: no son secretos ni prueban identidad, solo orientan a quien lee.
 */

import { fnv1a64 } from "../hashing/fnv1a";

/** Base32 de Crockford: sin I, L, O ni U, para dictarlo o copiarlo sin confundir letras. */
// cspell:ignore ABCDEFGHJKMNPQRSTVWXYZ
const CROCKFORD_BASE32_ALPHABET = "0123456789ABCDEFGHJKMNPQRSTVWXYZ";

const REFERENCE_CODE_LENGTH = 8;

/**
 * Código de `prefix` derivado de `namespace` e `id`: cada espacio de nombres produce otro recorrido, así una solicitud y su acompañamiento no comparten los mismos caracteres.
 */
export function deriveReferenceCode(prefix: string, namespace: string, id: string): string {
  const trimmed = id.trim();
  if (trimmed === "") throw new Error("El código de referencia requiere un identificador.");
  let remaining = fnv1a64(`ceretime:${namespace}:${trimmed}`);
  let encoded = "";
  for (let index = 0; index < REFERENCE_CODE_LENGTH; index += 1) {
    encoded = CROCKFORD_BASE32_ALPHABET[Number(remaining & 31n)] + encoded;
    remaining >>= 5n;
  }
  return `${prefix}-${encoded.slice(0, 4)}-${encoded.slice(4)}`;
}

/** Código visible de una solicitud, como `SOL-7KQ2-M9XD`. */
export function deriveRequestReferenceCode(requestId: string): string {
  return deriveReferenceCode("SOL", "request", requestId);
}

/** Código visible de una atención, como `ATE-7KQ2-M9XD`. */
export function deriveAppointmentReferenceCode(appointmentId: string): string {
  return deriveReferenceCode("ATE", "appointment", appointmentId);
}
