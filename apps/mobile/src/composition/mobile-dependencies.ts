import { createConvexNotificationsAdapter } from "../infrastructure/convex-notifications-adapter";
import { createConvexStudentAvailabilityAdapter } from "../infrastructure/convex-student-availability-adapter";
import { createConvexProfessionalAgendaReader } from "../infrastructure/convex-professional-agenda-reader";
import type { StudentIdentity } from "../domain/student-area-models";
import type { AuthPort } from "../application/auth-port";
import {
  createAuthTokenSupplier,
  createConvexAuthAdapter,
} from "../infrastructure/convex-authentication";
import { createInstitutionalAuthClient } from "../infrastructure/institutional-auth-client";
import { createMobileConvexClient, type MobileConvexClient } from "../infrastructure/convex-client";
import { createLocalAccessibilityPreferencesAdapter } from "../infrastructure/local-accessibility-preferences-adapter";
import { createNativeSpeechAdapter } from "../infrastructure/native-speech-adapter";
import { createNativeSpeechRecognitionAdapter } from "../infrastructure/native-speech-recognition-adapter";
import { createConvexAdministratorAccountsAdapter } from "../infrastructure/convex-administrator-accounts-adapter";
import {
  createConvexStudentAreaReader,
  createSessionStudentAreaReader,
} from "../infrastructure/convex-student-area-reader";
import { createConvexStudentRequestSubmitter } from "../infrastructure/convex-student-request-submitter";
import { createConvexProfessionalReviewAdapter } from "../infrastructure/convex-professional-review-adapter";
import { createConvexProfessionalAccompanimentReader } from "../infrastructure/convex-professional-accompaniment-reader";
import { createConvexPractitionerAccompanimentReader } from "../infrastructure/convex-practitioner-accompaniment-reader";

const convexSiteUrl = process.env.EXPO_PUBLIC_CONVEX_SITE_URL?.trim();
const convexUrl = process.env.EXPO_PUBLIC_CONVEX_URL?.trim();

let institutionalAuth:
  | {
      readonly authClient: ReturnType<typeof createInstitutionalAuthClient>;
      readonly tokens: ReturnType<typeof createAuthTokenSupplier>;
    }
  | undefined;

// El cliente de Better Auth y su proveedor de tokens se comparten con el transporte de Convex.
function getInstitutionalAuth() {
  if (!institutionalAuth) {
    if (!convexUrl || !convexSiteUrl) {
      throw new Error(
        "Configura EXPO_PUBLIC_CONVEX_URL y EXPO_PUBLIC_CONVEX_SITE_URL para Mobile.",
      );
    }
    const authClient = createInstitutionalAuthClient(convexSiteUrl);
    institutionalAuth = { authClient, tokens: createAuthTokenSupplier(authClient) };
  }
  return institutionalAuth;
}

function createDataDependencies() {
  const client = lazyConvexClient();
  const professionalAccompanimentReader = createConvexProfessionalAccompanimentReader(client);
  return {
    notificationsPort: createConvexNotificationsAdapter(client),
    studentAvailabilityPort: createConvexStudentAvailabilityAdapter(client),
    studentAreaReader: createSessionStudentAreaReader(client),
    createStudentAreaReader: ({ id, displayName, email }: StudentIdentity) =>
      createConvexStudentAreaReader({ client, student: { id, displayName, email } }),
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

// Crea el transporte al hacer la primera llamada.
function lazyConvexClient(): MobileConvexClient {
  return {
    query: (query, args) => getMobileConvexClient().query(query, args),
    mutation: (mutation, args) => getMobileConvexClient().mutation(mutation, args),
    action: (action, args) => getMobileConvexClient().action(action, args),
  };
}

function createAuthPort(): AuthPort {
  const { authClient, tokens } = getInstitutionalAuth();
  return createConvexAuthAdapter({ authClient, convexClient: lazyConvexClient(), tokens });
}

export const mobileDependencies = {
  ...createDataDependencies(),
  accessibilityPreferencesPort: createLocalAccessibilityPreferencesAdapter(),
  speechPort: createNativeSpeechAdapter(),
  speechRecognitionPort: createNativeSpeechRecognitionAdapter(),
  authPort: createAuthPort(),
};

let convexClient: MobileConvexClient | undefined;

export function getMobileConvexClient(): MobileConvexClient {
  convexClient ??= createMobileConvexClient(convexUrl, {
    getAuthToken: getInstitutionalAuth().tokens.getAuthToken,
  });
  return convexClient;
}
