import type { PaginationOptions, PaginationResult } from "convex/server";

export const PAGE_SIZE = 50;
// Tope de seguridad: una bandeja más grande que esto indica un problema de datos, no un caso de uso.
export const MAX_PAGES = 20;
export const tooManyPagesMessage = "La consulta devolvió más páginas de las esperadas.";

/** Recorre una consulta paginada de Convex hasta el final para pantallas que muestran el conjunto completo. */
export async function readAllPages<Item>(
  readPage: (paginationOpts: PaginationOptions) => Promise<PaginationResult<Item>>,
): Promise<Item[]> {
  const items: Item[] = [];
  let cursor: string | null = null;
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const result = await readPage({ numItems: PAGE_SIZE, cursor });
    items.push(...result.page);
    if (result.isDone) return items;
    cursor = result.continueCursor;
  }
  throw new Error(tooManyPagesMessage);
}

export async function readAllKeysetPages<Item, Cursor extends string>(
  readPage: (
    limit: number,
    after: Cursor | undefined,
  ) => Promise<{
    items: readonly Item[];
    hasMore: boolean;
    lastId: Cursor | null;
  }>,
  pageSize = PAGE_SIZE,
): Promise<Item[]> {
  const items: Item[] = [];
  let after: Cursor | undefined;
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const result = await readPage(pageSize, after);
    items.push(...result.items);
    if (!result.hasMore) return items;
    if (!result.lastId || result.lastId === after) break;
    after = result.lastId;
  }
  throw new Error(tooManyPagesMessage);
}

export function readAllCursorPages<Item>(
  readPage: (
    limit: number,
    cursor: string | undefined,
  ) => Promise<{ items: readonly Item[]; hasMore: boolean; nextCursor: string | null }>,
  pageSize = PAGE_SIZE,
): Promise<Item[]> {
  return readAllKeysetPages(async (limit, after) => {
    const { items, hasMore, nextCursor } = await readPage(limit, after);
    return { items, hasMore, lastId: nextCursor };
  }, pageSize);
}
