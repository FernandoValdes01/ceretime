import type { BetterAuthPlugin } from "better-auth";
import { APIError, createAuthEndpoint } from "better-auth/api";
import { setSessionCookie } from "better-auth/cookies";
import { DEMO_ACCOUNTS, DEMO_PROVIDER_ID, matchesDemoCode } from "../../domain/auth/demo_access";

/**
 * Entrada directa al acceso de prueba para la evaluación.
 *
 * `POST /sign-in/demo` con `{ role, code }` abre la sesión de la cuenta ficticia
 * de ese rol. Solo existe con `DEMO_LOGIN_ENABLED`: si la variable falta,
 * responde 404 como cualquier ruta inexistente. Además exige el código
 * compartido `DEMO_LOGIN_CODE`, que se entrega en persona; sin él responde 401. Solo entra a cuentas
 * marcadas como de prueba por `operations/demoAccess:load` (proveedor `demo`),
 * así que una cuenta real con el mismo correo nunca se abre por esta vía. La
 * sesión resultante es una sesión normal: la autorización sigue en el rol del
 * perfil.
 */
export function demoSignIn(enabled: boolean, code: string | undefined) {
  return {
    id: "demo-sign-in",
    endpoints: {
      signInDemo: createAuthEndpoint("/sign-in/demo", { method: "POST" }, async (ctx) => {
        if (!enabled) throw new APIError("NOT_FOUND");
        const body: unknown = ctx.body;
        const role =
          typeof body === "object" && body !== null && "role" in body ? body.role : undefined;
        const account = DEMO_ACCOUNTS.find((candidate) => candidate.role === role);
        if (account === undefined) throw new APIError("BAD_REQUEST");
        const given =
          typeof body === "object" && body !== null && "code" in body ? body.code : undefined;
        if (!matchesDemoCode(code, given)) throw new APIError("UNAUTHORIZED");

        const adapter = ctx.context.internalAdapter;
        const found = await adapter.findUserByEmail(account.email, { includeAccounts: true });
        if (
          found === null ||
          !found.accounts.some((linked) => linked.providerId === DEMO_PROVIDER_ID)
        ) {
          throw new APIError("UNAUTHORIZED");
        }
        const session = await adapter.createSession(found.user.id);
        await setSessionCookie(ctx, { session, user: found.user });
        return ctx.json({ ok: true });
      }),
    },
  } satisfies BetterAuthPlugin;
}
