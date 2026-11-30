import { paginationOptsValidator, paginationResultValidator } from "convex/server";
import { v } from "convex/values";
import { internalQuery } from "../_generated/server";
import { getInternalNotesUseCase } from "../application/accompaniments/queries";
import { accompanimentReadStore } from "../infrastructure/accompaniments/repository";

/**
 * Operaciones internas de lectura auditada de notas internas (TI2-176).
 *
 * Permite que la acción pública `presentation/accompaniments.getInternalNotes`
 * evalúe la autorización canónica y persista tanto accesos permitidos
 * (`allowed`) como rechazos (`denied`) antes de devolver los datos o lanzar
 * `unauthorized`.
 */

const internalNoteValidator = v.object({
  _id: v.id("followUpNotes"),
  accompanimentId: v.id("accompaniments"),
  body: v.string(),
});

export const readInternalNotes = internalQuery({
  args: {
    tokenIdentifier: v.union(v.string(), v.null()),
    accompanimentId: v.id("accompaniments"),
    paginationOpts: paginationOptsValidator,
  },
  returns: v.union(
    v.object({
      status: v.literal("ok"),
      data: paginationResultValidator(internalNoteValidator),
    }),
    v.object({ status: v.literal("denied") }),
  ),
  handler: async (ctx, args) => {
    const identity =
      args.tokenIdentifier === null
        ? null
        : { tokenIdentifier: args.tokenIdentifier, subject: "", issuer: "" };
    try {
      const page = await getInternalNotesUseCase(accompanimentReadStore(ctx), identity, {
        accompanimentId: args.accompanimentId,
        paginationOpts: args.paginationOpts,
      });
      return { status: "ok" as const, data: page };
    } catch {
      return { status: "denied" as const };
    }
  },
});
