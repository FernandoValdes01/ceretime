import type { BetterAuthPlugin } from "better-auth";
import { APIError, createAuthEndpoint, sessionMiddleware } from "better-auth/api";
import { setSessionCookie } from "better-auth/cookies";
import { DEMO_ACCOUNTS, DEMO_PROVIDER_ID, isDemoOperator } from "../../domain/auth/demo_access";
import { GOOGLE_PROVIDER_ID_BY_POPULATION } from "../../domain/auth/institutional_domain";

const GOOGLE_ALU_PROVIDER_ID = GOOGLE_PROVIDER_ID_BY_POPULATION.estudiante;

/**
 * Elección de rol del acceso de prueba para la evaluación.
 *
 * `POST /sign-in/demo` con `{ role }` reemplaza la sesión actual por la de la
 * cuenta ficticia de ese rol. Solo existe con `DEMO_LOGIN_ENABLED`: si la
 * variable falta, responde 404 como cualquier ruta inexistente. Exige una
 * sesión abierta con Google institucional `google-alu` cuyo correo esté en
 * `DEMO_ALLOWED_EMAILS`; si no, responde 401. Solo entra a cuentas marcadas
 * como de prueba por `operations/demoAccess:load` (proveedor `demo`), así que
 * una cuenta real con el mismo correo nunca se abre por esta vía. La cuenta
 * personal no cambia de rol.
 */
export function demoSignIn(enabled: boolean, allowedEmails: string | undefined) {
  return {
    id: "demo-sign-in",
    endpoints: {
      signInDemo: createAuthEndpoint(
        "/sign-in/demo",
        { method: "POST", use: [sessionMiddleware] },
        async (ctx) => {
          if (!enabled) throw new APIError("NOT_FOUND");
          const body: unknown = ctx.body;
          const role =
            typeof body === "object" && body !== null && "role" in body ? body.role : undefined;
          const account = DEMO_ACCOUNTS.find((candidate) => candidate.role === role);
          if (account === undefined) throw new APIError("BAD_REQUEST");

          const adapter = ctx.context.internalAdapter;
          const operator = ctx.context.session.user;
          const operatorAccounts = await adapter.findAccounts(operator.id);
          if (
            !isDemoOperator(allowedEmails, operator.email) ||
            !operatorAccounts.some((linked) => linked.providerId === GOOGLE_ALU_PROVIDER_ID)
          ) {
            throw new APIError("UNAUTHORIZED");
          }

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
        },
      ),
    },
  } satisfies BetterAuthPlugin;
}
