import { memoryAdapter } from "better-auth/adapters/memory";
import { makeSignature } from "better-auth/crypto";
import { betterAuth } from "better-auth/minimal";
import { describe, expect, test } from "vitest";
import { DEMO_ACCOUNTS, DEMO_PROVIDER_ID } from "../../domain/auth/demo_access";
import { demoSignIn } from "./demo_sign_in";

const SECRET = "secreto-ficticio-de-pruebas-con-largo-suficiente";
const OPERATOR = "operadora.demo@alu.uct.cl";

/** Instancia en memoria con la elección de rol, como `convex/auth.ts`. */
async function setup(enabled: boolean, allowedEmails: string | undefined = OPERATOR) {
  const auth = betterAuth({
    baseURL: "http://localhost:3000",
    secret: SECRET,
    database: memoryAdapter({ user: [], session: [], account: [], verification: [] }),
    plugins: [demoSignIn(enabled, allowedEmails)],
  });
  const adapter = (await auth.$context).internalAdapter;

  /** Sesión abierta con el proveedor indicado, como al volver de Google. */
  async function sessionCookie(email: string, providerId: string) {
    const user = await adapter.createUser({ email, name: "Persona del equipo" });
    await adapter.linkAccount({ userId: user.id, providerId, accountId: `sub-${user.id}` });
    const session = await adapter.createSession(user.id);
    const signature = await makeSignature(session.token, SECRET);
    return `better-auth.session_token=${encodeURIComponent(`${session.token}.${signature}`)}`;
  }

  const signIn = (body: object, cookie?: string) =>
    auth.handler(
      new Request("http://localhost:3000/api/auth/sign-in/demo", {
        method: "POST",
        headers: {
          "content-type": "application/json",
          origin: "http://localhost:3000",
          ...(cookie === undefined ? {} : { cookie }),
        },
        body: JSON.stringify(body),
      }),
    );
  return { adapter, signIn, sessionCookie };
}

const professional = DEMO_ACCOUNTS.find((account) => account.role === "professional")!;

async function loadDemoProfessional(adapter: Awaited<ReturnType<typeof setup>>["adapter"]) {
  const user = await adapter.createUser({ email: professional.email, name: "Profesional" });
  await adapter.linkAccount({ userId: user.id, providerId: DEMO_PROVIDER_ID, accountId: user.id });
}

describe("elección de rol del acceso de prueba", () => {
  test("sin DEMO_LOGIN_ENABLED la ruta no existe", async () => {
    const { signIn, sessionCookie } = await setup(false);
    const cookie = await sessionCookie(OPERATOR, "google-alu");
    expect((await signIn({ role: "professional" }, cookie)).status).toBe(404);
  });

  test("con la sesión Google de alguien de la lista abre la cuenta del rol", async () => {
    const { adapter, signIn, sessionCookie } = await setup(true);
    await loadDemoProfessional(adapter);
    const response = await signIn(
      { role: "professional" },
      await sessionCookie(OPERATOR, "google-alu"),
    );
    expect(response.status).toBe(200);
    expect(response.headers.get("set-cookie")).toContain("session_token");
  });

  test("sin sesión o fuera de la lista no abre nada", async () => {
    const { adapter, signIn, sessionCookie } = await setup(true);
    await loadDemoProfessional(adapter);
    const cookies = [undefined, await sessionCookie("otra.persona@alu.uct.cl", "google-alu")];
    for (const cookie of cookies) {
      const response = await signIn({ role: "professional" }, cookie);
      expect(response.status).toBe(401);
      expect(response.headers.get("set-cookie") ?? "").not.toContain("session_token=");
    }
  });

  test("un correo de la lista con otro proveedor no elige rol", async () => {
    const { adapter, signIn, sessionCookie } = await setup(true);
    await loadDemoProfessional(adapter);
    const response = await signIn(
      { role: "professional" },
      await sessionCookie(OPERATOR, "google-uct"),
    );
    expect(response.status).toBe(401);
    expect(response.headers.get("set-cookie") ?? "").not.toContain("session_token=");
  });

  test("con la lista vacía nadie elige rol", async () => {
    const { adapter, signIn, sessionCookie } = await setup(true, "");
    await loadDemoProfessional(adapter);
    const response = await signIn(
      { role: "professional" },
      await sessionCookie(OPERATOR, "google-alu"),
    );
    expect(response.status).toBe(401);
  });

  test("no abre una cuenta real con el mismo correo", async () => {
    const { adapter, signIn, sessionCookie } = await setup(true);
    const user = await adapter.createUser({ email: professional.email, name: "Persona Real" });
    await adapter.linkAccount({ userId: user.id, providerId: "google-uct", accountId: "sub-real" });
    const response = await signIn(
      { role: "professional" },
      await sessionCookie(OPERATOR, "google-alu"),
    );
    expect(response.status).toBe(401);
  });

  test("rechaza un rol desconocido o una cuenta aún no cargada", async () => {
    const { signIn, sessionCookie } = await setup(true);
    const cookie = await sessionCookie(OPERATOR, "google-alu");
    expect((await signIn({ role: "invitado" }, cookie)).status).toBe(400);
    expect((await signIn({ role: "intern" }, cookie)).status).toBe(401);
  });
});
