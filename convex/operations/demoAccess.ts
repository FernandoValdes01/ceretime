import { v } from "convex/values";
import { internal } from "../_generated/api";
import type { Id } from "../_generated/dataModel";
import { env, internalAction, internalMutation, type MutationCtx } from "../_generated/server";
import { assignAccompaniment } from "../application/accompaniments/commands";
import { acceptRequest, registerRequest, takeRequest } from "../application/requests/commands";
import { createAuth } from "../auth";
import {
  DEMO_ACCOUNTS,
  DEMO_PROVIDER_ID,
  isDemoLoginEnabled,
  type DemoAccount,
} from "../domain/auth/demo_access";
import type { ApiResult } from "../domain/errors/api_error";
import type { Role } from "../domain/identity/roles";
import { ACCESS_NEED_OPTIONS } from "../domain/requests/request";
import {
  accompanimentAssignmentStore,
  accompanimentNeedsAtDateReader,
  accompanimentOpener,
  findProfileByTokenIdentifier,
  saveVersionedAccessNeeds,
} from "../infrastructure/accompaniments/repository";
import { findUserByEmail } from "../infrastructure/accounts/repository";
import { internalNotificationEventRecorder } from "../infrastructure/notifications/repository";
import {
  activeProfessionalReader,
  activeStudentReader,
  requestStore,
} from "../infrastructure/requests/repository";
import { roleUnion } from "../infrastructure/validators";
import { seedInternFollowUpHistory, seedShowcase } from "./demoShowcase";
import { fictitiousRequestSubmission } from "./fictitiousSubmission";

/**
 * Acceso de prueba para la evaluación.
 *
 * `load` deja listas las cuatro cuentas de `DEMO_ACCOUNTS`, marcadas para la
 * entrada directa por rol, los datos ficticios mínimos para que cada rol
 * complete su recorrido y la muestra de `demoShowcase`, con estados distintos
 * en cada vista. Se ejecuta a mano con
 * `bunx convex run operations/demoAccess:load` y es idempotente: volver a
 * ejecutarla rehabilita los perfiles sin duplicar datos. Exige
 * `DEMO_LOGIN_ENABLED === "true"`. `disable` deshabilita los perfiles al
 * terminar, para que una sesión ya abierta tampoco siga operando. El
 * procedimiento completo vive en `docs/operaciones/acceso-de-prueba.md`.
 */

function enabledOrThrow(): void {
  if (!isDemoLoginEnabled(env.DEMO_LOGIN_ENABLED)) {
    throw new Error("El acceso de prueba no está habilitado en este entorno");
  }
}

/**
 * Proveedores que solo esta carga pudo vincular: la marca `demo` y la
 * contraseña de su primera versión, porque el proyecto nunca abrió el registro
 * con contraseña.
 */
function isDemoOwned(providerId: string): boolean {
  return providerId === DEMO_PROVIDER_ID || providerId === "credential";
}

function accountOf(role: Role): DemoAccount {
  const account = DEMO_ACCOUNTS.find((candidate) => candidate.role === role);
  if (account === undefined) throw new Error(`No hay cuenta de prueba para el rol ${role}`);
  return account;
}

export const load = internalAction({
  args: {},
  returns: v.object({
    accounts: v.number(),
    datasetLoaded: v.boolean(),
    showcaseLoaded: v.boolean(),
    internHistoryLoaded: v.boolean(),
  }),
  handler: async (
    ctx,
  ): Promise<{
    accounts: number;
    datasetLoaded: boolean;
    showcaseLoaded: boolean;
    internHistoryLoaded: boolean;
  }> => {
    enabledOrThrow();
    const adapter = (await createAuth(ctx).$context).internalAdapter;

    const accounts: { role: Role; tokenIdentifier: string }[] = [];
    for (const account of DEMO_ACCOUNTS) {
      const found = await adapter.findUserByEmail(account.email, { includeAccounts: true });
      let userId: string;
      if (found === null) {
        const user = await adapter.createUser({
          email: account.email,
          name: account.fullName,
          emailVerified: true,
        });
        userId = user.id;
      } else {
        // Solo se reutiliza una cuenta que ya era de prueba: una cuenta real
        // con ese correo (por ejemplo, de Google) nunca queda abierta por la
        // entrada directa.
        if (!found.accounts.every((linked) => isDemoOwned(linked.providerId))) {
          throw new Error(
            `El correo ${account.email} ya pertenece a una cuenta que no es de prueba`,
          );
        }
        userId = found.user.id;
      }
      if (!found?.accounts.some((linked) => linked.providerId === DEMO_PROVIDER_ID)) {
        await adapter.linkAccount({ userId, providerId: DEMO_PROVIDER_ID, accountId: userId });
      }
      // Misma forma que `ctx.auth.getUserIdentity().tokenIdentifier`: emisor
      // (Site URL de Convex) y sujeto (id del usuario de Better Auth).
      accounts.push({ role: account.role, tokenIdentifier: `${env.CONVEX_SITE_URL}|${userId}` });
    }

    const loaded: {
      datasetLoaded: boolean;
      showcaseLoaded: boolean;
      internHistoryLoaded: boolean;
    } = await ctx.runMutation(internal.operations.demoAccess.seed, { accounts });
    return { accounts: accounts.length, ...loaded };
  },
});

/** Perfil habilitado y vigente para cada cuenta de prueba. */
async function ensureDemoProfile(
  ctx: MutationCtx,
  role: Role,
  tokenIdentifier: string,
): Promise<Id<"users">> {
  const { email, fullName } = accountOf(role);
  const profile = {
    role,
    fullName,
    institutionalStatus: "enabled" as const,
    accountStatus: "active" as const,
  };
  // Si alguien entró antes de la carga, `ensureMyProfile` ya creó un perfil
  // pendiente con esta identidad: se corrige en vez de duplicarlo.
  const existing = await findProfileByTokenIdentifier(ctx, tokenIdentifier);
  if (existing !== null) {
    await ctx.db.patch(existing._id, profile);
    return existing._id;
  }
  if ((await findUserByEmail(ctx, email)) !== null) {
    throw new Error(`Ya existe un perfil con el correo ${email} y otra identidad`);
  }
  return await ctx.db.insert("users", {
    ...profile,
    email,
    tokenIdentifier,
    enabledAt: Date.now(),
  });
}

/** La carga usa casos de uso que devuelven sus rechazos: aquí son un dataset roto. */
function registered<T>(result: ApiResult<T>): T {
  if (result.status === "error") throw new Error(result.error.message);
  return result.data;
}

// Estudiantes de apoyo sin acceso: el emisor inventado no coincide con ningún
// inicio de sesión. Dan contenido a las bandejas sin ocupar la cuenta de
// prueba del Estudiante, que hace su recorrido desde cero.
const SUPPORT_ISSUER = "demo-ficticio";
const SUPPORT_STUDENTS = {
  received: { email: "demo.apoyo1@alu.uct.cl", fullName: "Estudiante de Apoyo Uno" },
  accepted: { email: "demo.apoyo2@alu.uct.cl", fullName: "Estudiante de Apoyo Dos" },
} as const;

function supportTokenOf(key: keyof typeof SUPPORT_STUDENTS): string {
  return `${SUPPORT_ISSUER}|${key}`;
}

function needLabel(id: string): string {
  const option = ACCESS_NEED_OPTIONS.find((candidate) => candidate.id === id);
  if (option === undefined) throw new Error(`No existe la necesidad de acceso ${id}`);
  return option.label;
}

// La compatibilidad compara cada línea de las necesidades con cada línea de las
// condiciones de la sala, tal cual, y en línea no hay apoyos declarados: solo
// los cupos presenciales de la «Sala de Prueba» pueden ser compatibles. Por eso
// la sala declara etiquetas del catálogo que elige el Estudiante, y cada
// solicitud de apoyo pide una de ellas.
const DEMO_SPACE = {
  campus: "San Francisco",
  building: "Demo",
  floor: "1",
  room: "Sala de Prueba",
} as const;
const DEMO_SPACE_CONDITIONS = [
  "physically-accessible-room",
  "reduced-stimulation",
  "extended-communication-time",
  "written-communication",
]
  .map(needLabel)
  .join("\n");
const SUPPORT_NEEDS = {
  received: needLabel("written-communication"),
  accepted: needLabel("extended-communication-time"),
} as const satisfies Record<keyof typeof SUPPORT_STUDENTS, string>;

async function findDemoSpace(ctx: MutationCtx) {
  return await ctx.db
    .query("spaces")
    .withIndex("by_campus_and_building_and_floor_and_room", (q) =>
      q
        .eq("campus", DEMO_SPACE.campus)
        .eq("building", DEMO_SPACE.building)
        .eq("floor", DEMO_SPACE.floor)
        .eq("room", DEMO_SPACE.room),
    )
    .unique();
}

/**
 * Corrige los datos de una carga anterior, cuyas necesidades no coincidían con
 * la sala y dejaban sin cupos al acompañamiento de apoyo. Solo toca la
 * «Sala de Prueba» y las filas de los estudiantes de apoyo; si ya coinciden,
 * no escribe nada.
 */
async function alignDemoNeeds(ctx: MutationCtx, professionalId: Id<"users">): Promise<void> {
  const space = await findDemoSpace(ctx);
  if (space !== null && space.accessConditions !== DEMO_SPACE_CONDITIONS) {
    await ctx.db.patch(space._id, { accessConditions: DEMO_SPACE_CONDITIONS });
  }
  for (const key of ["received", "accepted"] as const) {
    const student = await findUserByEmail(ctx, SUPPORT_STUDENTS[key].email);
    if (student === null) continue;
    const accessNeeds = SUPPORT_NEEDS[key];
    const requests = await ctx.db
      .query("requests")
      .withIndex("by_student", (q) => q.eq("studentId", student._id))
      .take(10);
    const accompaniments = await ctx.db
      .query("accompaniments")
      .withIndex("by_student", (q) => q.eq("studentId", student._id))
      .take(10);
    for (const row of requests) {
      if (row.accessNeeds !== accessNeeds) await ctx.db.patch(row._id, { accessNeeds });
    }
    // Por el historial de necesidades, como una edición normal: la agenda evalúa
    // cada atención con la versión vigente a su fecha, no con esta copia.
    const now = Date.now();
    for (const row of accompaniments) {
      const current = await accompanimentNeedsAtDateReader(ctx).findNeedsAt(row._id, now);
      const currentText = current?.needs.map((need) => need.label).join("\n");
      if (row.accessNeeds === accessNeeds && currentText === accessNeeds) continue;
      await saveVersionedAccessNeeds(ctx, row._id, accessNeeds, professionalId, now);
    }
  }
}

/**
 * Agenda y solicitudes de la demo, una sola vez por deployment: si la
 * Profesional de prueba ya tiene bloques, no escribe nada.
 */
async function seedDataset(
  ctx: MutationCtx,
  ids: { professionalId: Id<"users">; internId: Id<"users"> },
  professionalToken: string,
): Promise<boolean> {
  const existingBlock = await ctx.db
    .query("availabilityBlocks")
    .withIndex("by_professionalId", (q) => q.eq("professionalId", ids.professionalId))
    .first();
  if (existingBlock !== null) return false;

  const spaceId = await ctx.db.insert("spaces", {
    ...DEMO_SPACE,
    accessConditions: DEMO_SPACE_CONDITIONS,
    accessInstructions: "Entrada principal del primer piso.",
    isActive: true,
  });

  // Lunes a viernes: en línea de 09:00 a 12:00 y presencial de 14:00 a 17:00,
  // en minutos civiles de la zona de la agenda. Al ser recurrentes, siempre
  // hay cupos futuros para reservar durante la evaluación.
  for (const weekday of [1, 2, 3, 4, 5]) {
    await ctx.db.insert("availabilityBlocks", {
      professionalId: ids.professionalId,
      weekday,
      startMinute: 540,
      endMinute: 720,
      slotMinutes: 60,
      modality: "online",
      isActive: true,
    });
    await ctx.db.insert("availabilityBlocks", {
      professionalId: ids.professionalId,
      weekday,
      startMinute: 840,
      endMinute: 1020,
      slotMinutes: 60,
      modality: "inPerson",
      spaceId,
      isActive: true,
    });
  }

  for (const key of ["received", "accepted"] as const) {
    if ((await findUserByEmail(ctx, SUPPORT_STUDENTS[key].email)) !== null) continue;
    await ctx.db.insert("users", {
      ...SUPPORT_STUDENTS[key],
      role: "student",
      institutionalStatus: "enabled",
      accountStatus: "active",
      tokenIdentifier: supportTokenOf(key),
    });
  }

  const register = async (key: keyof typeof SUPPORT_STUDENTS) =>
    registered(
      await registerRequest(
        {
          students: activeStudentReader(ctx),
          requests: requestStore(ctx),
          notifications: internalNotificationEventRecorder(ctx),
          now: Date.now,
        },
        {
          tokenIdentifier: supportTokenOf(key),
          submission: fictitiousRequestSubmission(SUPPORT_NEEDS[key]),
        },
      ),
    );
  const asProfessional = {
    professionals: activeProfessionalReader(ctx),
    requests: requestStore(ctx),
    accompaniments: accompanimentOpener(ctx),
    notifications: internalNotificationEventRecorder(ctx),
    now: Date.now,
  };

  // Una solicitud recibida que la Profesional puede tomar en vivo.
  await register("received");

  // Un acompañamiento ya aceptado y asignado al Practicante de prueba.
  const accepted = await register("accepted");
  registered(
    await takeRequest(asProfessional, {
      tokenIdentifier: professionalToken,
      requestId: accepted._id,
    }),
  );
  const accompaniment = registered(
    await acceptRequest(asProfessional, {
      tokenIdentifier: professionalToken,
      requestId: accepted._id,
      objective: "Coordinar el tiempo adicional en las evaluaciones del semestre.",
    }),
  );
  const professionalIdentity = {
    issuer: env.CONVEX_SITE_URL,
    subject: professionalToken.slice(professionalToken.indexOf("|") + 1),
    tokenIdentifier: professionalToken,
  };
  const granted = await assignAccompaniment(
    accompanimentAssignmentStore(ctx),
    professionalIdentity,
    {
      accompanimentId: accompaniment._id,
      userId: ids.internId,
      assignedRole: "intern",
    },
  );
  if (granted.status === "error") throw new Error(granted.error.message);
  return true;
}

const seedResultValidator = v.object({
  datasetLoaded: v.boolean(),
  showcaseLoaded: v.boolean(),
  internHistoryLoaded: v.boolean(),
});

export const seed = internalMutation({
  args: { accounts: v.array(v.object({ role: roleUnion, tokenIdentifier: v.string() })) },
  returns: seedResultValidator,
  handler: async (ctx, args) => {
    enabledOrThrow();
    const ids = new Map<Role, Id<"users">>();
    const tokens = new Map<Role, string>();
    for (const { role, tokenIdentifier } of args.accounts) {
      ids.set(role, await ensureDemoProfile(ctx, role, tokenIdentifier));
      tokens.set(role, tokenIdentifier);
    }
    const professionalId = ids.get("professional");
    const internId = ids.get("intern");
    const professionalToken = tokens.get("professional");
    const studentToken = tokens.get("student");
    const adminToken = tokens.get("admin");
    if (
      professionalId === undefined ||
      internId === undefined ||
      professionalToken === undefined ||
      studentToken === undefined ||
      adminToken === undefined
    ) {
      throw new Error("Faltan cuentas de prueba: se esperan las de los cuatro roles");
    }
    const datasetLoaded = await seedDataset(ctx, { professionalId, internId }, professionalToken);
    await alignDemoNeeds(ctx, professionalId);
    const space = await findDemoSpace(ctx);
    if (space === null) throw new Error("Falta la «Sala de Prueba» de la carga base");
    const showcaseLoaded = await seedShowcase(ctx, {
      tokens: { student: studentToken, professional: professionalToken, admin: adminToken },
      professionalId,
      internId,
      spaceId: space._id,
      needs: {
        writtenCommunication: needLabel("written-communication"),
        extendedTime: needLabel("extended-communication-time"),
        accessibleRoom: needLabel("physically-accessible-room"),
        reducedStimulation: needLabel("reduced-stimulation"),
      },
      support: {
        issuer: SUPPORT_ISSUER,
        receivedToken: supportTokenOf("received"),
        acceptedStudentEmail: SUPPORT_STUDENTS.accepted.email,
      },
      reportHistory: env.TEST_SEEDS_ENABLED === "true",
    });
    const internHistoryLoaded = await seedInternFollowUpHistory(ctx, {
      professionalToken,
      professionalId,
      spaceId: space._id,
      supportStudentEmail: SUPPORT_STUDENTS.accepted.email,
    });
    return { datasetLoaded, showcaseLoaded, internHistoryLoaded };
  },
});

/**
 * Cierra el acceso de prueba: deshabilita los perfiles de las cuatro cuentas.
 * Retirar `DEMO_LOGIN_ENABLED` impide entradas nuevas, pero una sesión ya
 * abierta sigue vigente hasta expirar; con el perfil deshabilitado, el backend
 * la trata como no autenticada. Funciona con o sin la variable y una nueva
 * carga vuelve a habilitarlos.
 */
export const disable = internalMutation({
  args: {},
  returns: v.number(),
  handler: async (ctx) => {
    let disabled = 0;
    for (const { email } of DEMO_ACCOUNTS) {
      const profile = await findUserByEmail(ctx, email);
      if (profile === null || profile.institutionalStatus === "disabled") continue;
      await ctx.db.patch(profile._id, { institutionalStatus: "disabled" });
      disabled += 1;
    }
    return disabled;
  },
});
