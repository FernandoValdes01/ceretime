/**
 * Genera las directivas `add_header` de nginx para la imagen Docker de la Web.
 *
 * Las lee de `security-headers.json`, única fuente de las cabeceras publicadas
 * que también reutiliza `vite.config.ts`; nginx no mantiene una segunda lista.
 *
 * Uso: `bun apps/web/docker/security-headers.ts > security-headers.conf`
 */
import securityHeaders from "../security-headers.json" with { type: "json" };

// nginx interpretaría `$` como variable y `"` cerraría el valor entre comillas.
const UNQUOTABLE_IN_NGINX = /["$\\\r\n]/;

const headers: Record<string, string> = securityHeaders;

if (headers["Content-Security-Policy"] === undefined) {
  throw new Error("security-headers.json no declara Content-Security-Policy");
}

const directives = Object.entries(headers).map(([key, value]) => {
  if (UNQUOTABLE_IN_NGINX.test(key) || UNQUOTABLE_IN_NGINX.test(value)) {
    throw new Error(`La cabecera ${key} tiene caracteres que nginx no admite entre comillas`);
  }
  return `add_header ${key} "${value}" always;`;
});

console.log(directives.join("\n"));
