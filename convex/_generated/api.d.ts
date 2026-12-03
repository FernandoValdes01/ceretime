/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as application_accompaniments_commands from "../application/accompaniments/commands.js";
import type * as application_accompaniments_interns from "../application/accompaniments/interns.js";
import type * as application_accompaniments_needs from "../application/accompaniments/needs.js";
import type * as application_accompaniments_ports from "../application/accompaniments/ports.js";
import type * as application_accompaniments_professionals from "../application/accompaniments/professionals.js";
import type * as application_accompaniments_queries from "../application/accompaniments/queries.js";
import type * as application_accompaniments_status from "../application/accompaniments/status.js";
import type * as application_accounts_enablement from "../application/accounts/enablement.js";
import type * as application_accounts_ports from "../application/accounts/ports.js";
import type * as application_accounts_reclassify_student from "../application/accounts/reclassify_student.js";
import type * as application_appointments_audit from "../application/appointments/audit.js";
import type * as application_appointments_booking from "../application/appointments/booking.js";
import type * as application_appointments_changes from "../application/appointments/changes.js";
import type * as application_appointments_commands from "../application/appointments/commands.js";
import type * as application_appointments_impact from "../application/appointments/impact.js";
import type * as application_appointments_occupancy from "../application/appointments/occupancy.js";
import type * as application_appointments_online_access from "../application/appointments/online_access.js";
import type * as application_appointments_queries from "../application/appointments/queries.js";
import type * as application_appointments_reminders from "../application/appointments/reminders.js";
import type * as application_audit_identity from "../application/audit/identity.js";
import type * as application_audit_ports from "../application/audit/ports.js";
import type * as application_audit_recorder from "../application/audit/recorder.js";
import type * as application_audit_use_cases from "../application/audit/use_cases.js";
import type * as application_authorization_authorize from "../application/authorization/authorize.js";
import type * as application_availability_accompaniment_slots from "../application/availability/accompaniment_slots.js";
import type * as application_availability_availability from "../application/availability/availability.js";
import type * as application_availability_ports from "../application/availability/ports.js";
import type * as application_calendar_calendar from "../application/calendar/calendar.js";
import type * as application_calendar_calendar_link from "../application/calendar/calendar_link.js";
import type * as application_calendar_sync from "../application/calendar/sync.js";
import type * as application_follow_up_commands from "../application/follow_up/commands.js";
import type * as application_follow_up_ports from "../application/follow_up/ports.js";
import type * as application_follow_up_queries from "../application/follow_up/queries.js";
import type * as application_notifications_dispatch from "../application/notifications/dispatch.js";
import type * as application_notifications_inbox from "../application/notifications/inbox.js";
import type * as application_notifications_ports from "../application/notifications/ports.js";
import type * as application_notifications_push from "../application/notifications/push.js";
import type * as application_privacy_blocking from "../application/privacy/blocking.js";
import type * as application_privacy_commands from "../application/privacy/commands.js";
import type * as application_privacy_export from "../application/privacy/export.js";
import type * as application_privacy_ports from "../application/privacy/ports.js";
import type * as application_privacy_projection from "../application/privacy/projection.js";
import type * as application_privacy_queries from "../application/privacy/queries.js";
import type * as application_privacy_retention from "../application/privacy/retention.js";
import type * as application_reports_ports from "../application/reports/ports.js";
import type * as application_reports_use_cases from "../application/reports/use_cases.js";
import type * as application_requests_commands from "../application/requests/commands.js";
import type * as application_requests_notifications from "../application/requests/notifications.js";
import type * as application_requests_ports from "../application/requests/ports.js";
import type * as application_requests_queries from "../application/requests/queries.js";
import type * as application_requests_referrals from "../application/requests/referrals.js";
import type * as application_requests_respond from "../application/requests/respond.js";
import type * as application_requests_results from "../application/requests/results.js";
import type * as application_requests_status_change from "../application/requests/status_change.js";
import type * as application_requests_takes from "../application/requests/takes.js";
import type * as application_session_minimal_identity from "../application/session/minimal_identity.js";
import type * as application_session_portal_role from "../application/session/portal_role.js";
import type * as application_session_ports from "../application/session/ports.js";
import type * as application_session_profile from "../application/session/profile.js";
import type * as application_session_reject_external_user from "../application/session/reject_external_user.js";
import type * as application_spaces_mutations from "../application/spaces/mutations.js";
import type * as application_spaces_ports from "../application/spaces/ports.js";
import type * as application_spaces_queries from "../application/spaces/queries.js";
import type * as auth from "../auth.js";
import type * as crons from "../crons.js";
import type * as domain_accompaniments_accompaniment from "../domain/accompaniments/accompaniment.js";
import type * as domain_accompaniments_intern_access from "../domain/accompaniments/intern_access.js";
import type * as domain_accompaniments_practitioner_assignment from "../domain/accompaniments/practitioner_assignment.js";
import type * as domain_accounts_enablement from "../domain/accounts/enablement.js";
import type * as domain_accounts_own_profile from "../domain/accounts/own_profile.js";
import type * as domain_appointments_appointment from "../domain/appointments/appointment.js";
import type * as domain_appointments_audit from "../domain/appointments/audit.js";
import type * as domain_appointments_justification_deadline from "../domain/appointments/justification_deadline.js";
import type * as domain_appointments_online_access from "../domain/appointments/online_access.js";
import type * as domain_appointments_participants from "../domain/appointments/participants.js";
import type * as domain_audit_audit from "../domain/audit/audit.js";
import type * as domain_auth_demo_access from "../domain/auth/demo_access.js";
import type * as domain_auth_institutional_domain from "../domain/auth/institutional_domain.js";
import type * as domain_authorization_permissions from "../domain/authorization/permissions.js";
import type * as domain_availability_accompaniment_slots from "../domain/availability/accompaniment_slots.js";
import type * as domain_availability_availability from "../domain/availability/availability.js";
import type * as domain_availability_official_channel from "../domain/availability/official_channel.js";
import type * as domain_calendar_calendar_event from "../domain/calendar/calendar_event.js";
import type * as domain_calendar_calendar_link from "../domain/calendar/calendar_link.js";
import type * as domain_calendar_chile_holidays from "../domain/calendar/chile_holidays.js";
import type * as domain_calendar_civil_days from "../domain/calendar/civil_days.js";
import type * as domain_errors_api_error from "../domain/errors/api_error.js";
import type * as domain_follow_up_follow_up from "../domain/follow_up/follow_up.js";
import type * as domain_hashing_fnv1a from "../domain/hashing/fnv1a.js";
import type * as domain_identity_roles from "../domain/identity/roles.js";
import type * as domain_index from "../domain/index.js";
import type * as domain_notifications_delivery from "../domain/notifications/delivery.js";
import type * as domain_notifications_notification from "../domain/notifications/notification.js";
import type * as domain_notifications_push from "../domain/notifications/push.js";
import type * as domain_privacy_privacy_controls from "../domain/privacy/privacy_controls.js";
import type * as domain_privacy_privacy_deadlines from "../domain/privacy/privacy_deadlines.js";
import type * as domain_privacy_privacy_request from "../domain/privacy/privacy_request.js";
import type * as domain_reference_codes_reference_code from "../domain/reference_codes/reference_code.js";
import type * as domain_reports_report from "../domain/reports/report.js";
import type * as domain_requests_referral from "../domain/requests/referral.js";
import type * as domain_requests_request from "../domain/requests/request.js";
import type * as domain_requests_state from "../domain/requests/state.js";
import type * as domain_requests_take from "../domain/requests/take.js";
import type * as domain_requests_transition_policy from "../domain/requests/transition_policy.js";
import type * as domain_requests_transitions from "../domain/requests/transitions.js";
import type * as domain_spaces_compatibility from "../domain/spaces/compatibility.js";
import type * as domain_spaces_space from "../domain/spaces/space.js";
import type * as http from "../http.js";
import type * as infrastructure_accompaniments_repository from "../infrastructure/accompaniments/repository.js";
import type * as infrastructure_accounts_repository from "../infrastructure/accounts/repository.js";
import type * as infrastructure_appointments_repository from "../infrastructure/appointments/repository.js";
import type * as infrastructure_audit_repository from "../infrastructure/audit/repository.js";
import type * as infrastructure_auth_demo_sign_in from "../infrastructure/auth/demo_sign_in.js";
import type * as infrastructure_auth_google_providers from "../infrastructure/auth/google_providers.js";
import type * as infrastructure_availability_repository from "../infrastructure/availability/repository.js";
import type * as infrastructure_calendar_google_calendar from "../infrastructure/calendar/google_calendar.js";
import type * as infrastructure_calendar_repository from "../infrastructure/calendar/repository.js";
import type * as infrastructure_calendar_sync_scheduler from "../infrastructure/calendar/sync_scheduler.js";
import type * as infrastructure_follow_up_repository from "../infrastructure/follow_up/repository.js";
import type * as infrastructure_notifications_gmail_sender from "../infrastructure/notifications/gmail_sender.js";
import type * as infrastructure_notifications_repository from "../infrastructure/notifications/repository.js";
import type * as infrastructure_notifications_web_push_sender from "../infrastructure/notifications/web_push_sender.js";
import type * as infrastructure_privacy_authorization_reader from "../infrastructure/privacy/authorization_reader.js";
import type * as infrastructure_privacy_repository from "../infrastructure/privacy/repository.js";
import type * as infrastructure_reports_repository from "../infrastructure/reports/repository.js";
import type * as infrastructure_requests_repository from "../infrastructure/requests/repository.js";
import type * as infrastructure_spaces_repository from "../infrastructure/spaces/repository.js";
import type * as infrastructure_validators from "../infrastructure/validators.js";
import type * as operations_accompaniments from "../operations/accompaniments.js";
import type * as operations_accounts from "../operations/accounts.js";
import type * as operations_appointments from "../operations/appointments.js";
import type * as operations_assignments from "../operations/assignments.js";
import type * as operations_audit from "../operations/audit.js";
import type * as operations_availability from "../operations/availability.js";
import type * as operations_calendar from "../operations/calendar.js";
import type * as operations_demoAccess from "../operations/demoAccess.js";
import type * as operations_demoShowcase from "../operations/demoShowcase.js";
import type * as operations_fictitiousData from "../operations/fictitiousData.js";
import type * as operations_fictitiousSubmission from "../operations/fictitiousSubmission.js";
import type * as operations_follow_up from "../operations/follow_up.js";
import type * as operations_migrations from "../operations/migrations.js";
import type * as operations_notifications from "../operations/notifications.js";
import type * as operations_privacy from "../operations/privacy.js";
import type * as operations_reports from "../operations/reports.js";
import type * as operations_requests from "../operations/requests.js";
import type * as operations_spaces from "../operations/spaces.js";
import type * as operations_users from "../operations/users.js";
import type * as presentation_accompaniments from "../presentation/accompaniments.js";
import type * as presentation_accounts from "../presentation/accounts.js";
import type * as presentation_appointments from "../presentation/appointments.js";
import type * as presentation_audit from "../presentation/audit.js";
import type * as presentation_auditAction from "../presentation/auditAction.js";
import type * as presentation_availability from "../presentation/availability.js";
import type * as presentation_calendar from "../presentation/calendar.js";
import type * as presentation_follow_up from "../presentation/follow_up.js";
import type * as presentation_notifications from "../presentation/notifications.js";
import type * as presentation_privacy from "../presentation/privacy.js";
import type * as presentation_reports from "../presentation/reports.js";
import type * as presentation_requests from "../presentation/requests.js";
import type * as presentation_session from "../presentation/session.js";
import type * as presentation_spaces from "../presentation/spaces.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  "application/accompaniments/commands": typeof application_accompaniments_commands;
  "application/accompaniments/interns": typeof application_accompaniments_interns;
  "application/accompaniments/needs": typeof application_accompaniments_needs;
  "application/accompaniments/ports": typeof application_accompaniments_ports;
  "application/accompaniments/professionals": typeof application_accompaniments_professionals;
  "application/accompaniments/queries": typeof application_accompaniments_queries;
  "application/accompaniments/status": typeof application_accompaniments_status;
  "application/accounts/enablement": typeof application_accounts_enablement;
  "application/accounts/ports": typeof application_accounts_ports;
  "application/accounts/reclassify_student": typeof application_accounts_reclassify_student;
  "application/appointments/audit": typeof application_appointments_audit;
  "application/appointments/booking": typeof application_appointments_booking;
  "application/appointments/changes": typeof application_appointments_changes;
  "application/appointments/commands": typeof application_appointments_commands;
  "application/appointments/impact": typeof application_appointments_impact;
  "application/appointments/occupancy": typeof application_appointments_occupancy;
  "application/appointments/online_access": typeof application_appointments_online_access;
  "application/appointments/queries": typeof application_appointments_queries;
  "application/appointments/reminders": typeof application_appointments_reminders;
  "application/audit/identity": typeof application_audit_identity;
  "application/audit/ports": typeof application_audit_ports;
  "application/audit/recorder": typeof application_audit_recorder;
  "application/audit/use_cases": typeof application_audit_use_cases;
  "application/authorization/authorize": typeof application_authorization_authorize;
  "application/availability/accompaniment_slots": typeof application_availability_accompaniment_slots;
  "application/availability/availability": typeof application_availability_availability;
  "application/availability/ports": typeof application_availability_ports;
  "application/calendar/calendar": typeof application_calendar_calendar;
  "application/calendar/calendar_link": typeof application_calendar_calendar_link;
  "application/calendar/sync": typeof application_calendar_sync;
  "application/follow_up/commands": typeof application_follow_up_commands;
  "application/follow_up/ports": typeof application_follow_up_ports;
  "application/follow_up/queries": typeof application_follow_up_queries;
  "application/notifications/dispatch": typeof application_notifications_dispatch;
  "application/notifications/inbox": typeof application_notifications_inbox;
  "application/notifications/ports": typeof application_notifications_ports;
  "application/notifications/push": typeof application_notifications_push;
  "application/privacy/blocking": typeof application_privacy_blocking;
  "application/privacy/commands": typeof application_privacy_commands;
  "application/privacy/export": typeof application_privacy_export;
  "application/privacy/ports": typeof application_privacy_ports;
  "application/privacy/projection": typeof application_privacy_projection;
  "application/privacy/queries": typeof application_privacy_queries;
  "application/privacy/retention": typeof application_privacy_retention;
  "application/reports/ports": typeof application_reports_ports;
  "application/reports/use_cases": typeof application_reports_use_cases;
  "application/requests/commands": typeof application_requests_commands;
  "application/requests/notifications": typeof application_requests_notifications;
  "application/requests/ports": typeof application_requests_ports;
  "application/requests/queries": typeof application_requests_queries;
  "application/requests/referrals": typeof application_requests_referrals;
  "application/requests/respond": typeof application_requests_respond;
  "application/requests/results": typeof application_requests_results;
  "application/requests/status_change": typeof application_requests_status_change;
  "application/requests/takes": typeof application_requests_takes;
  "application/session/minimal_identity": typeof application_session_minimal_identity;
  "application/session/portal_role": typeof application_session_portal_role;
  "application/session/ports": typeof application_session_ports;
  "application/session/profile": typeof application_session_profile;
  "application/session/reject_external_user": typeof application_session_reject_external_user;
  "application/spaces/mutations": typeof application_spaces_mutations;
  "application/spaces/ports": typeof application_spaces_ports;
  "application/spaces/queries": typeof application_spaces_queries;
  auth: typeof auth;
  crons: typeof crons;
  "domain/accompaniments/accompaniment": typeof domain_accompaniments_accompaniment;
  "domain/accompaniments/intern_access": typeof domain_accompaniments_intern_access;
  "domain/accompaniments/practitioner_assignment": typeof domain_accompaniments_practitioner_assignment;
  "domain/accounts/enablement": typeof domain_accounts_enablement;
  "domain/accounts/own_profile": typeof domain_accounts_own_profile;
  "domain/appointments/appointment": typeof domain_appointments_appointment;
  "domain/appointments/audit": typeof domain_appointments_audit;
  "domain/appointments/justification_deadline": typeof domain_appointments_justification_deadline;
  "domain/appointments/online_access": typeof domain_appointments_online_access;
  "domain/appointments/participants": typeof domain_appointments_participants;
  "domain/audit/audit": typeof domain_audit_audit;
  "domain/auth/demo_access": typeof domain_auth_demo_access;
  "domain/auth/institutional_domain": typeof domain_auth_institutional_domain;
  "domain/authorization/permissions": typeof domain_authorization_permissions;
  "domain/availability/accompaniment_slots": typeof domain_availability_accompaniment_slots;
  "domain/availability/availability": typeof domain_availability_availability;
  "domain/availability/official_channel": typeof domain_availability_official_channel;
  "domain/calendar/calendar_event": typeof domain_calendar_calendar_event;
  "domain/calendar/calendar_link": typeof domain_calendar_calendar_link;
  "domain/calendar/chile_holidays": typeof domain_calendar_chile_holidays;
  "domain/calendar/civil_days": typeof domain_calendar_civil_days;
  "domain/errors/api_error": typeof domain_errors_api_error;
  "domain/follow_up/follow_up": typeof domain_follow_up_follow_up;
  "domain/hashing/fnv1a": typeof domain_hashing_fnv1a;
  "domain/identity/roles": typeof domain_identity_roles;
  "domain/index": typeof domain_index;
  "domain/notifications/delivery": typeof domain_notifications_delivery;
  "domain/notifications/notification": typeof domain_notifications_notification;
  "domain/notifications/push": typeof domain_notifications_push;
  "domain/privacy/privacy_controls": typeof domain_privacy_privacy_controls;
  "domain/privacy/privacy_deadlines": typeof domain_privacy_privacy_deadlines;
  "domain/privacy/privacy_request": typeof domain_privacy_privacy_request;
  "domain/reference_codes/reference_code": typeof domain_reference_codes_reference_code;
  "domain/reports/report": typeof domain_reports_report;
  "domain/requests/referral": typeof domain_requests_referral;
  "domain/requests/request": typeof domain_requests_request;
  "domain/requests/state": typeof domain_requests_state;
  "domain/requests/take": typeof domain_requests_take;
  "domain/requests/transition_policy": typeof domain_requests_transition_policy;
  "domain/requests/transitions": typeof domain_requests_transitions;
  "domain/spaces/compatibility": typeof domain_spaces_compatibility;
  "domain/spaces/space": typeof domain_spaces_space;
  http: typeof http;
  "infrastructure/accompaniments/repository": typeof infrastructure_accompaniments_repository;
  "infrastructure/accounts/repository": typeof infrastructure_accounts_repository;
  "infrastructure/appointments/repository": typeof infrastructure_appointments_repository;
  "infrastructure/audit/repository": typeof infrastructure_audit_repository;
  "infrastructure/auth/demo_sign_in": typeof infrastructure_auth_demo_sign_in;
  "infrastructure/auth/google_providers": typeof infrastructure_auth_google_providers;
  "infrastructure/availability/repository": typeof infrastructure_availability_repository;
  "infrastructure/calendar/google_calendar": typeof infrastructure_calendar_google_calendar;
  "infrastructure/calendar/repository": typeof infrastructure_calendar_repository;
  "infrastructure/calendar/sync_scheduler": typeof infrastructure_calendar_sync_scheduler;
  "infrastructure/follow_up/repository": typeof infrastructure_follow_up_repository;
  "infrastructure/notifications/gmail_sender": typeof infrastructure_notifications_gmail_sender;
  "infrastructure/notifications/repository": typeof infrastructure_notifications_repository;
  "infrastructure/notifications/web_push_sender": typeof infrastructure_notifications_web_push_sender;
  "infrastructure/privacy/authorization_reader": typeof infrastructure_privacy_authorization_reader;
  "infrastructure/privacy/repository": typeof infrastructure_privacy_repository;
  "infrastructure/reports/repository": typeof infrastructure_reports_repository;
  "infrastructure/requests/repository": typeof infrastructure_requests_repository;
  "infrastructure/spaces/repository": typeof infrastructure_spaces_repository;
  "infrastructure/validators": typeof infrastructure_validators;
  "operations/accompaniments": typeof operations_accompaniments;
  "operations/accounts": typeof operations_accounts;
  "operations/appointments": typeof operations_appointments;
  "operations/assignments": typeof operations_assignments;
  "operations/audit": typeof operations_audit;
  "operations/availability": typeof operations_availability;
  "operations/calendar": typeof operations_calendar;
  "operations/demoAccess": typeof operations_demoAccess;
  "operations/demoShowcase": typeof operations_demoShowcase;
  "operations/fictitiousData": typeof operations_fictitiousData;
  "operations/fictitiousSubmission": typeof operations_fictitiousSubmission;
  "operations/follow_up": typeof operations_follow_up;
  "operations/migrations": typeof operations_migrations;
  "operations/notifications": typeof operations_notifications;
  "operations/privacy": typeof operations_privacy;
  "operations/reports": typeof operations_reports;
  "operations/requests": typeof operations_requests;
  "operations/spaces": typeof operations_spaces;
  "operations/users": typeof operations_users;
  "presentation/accompaniments": typeof presentation_accompaniments;
  "presentation/accounts": typeof presentation_accounts;
  "presentation/appointments": typeof presentation_appointments;
  "presentation/audit": typeof presentation_audit;
  "presentation/auditAction": typeof presentation_auditAction;
  "presentation/availability": typeof presentation_availability;
  "presentation/calendar": typeof presentation_calendar;
  "presentation/follow_up": typeof presentation_follow_up;
  "presentation/notifications": typeof presentation_notifications;
  "presentation/privacy": typeof presentation_privacy;
  "presentation/reports": typeof presentation_reports;
  "presentation/requests": typeof presentation_requests;
  "presentation/session": typeof presentation_session;
  "presentation/spaces": typeof presentation_spaces;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {
  betterAuth: import("@convex-dev/better-auth/_generated/component.js").ComponentApi<"betterAuth">;
};
