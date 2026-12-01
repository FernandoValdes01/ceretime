import { useCallback, useEffect, useRef, useState } from "react";

type ResourceResult<T> =
  | { readonly status: "loading"; readonly data: null; readonly error: null }
  | { readonly status: "success"; readonly data: T; readonly error: null }
  | { readonly status: "error"; readonly data: null; readonly error: unknown };

interface ResourceLoad<T> {
  readonly read: () => Promise<T>;
  readonly version: number;
  readonly result: ResourceResult<T>;
}

/** El callback estable identifica el recurso. Reemplazarlo oculta y descarta la lectura anterior. */
export function useAsyncResource<T>(
  read: () => Promise<T>,
  enabled = true,
  retainOnRefreshError?: (error: unknown) => boolean,
) {
  const [{ version, background }, setRequest] = useState({ version: 0, background: false });
  const [load, setLoad] = useState<ResourceLoad<T> | null>(null);
  const requestId = useRef(0);
  const reload = useCallback(() => {
    // Invalidar de inmediato también protege una recarga anterior al próximo efecto.
    requestId.current += 1;
    setRequest((current) => ({ version: current.version + 1, background: false }));
  }, []);

  const refresh = useCallback(() => {
    if (load?.read !== read || load.version !== version) return;
    requestId.current += 1;
    setRequest((current) => ({ version: current.version + 1, background: true }));
  }, [load, read, version]);

  useEffect(() => {
    if (!enabled) return;
    let disposed = false;
    const currentRequest = ++requestId.current;
    const publish = (result: ResourceResult<T>) => {
      if (!disposed && requestId.current === currentRequest) {
        setLoad((previous) => ({
          read,
          version,
          result:
            background &&
            previous?.read === read &&
            previous.result.status === "success" &&
            result.status === "error" &&
            retainOnRefreshError?.(result.error)
              ? previous.result
              : result,
        }));
      }
    };
    try {
      Promise.resolve(read()).then(
        (data) => publish({ status: "success", data, error: null }),
        (error: unknown) => publish({ status: "error", data: null, error }),
      );
    } catch (error) {
      publish({ status: "error", data: null, error });
    }
    return () => {
      disposed = true;
    };
  }, [read, enabled, version, background, retainOnRefreshError]);

  const result: ResourceResult<T> =
    enabled && load?.read === read && (load.version === version || background)
      ? load.result
      : { status: "loading", data: null, error: null };
  return { ...result, reload, refresh };
}
