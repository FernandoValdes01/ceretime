import type { AuthPort } from "../application/auth-port";
import {
  createAuthTokenSupplier,
  createConvexAuthAdapter,
} from "../infrastructure/convex-authentication";
import { createInstitutionalAuthClient } from "../infrastructure/institutional-auth-client";
import { createMobileConvexClient, type MobileConvexClient } from "../infrastructure/convex-client";
import {
  createDemoAuthAdapter,
  demoAuthCredentials,
  unassignedInternCredentials,
} from "../infrastructure/demo-auth-adapter";
import { createDemoAdministratorAccountsAdapter } from "../infrastructure/demo-administrator-accounts-adapter";
import { createDemoProfessionalAgendaReader } from "../infrastructure/demo-professional-agenda-reader";
import { createDemoProfessionalAccompanimentReader } from "../infrastructure/demo-professional-accompaniment-reader";
import { createDemoProfessionalAccompanimentStore } from "../infrastructure/demo-professional-accompaniment-data";
import { createDemoProfessionalReviewAdapter } from "../infrastructure/demo-professional-review-adapter";
import { createDemoInternAccompanimentReader } from "../infrastructure/demo-intern-accompaniment-reader";
import { createLocalAccessibilityPreferencesAdapter } from "../infrastructure/local-accessibility-preferences-adapter";
import { createNativeSpeechAdapter } from "../infrastructure/native-speech-adapter";
import { createNativeSpeechRecognitionAdapter } from "../infrastructure/native-speech-recognition-adapter";
import { createDemoStudentAreaReader } from "../infrastructure/demo-student-area-reader";
import { createDemoStudentRequestSubmitter } from "../infrastructure/demo-student-request-submitter";
import { createDemoStudentAreaStore } from "../infrastructure/demo-student-area-store";
import { api } from "../../../../convex/_generated/api";
import type { StudentAreaReader } from "../application/student-area-port";
import { createConvexAdministratorAccountsAdapter } from "../infrastructure/convex-administrator-accounts-adapter";
import {
  createConvexStudentAreaReader,
  subscribeToStudentAreaChanges,
} from "../infrastructure/convex-student-area-reader";
import { createConvexStudentRequestSubmitter } from "../infrastructure/convex-student-request-submitter";
import { createConvexProfessionalReviewAdapter } from "../infrastructure/convex-professional-review-adapter";
import { createConvexProfessionalAccompanimentReader } from "../infrastructure/convex-professional-accompaniment-reader";
import { createConvexPractitionerAccompanimentReader } from "../infrastructure/convex-practitioner-accompaniment-reader";

type DemoReadMode = "success" | "empty" | "error";

// Las variables EXPO_PUBLIC_* permiten forzar estados vacíos, errores o demoras para probar la interfaz.
function readDemoMode(value: string | undefined): DemoReadMode {
  return value === "empty" || value === "error" ? value : "success";
}

function readDelayMs(value: string | undefined): number {
  const delay = Number.parseInt(value ?? "0", 10);
  return Number.isFinite(delay) && delay > 0 ? delay : 0;
}

// Las claves públicas conservan «PRACTITIONER» para no romper los .env existentes.
const internDemoMode = process.env.EXPO_PUBLIC_PRACTITIONER_ACCOMPANIMENT_MODE;
const internDemoDelay = process.env.EXPO_PUBLIC_PRACTITIONER_ACCOMPANIMENT_DELAY_MS;

// Crea los adaptadores con datos de demostración; `resetDemo` los vuelve a crear para reiniciar el estado.
export function createDemoDataDependencies() {
  const demoStudentAreaStore = createDemoStudentAreaStore();
  const professionalAccompanimentStore = createDemoProfessionalAccompanimentStore();
  return {
    studentAreaReader: createDemoStudentAreaReader({
      delayMs: readDelayMs(process.env.EXPO_PUBLIC_STUDENT_AREA_DELAY_MS),
      mode: readDemoMode(process.env.EXPO_PUBLIC_STUDENT_AREA_DEMO_MODE),
      store: demoStudentAreaStore,
    }),
    studentRequestSubmitter: createDemoStudentRequestSubmitter({
      failureMode:
        process.env.EXPO_PUBLIC_STUDENT_REQUEST_DEMO_MODE === "fail-once" ? "once" : "never",
      store: demoStudentAreaStore,
    }),
    administratorAccountsPort: createDemoAdministratorAccountsAdapter(),
    professionalAgendaReader: createDemoProfessionalAgendaReader(),
    professionalAccompanimentReader: createDemoProfessionalAccompanimentReader({
      delayMs: readDelayMs(process.env.EXPO_PUBLIC_PROFESSIONAL_ACCOMPANIMENT_DELAY_MS),
      mode: readDemoMode(process.env.EXPO_PUBLIC_PROFESSIONAL_ACCOMPANIMENT_MODE),
      store: professionalAccompanimentStore,
    }),
    professionalReviewPort: createDemoProfessionalReviewAdapter({
      accompanimentStore: professionalAccompanimentStore,
      studentStore: demoStudentAreaStore,
    }),
    internAccompanimentReader: createDemoInternAccompanimentReader({
      delayMs: readDelayMs(internDemoDelay),
      mode: readDemoMode(internDemoMode),
    }),
  };
}

// Con el Site URL de Convex configurado el ingreso es el institucional real; sin él, la demostración local.
const convexSiteUrl = process.env.EXPO_PUBLIC_CONVEX_SITE_URL?.trim();
export const authMode: "institutional" | "demo" = convexSiteUrl ? "institutional" : "demo";

let institutionalAuth:
  | {
      readonly authClient: ReturnType<typeof createInstitutionalAuthClient>;
      readonly tokens: ReturnType<typeof createAuthTokenSupplier>;
    }
  | undefined;

// El cliente de Better Auth y su proveedor de tokens se comparten con el transporte de Convex.
function getInstitutionalAuth() {
  if (!convexSiteUrl) throw new Error("Configura EXPO_PUBLIC_CONVEX_SITE_URL.");
  if (!institutionalAuth) {
    const authClient = createInstitutionalAuthClient(convexSiteUrl);
    institutionalAuth = { authClient, tokens: createAuthTokenSupplier(authClient) };
  }
  return institutionalAuth;
}

// Con ingreso institucional solo se crean adaptadores reales; la demostración local queda para la
// agenda del profesional, que aún no tiene operación pública en Convex.
function createDataDependencies(): DataDependencies {
  if (authMode === "demo") return createDemoDataDependencies();
  const client = lazyConvexClient();
  return {
    studentAreaReader: createSessionStudentAreaReader(client),
    studentRequestSubmitter: createConvexStudentRequestSubmitter({ client }),
    administratorAccountsPort: createConvexAdministratorAccountsAdapter(client),
    professionalAgendaReader: createDemoProfessionalAgendaReader(),
    professionalAccompanimentReader: createConvexProfessionalAccompanimentReader(client),
    professionalReviewPort: createConvexProfessionalReviewAdapter(client),
    internAccompanimentReader: createConvexPractitionerAccompanimentReader(client),
  };
}

// El servidor entrega el nombre y el correo de la sesión; el lector estudiantil solo los usa para
// rotular. La identidad se pide en cada lectura, así que una cuenta nueva nunca ve la de otra.
function createSessionStudentAreaReader(
  client: Pick<MobileConvexClient, "query">,
): StudentAreaReader {
  return {
    async readStudentArea() {
      const { session, role } = await client.query(api.presentation.session.getSessionWithRole, {});
      if (session.status !== "authenticated" || role.status !== "authenticated") {
        throw Object.assign(new Error("No autorizado"), { code: "unauthorized" });
      }
      const student = { id: role.email, displayName: session.name, email: role.email };
      return createConvexStudentAreaReader({ client, student }).readStudentArea();
    },
    subscribe: subscribeToStudentAreaChanges,
  };
}

// El transporte se crea en la primera llamada: una URL ausente falla al consultar, no al abrir la app.
function lazyConvexClient(): Pick<MobileConvexClient, "query" | "mutation"> {
  return {
    query: (query, args) => getMobileConvexClient().query(query, args),
    mutation: (mutation, args) => getMobileConvexClient().mutation(mutation, args),
  };
}

function createAuthPort(): AuthPort {
  if (authMode === "demo") return createDemoAuthAdapter();
  const { authClient, tokens } = getInstitutionalAuth();
  return createConvexAuthAdapter({ authClient, convexClient: lazyConvexClient(), tokens });
}

// Punto único donde la app elige las implementaciones de cada puerto. Con ingreso institucional (hay
// Site URL) los datos salen de Convex, salvo la agenda del profesional, que sigue siendo demostración
// local. Sin él, todo es demostración local. Preferencias (AsyncStorage) y voz (módulos nativos) no
// dependen del modo; conectar la agenda se hace aquí.
export const mobileDependencies = {
  ...createDataDependencies(),
  accessibilityPreferencesPort: createLocalAccessibilityPreferencesAdapter(),
  speechPort: createNativeSpeechAdapter(),
  speechRecognitionPort: createNativeSpeechRecognitionAdapter(),
  authPort: createAuthPort(),
  demoCredentials: demoAuthCredentials,
  unassignedInternCredentials,
  resetDemo(): void {
    Object.assign(mobileDependencies, createDataDependencies());
  },
};

let convexClient: MobileConvexClient | undefined;

// Se crea al usarlo: la demostración local no requiere configurar un backend.
export function getMobileConvexClient(): MobileConvexClient {
  convexClient ??= createMobileConvexClient(process.env.EXPO_PUBLIC_CONVEX_URL, {
    getAuthToken:
      authMode === "institutional" ? getInstitutionalAuth().tokens.getAuthToken : undefined,
  });
  return convexClient;
}

type DataDependencies = ReturnType<typeof createDemoDataDependencies>;

export interface MobileConvexAdapterFactories {
  student(
    client: MobileConvexClient,
  ): Pick<DataDependencies, "studentAreaReader" | "studentRequestSubmitter">;
  professional(
    client: MobileConvexClient,
  ): Pick<
    DataDependencies,
    "professionalAgendaReader" | "professionalAccompanimentReader" | "professionalReviewPort"
  >;
  intern(client: MobileConvexClient): Pick<DataDependencies, "internAccompanimentReader">;
  administrator(client: MobileConvexClient): Pick<DataDependencies, "administratorAccountsPort">;
}

/** Las próximas issues aportan las fábricas reales; esta base no reemplaza los adaptadores demo. */
export function createConvexDataDependencies(
  factories: MobileConvexAdapterFactories,
): DataDependencies {
  const client = getMobileConvexClient();
  return {
    ...factories.student(client),
    ...factories.professional(client),
    ...factories.intern(client),
    ...factories.administrator(client),
  };
}
