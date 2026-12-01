import { createDemoStudentAvailabilityAdapter } from "../infrastructure/demo-student-availability-adapter";
import { createConvexStudentAvailabilityAdapter } from "../infrastructure/convex-student-availability-adapter";
import { createConvexProfessionalAgendaReader } from "../infrastructure/convex-professional-agenda-reader";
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
import { createConvexAdministratorAccountsAdapter } from "../infrastructure/convex-administrator-accounts-adapter";
import { createSessionStudentAreaReader } from "../infrastructure/convex-student-area-reader";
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
    studentAvailabilityPort: createDemoStudentAvailabilityAdapter(),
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

function createDataDependencies(): DataDependencies {
  if (authMode === "demo") return createDemoDataDependencies();
  const client = lazyConvexClient();
  const professionalAccompanimentReader = createConvexProfessionalAccompanimentReader(client);
  return {
    studentAvailabilityPort: createConvexStudentAvailabilityAdapter(client),
    studentAreaReader: createSessionStudentAreaReader(client),
    studentRequestSubmitter: createConvexStudentRequestSubmitter({ client }),
    administratorAccountsPort: createConvexAdministratorAccountsAdapter(client),
    professionalAgendaReader: createConvexProfessionalAgendaReader(
      client,
      professionalAccompanimentReader,
    ),
    professionalAccompanimentReader,
    professionalReviewPort: createConvexProfessionalReviewAdapter(client),
    internAccompanimentReader: createConvexPractitionerAccompanimentReader(client),
  };
}

// El transporte se crea en la primera llamada: una URL ausente falla al consultar, no al abrir la app.
function lazyConvexClient(): Pick<MobileConvexClient, "query" | "mutation" | "action"> {
  return {
    query: (query, args) => getMobileConvexClient().query(query, args),
    mutation: (mutation, args) => getMobileConvexClient().mutation(mutation, args),
    action: (action, args) => getMobileConvexClient().action(action, args),
  };
}

function createAuthPort(): AuthPort {
  if (authMode === "demo") return createDemoAuthAdapter();
  const { authClient, tokens } = getInstitutionalAuth();
  return createConvexAuthAdapter({ authClient, convexClient: lazyConvexClient(), tokens });
}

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
