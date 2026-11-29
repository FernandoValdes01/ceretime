import { convexClient, crossDomainClient } from "@convex-dev/better-auth/client/plugins";
import { genericOAuthClient } from "better-auth/client/plugins";
import { createAuthClient } from "better-auth/react";
import { convexSiteUrl } from "../convex/convex-client";

/**
 * Infraestructura cliente: Better Auth sobre Convex (TI2-3).
 *
 * `baseURL` apunta al Site URL de Convex, donde vive `/api/auth/*`.
 * `genericOAuthClient` habilita `signIn.oauth2` para los proveedores por
 * población (TI2-131); su callback es
 * `{VITE_CONVEX_SITE_URL}/api/auth/oauth2/callback/<providerId>`.
 *
 * Con `VITE_DEMO_LOGIN=true` (acceso de prueba para la evaluación), la sesión
 * vive en `sessionStorage`: cada pestaña tiene la suya y se pueden abrir
 * cuatro roles a la vez sin que uno reemplace al otro. Sin la variable se
 * conserva `localStorage`, compartida entre pestañas.
 */
const sessionPerTab = import.meta.env.VITE_DEMO_LOGIN === "true" && typeof window !== "undefined";

export const authClient = createAuthClient({
  baseURL: convexSiteUrl || undefined,
  plugins: [
    convexClient(),
    crossDomainClient(sessionPerTab ? { storage: window.sessionStorage } : undefined),
    genericOAuthClient(),
  ],
});
