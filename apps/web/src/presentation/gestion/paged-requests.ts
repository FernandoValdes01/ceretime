import type {
  RequestGeneralAvailability,
  RequestProvenanceChannel,
} from "./request-context-labels.ts";
import { useCallback, useState } from "react";
import { isRequestState, type RequestState } from "../../../../../convex/domain/index.ts";

/**
 * Filtro de «Mis tomadas» en la URL (TI2-157): `?estado=` con un estado del
 * contrato. Vive en la búsqueda de la bandeja y del detalle para que volver
 * del detalle conserve el filtro; un valor desconocido se descarta.
 */
export type RequestListSearch = { readonly estado?: RequestState };

export function toRequestListSearch(search: Record<string, unknown>): RequestListSearch {
  return typeof search.estado === "string" && isRequestState(search.estado)
    ? { estado: search.estado }
    : {};
}

/** Fila mínima que muestran las listas: coincide con ambas vistas. */
export type RequestListItem = {
  readonly _id: string;
  readonly status: string;
  readonly createdAt: number;
  /** Solo la bandeja: logística del envío y procedencia, sin textos libres. */
  readonly modalityPreference?: string;
  readonly generalAvailability?: RequestGeneralAvailability;
  readonly provenanceChannel?: RequestProvenanceChannel;
};

/** Página tal como la devuelve el Backend: claves `page`, `isDone` y cursor. */
export type RequestListPage<Item extends RequestListItem> = {
  readonly page: ReadonlyArray<Item>;
  readonly isDone: boolean;
  readonly continueCursor: string;
};

/** Tope de la ventana al volver a anclar: el Backend acota cada página a 100 filas. */
const MAX_ANCHOR_SIZE = 100;

/**
 * Paginación con lectura reactiva de todas las páginas cargadas (TI2-91).
 *
 * Guarda la lista de cursores pedidos (solo crece). Cada cursor lo suscribe
 * por separado el componente <PagedItems>: así ninguna página cargada queda
 * congelada cuando Convex empuja cambios.
 *
 * Rangos contiguos: los cursores son posiciones fijas; si el conjunto visible
 * cambia (p. ej. una toma insertada en cualquier página desplaza filas) con
 * más de una ventana cargada, las ventanas fijas dejarían huecos. Ante ese
 * cambio se vuelve a anclar a una ventana única ([null], dato fresco del servidor)
 * del tamaño de lo visible, y las ventanas actuales siguen a la vista hasta
 * que esa lectura llega (TI4-70): la bandeja no vuelve a la primera página.
 * "Cargar más" regenera cursores vigentes (y limpia la referencia para no
 * colapsar por el propio avance). La comparación cubre solo las ventanas que
 * tienen otra detrás: un cambio en la última no deja huecos y su primer
 * reporte al recargar puede ser la copia en caché del cliente. Las lecturas
 * (hasItems) se acotan siempre a los cursores vigentes, nunca a entradas
 * huérfanas de ciclos anteriores. La firma es el multiconjunto ordenado:
 * detecta cambios de pertenencia, no reordenamientos. Ajuste en render del
 * mismo componente con condición de salida, sin loops ni aviso de React.
 *
 * Cada página reporta sus IDs vía onIds desde un efecto del hijo con
 * dependencias ([cursor, page]): reportar en render dispara el aviso de React
 * ("Cannot update ... while rendering a different component", verificado en
 * consola de tests), el setState directo en efectos lo prohíbe el lint del
 * repo, y el reporte pasivo llegaría después del paint. La dep es el objeto
 * página (identidad estable por dato) y el updater funcional con guarda por
 * contenido solo re-renderiza cuando los IDs cambian de verdad.
 *
 * El registro (idsByCursor) decide el vacío (todas reportadas, sin filas y
 * sin más por cargar) y la desduplicación: los cursores son posiciones
 * fijas, así que un corrimiento por cambios concurrentes puede repetir una
 * fila en dos páginas; la posterior la omite y cada solicitud se muestra una
 * sola vez. Una fila que no cae en ninguna ventana cargada reaparece con el
 * siguiente push reactivo o al cargar más: todas siguen suscritas.
 */
export function usePagedList<Item extends RequestListItem>(
  usePage: (cursor: string | null, numItems: number) => RequestListPage<Item> | undefined,
  pageSize = 10,
) {
  const [cursors, setCursors] = useState<readonly (string | null)[]>([null]);
  // Tamaño de la primera ventana: crece al volver a anclar para cubrir lo visible.
  const [firstSize, setFirstSize] = useState(pageSize);
  // Ventana única pedida al volver a anclar; se adopta cuando llega su lectura.
  const [anchorSize, setAnchorSize] = useState<number | null>(null);
  const [idsByCursor, setIdsByCursor] = useState<
    ReadonlyMap<string, ReadonlyArray<string> | undefined>
  >(new Map());
  // Firma del conjunto visible (multiconjunto ordenado) la última vez que
  // estuvo completo. Sin baseline no hay referencia: solo se memoriza.
  const [baseline, setBaseline] = useState<string | null>(null);
  const pageSizeOf = (cursor: string | null) => (cursor === null ? firstSize : pageSize);
  const tailCursor = cursors[cursors.length - 1] ?? null;
  const firstPage = usePage(null, firstSize);
  const tailPage = usePage(tailCursor, pageSizeOf(tailCursor));
  // Sin un nuevo anclaje pendiente repite los argumentos de la primera ventana, así
  // que comparte su suscripción en vez de abrir otra.
  const anchorPage = usePage(null, anchorSize ?? firstSize);

  // undefined = suscrito pero aún cargando (distinto de vacío []): así una
  // página en vuelo no establece referencia ni declara vacío prematuro.
  const reportIds = useCallback((cursor: string | null, ids: ReadonlyArray<string> | undefined) => {
    const key = cursor ?? "first";
    setIdsByCursor((prev) => {
      const prevIds = prev.get(key);
      if (prevIds === undefined && ids === undefined) {
        return prev;
      }
      if (
        prevIds !== undefined &&
        ids !== undefined &&
        prevIds.length === ids.length &&
        prevIds.every((id, i) => id === ids[i])
      ) {
        return prev;
      }
      return new Map(prev).set(key, ids);
    });
  }, []);

  const isLoaded = (cursor: string | null) => idsByCursor.get(cursor ?? "first") !== undefined;
  const allReported = cursors.every(isLoaded);
  const hasItems = cursors.some((cursor) => (idsByCursor.get(cursor ?? "first") ?? []).length > 0);

  // Firma del conjunto visible (multiconjunto ordenado: detecta cambios de
  // pertenencia, no reordenamientos). Si cambia con más de una ventana
  // cargada, los cursores fijos ya no son contiguos: se vuelve a anclar a una ventana
  // única fresca y "Cargar más" regenera cursores vigentes. Ajuste en render
  // del mismo componente con condición de salida, sin loops ni aviso.
  // Firma de las ventanas estables (todas menos la última). La última no tiene
  // otra detrás, así que su cambio no puede abrir huecos; compararla de más
  // colapsaría al recargar una página descartada, porque el cliente puede
  // responder primero con su copia en caché y después con la página actual.
  // Firma solo sobre cursores vigentes: reportes de ciclos anteriores (claves
  // huérfanas) no cuentan como respuestas actuales.
  const stableCursors = cursors.slice(0, -1);
  const signature = stableCursors
    .flatMap((cursor) => idsByCursor.get(cursor ?? "first") ?? [])
    .sort()
    .join(",");
  if (allReported) {
    if (baseline === null) {
      setBaseline(signature);
    } else if (signature !== baseline) {
      setBaseline(signature);
      if (cursors.length > 1) {
        const visible = new Set(
          cursors.flatMap((cursor) => idsByCursor.get(cursor ?? "first") ?? []),
        ).size;
        setAnchorSize(
          Math.min(MAX_ANCHOR_SIZE, Math.max(pageSize, Math.ceil(visible / pageSize) * pageSize)),
        );
      }
    }
  }
  if (anchorSize !== null && anchorPage !== undefined) {
    setCursors([null]);
    setFirstSize(anchorSize);
    setAnchorSize(null);
  }

  return {
    cursors,
    firstPage,
    hasItems,
    allReported,
    idsByCursor,
    tailPending: tailPage === undefined,
    tailDone: tailPage?.isDone ?? false,
    reportIds,
    pageSizeOf,
    loadMore: () => {
      // Con un nuevo anclaje en vuelo, la ventana nueva se perdería al adoptarlo.
      if (tailPage === undefined || tailPage.isDone || anchorSize !== null) {
        return;
      }
      const next = tailPage.continueCursor;
      if (!next || cursors.includes(next)) {
        return;
      }
      // Invalidar IDs previos de esta ventana ANTES de cargar:
      // si la página cambió mientras estaba desmontada, los IDs antiguos
      // no deben servir de baseline al volver a llegar los datos.
      setIdsByCursor((prev) => {
        const key = next;
        if (!prev.has(key)) {
          return prev;
        }
        const nextMap = new Map(prev);
        nextMap.delete(key);
        return nextMap;
      });
      // Nueva ventana = nueva referencia: se limpia el baseline para
      // memorizarlo de nuevo al completarse el reporte, sin colapsar por el
      // propio avance. Idempotente ante doble clic (mismo resultado).
      setBaseline(null);
      setCursors([...cursors, next]);
    },
  };
}
