import { ConvexError } from "convex/values";
import { getFunctionName } from "convex/server";

import { api } from "../../../convex/_generated/api";
import { createConvexAdministratorAccountsAdapter } from "../src/infrastructure/convex-administrator-accounts-adapter";

function summary(id: string, extra: Record<string, unknown> = {}) {
  return {
    _id: id,
    email: "pro@uct.cl",
    fullName: "Profesional Ficticio",
    role: "professional",
    institutionalStatus: "enabled",
    accountStatus: "active",
    ...extra,
  };
}

function page<Item>(items: Item[], isDone = true, continueCursor = "") {
  return { page: items, isDone, continueCursor };
}

function setup() {
  const query = jest.fn();
  const mutation = jest.fn();
  return {
    query,
    mutation,
    adapter: createConvexAdministratorAccountsAdapter({ query, mutation } as never),
  };
}

describe("cuentas de personal sobre Convex", () => {
  test("lista el rol pedido recorriendo todas las páginas y traduce el estado revocado", async () => {
    const { query, adapter } = setup();
    query.mockImplementation(async (_fn, args: { paginationOpts: { cursor: string | null } }) =>
      args.paginationOpts.cursor === null
        ? page([summary("users:1")], false, "c1")
        : page([summary("users:2", { institutionalStatus: "disabled" })]),
    );

    const accounts = await adapter.readStaffAccounts("professional");

    expect(accounts.map(({ id, status }) => [id, status])).toEqual([
      ["users:1", "enabled"],
      ["users:2", "revoked"],
    ]);
    expect(query.mock.calls[0]?.[1]).toMatchObject({ role: "professional" });
  });

  test("el detalle junta la cuenta y su historial con los nombres que entrega el servidor", async () => {
    const { query, adapter } = setup();
    query.mockImplementation(async (fn) =>
      getFunctionName(fn) === getFunctionName(api.presentation.accounts.getAccount)
        ? summary("users:1")
        : page([
            {
              _id: "accountEnablements:1",
              role: "professional",
              enabledAt: 10,
              enabledByName: "Administradora Ficticia",
              revokedAt: 20,
              revokedByName: "Administradora Ficticia",
              revocationReason: "Término del convenio",
            },
          ]),
    );

    const detail = await adapter.readStaffAccount("users:1");

    expect(detail.account.id).toBe("users:1");
    expect(detail.history).toEqual([
      expect.objectContaining({ revocationReason: "Término del convenio", revokedAt: 20 }),
    ]);
  });

  test("un conflicto conserva el motivo que redacta el servidor y otro error no se filtra", async () => {
    const { mutation, adapter } = setup();
    mutation.mockRejectedValueOnce(
      new ConvexError({ code: "conflict", message: "No puedes revocar tu propia cuenta." }),
    );
    await expect(adapter.revokeStaffAccount("users:1")).rejects.toThrow(
      "No puedes revocar tu propia cuenta.",
    );

    mutation.mockRejectedValueOnce(
      new ConvexError({ code: "unauthorized", message: "No autorizado." }),
    );
    await expect(adapter.enableStaffAccount("users:1")).rejects.toMatchObject({
      data: { code: "unauthorized" },
    });
  });
});
