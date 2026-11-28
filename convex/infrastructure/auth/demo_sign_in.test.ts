import { memoryAdapter } from "better-auth/adapters/memory";
import { betterAuth } from "better-auth/minimal";
import { describe, expect, test } from "vitest";
import { DEMO_ACCOUNTS, DEMO_PROVIDER_ID } from "../../domain/auth/demo_access";
import { demoSignIn } from "./demo_sign_in";

/** Instancia en memoria con la entrada directa, como `convex/auth.ts`. */
const CODE = "codigo-ficticio-de-pruebas";
const OMIT = Symbol("sin código");

async function setup(enabled: boolean) {
  const auth = betterAuth({
    baseURL: "http://localhost:3000",
    secret: "secreto-ficticio-de-pruebas-con-largo-suficiente",
    database: memoryAdapter({ user: [], session: [], account: [], verification: [] }),
    plugins: [demoSignIn(enabled, CODE)],
  });
  const adapter = (await auth.$context).internalAdapter;
  const signIn = (body: object, code: unknown = CODE) =>
    auth.handler(
      new Request("http://localhost:3000/api/auth/sign-in/demo", {
        method: "POST",
        headers: { "content-type": "application/json", origin: "http://localhost:3000" },
        body: JSON.stringify(code === OMIT ? body : { ...body, code }),
      }),
    );
  return { adapter, signIn };
}

const professional = DEMO_ACCOUNTS.find((account) => account.role === "professional")!;

describe("entrada directa del acceso de prueba", () => {
  test("sin DEMO_LOGIN_ENABLED la ruta no existe", async () => {
    const { signIn } = await setup(false);
    expect((await signIn({ role: "professional" })).status).toBe(404);
  });

  test("abre la sesión de la cuenta de prueba del rol", async () => {
    const { adapter, signIn } = await setup(true);
    const user = await adapter.createUser({ email: professional.email, name: "Profesional" });
    await adapter.linkAccount({
      userId: user.id,
      providerId: DEMO_PROVIDER_ID,
      accountId: user.id,
    });

    const response = await signIn({ role: "professional" });
    expect(response.status).toBe(200);
    expect(response.headers.get("set-cookie")).toContain("session_token");
  });

  test("sin el código correcto no abre la sesión", async () => {
    const { adapter, signIn } = await setup(true);
    const user = await adapter.createUser({ email: professional.email, name: "Profesional" });
    await adapter.linkAccount({
      userId: user.id,
      providerId: DEMO_PROVIDER_ID,
      accountId: user.id,
    });

    for (const code of [OMIT, "", "codigo-errado", 42]) {
      const response = await signIn({ role: "professional" }, code);
      expect(response.status).toBe(401);
      expect(response.headers.get("set-cookie")).toBeNull();
    }
  });

  test("no abre una cuenta real con el mismo correo", async () => {
    const { adapter, signIn } = await setup(true);
    const user = await adapter.createUser({ email: professional.email, name: "Persona Real" });
    await adapter.linkAccount({ userId: user.id, providerId: "google-uct", accountId: "sub-real" });

    const response = await signIn({ role: "professional" });
    expect(response.status).toBe(401);
    expect(response.headers.get("set-cookie")).toBeNull();
  });

  test("rechaza un rol desconocido o una cuenta aún no cargada", async () => {
    const { signIn } = await setup(true);
    expect((await signIn({ role: "invitado" })).status).toBe(400);
    expect((await signIn({ role: "intern" })).status).toBe(401);
  });
});
