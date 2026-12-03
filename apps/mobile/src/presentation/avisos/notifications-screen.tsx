import { Redirect, router, useNavigation } from "expo-router";
import { useCallback, useRef, useState } from "react";
import { Linking, StyleSheet, View } from "react-native";

import { NOTIFICATION_EVENT_KIND_LABELS } from "../../../../../convex/domain/index";
import type {
  NotificationReadStatus,
  NotificationsPort,
  OwnNotification,
} from "../../application/notifications-port";
import { mobileDependencies } from "../../composition/mobile-dependencies";
import type { Role } from "../../domain/auth-models";
import { useAccessibilityColors } from "../accessibility/accessibility-preferences-provider";
import { Action, Screen } from "../components/screen";
import { StudentText } from "../estudiante/student-text";
import { getRoleHome } from "../navigation/roles";
import { useNavigationSession } from "../navigation/session";
import { useAsyncResource } from "../hooks/use-async-resource";
import { mobileOperationErrorCode, toMobileOperationError } from "../to-mobile-operation-error";

type NoticesRole = Exclude<Role, "admin">;

const filters = [
  { value: undefined, label: "Todos", empty: "Todavía no tienes avisos." },
  { value: "pending", label: "Pendientes", empty: "No tienes avisos pendientes." },
  { value: "read", label: "Leídos", empty: "Todavía no marcas avisos como leídos." },
] as const;

const dateTime = new Intl.DateTimeFormat("es-CL", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "America/Santiago",
});

function openDetail(role: NoticesRole, notice: OwnNotification) {
  if ("appointmentId" in notice && role === "professional") {
    router.push({
      pathname: "/profesional/(agenda)/[appointmentId]",
      params: { appointmentId: notice.appointmentId },
    });
    return;
  }
  if ("requestId" in notice && role !== "intern") {
    router.push({
      pathname:
        role === "student"
          ? "/estudiante/solicitudes/[requestId]"
          : "/profesional/estudiantes/[requestId]",
      params: { requestId: notice.requestId },
    });
    return;
  }
  const path =
    "appointmentId" in notice
      ? `atenciones/${encodeURIComponent(notice.appointmentId)}`
      : "privacyRequestId" in notice
        ? `privacidad/${encodeURIComponent(notice.privacyRequestId)}`
        : "avisos";
  return Linking.openURL(`https://ceretime.vercel.app${getRoleHome(role)}/${path}`);
}

export default function NotificationsRoute() {
  const { session } = useNavigationSession();
  const role = session?.user.role;
  if (!role || role === "admin") return <Redirect href="/" />;

  return (
    <NotificationsScreen
      key={session.user.id}
      role={role}
      port={mobileDependencies.notificationsPort}
    />
  );
}

export function NotificationsScreen({
  role,
  port,
}: {
  role: NoticesRole;
  port: NotificationsPort;
}) {
  const [selected, setSelected] = useState<(typeof filters)[number]>(filters[0]);
  const [busy, setBusy] = useState(false);

  return (
    <Screen title="Avisos">
      <View style={styles.actions}>
        {filters.map((filter) => (
          <Action
            key={filter.label}
            label={filter.label}
            selected={filter === selected}
            disabled={busy}
            onPress={() => setSelected(filter)}
          />
        ))}
      </View>
      <NotificationsList
        key={selected.label}
        filter={selected.value}
        emptyMessage={selected.empty}
        port={port}
        role={role}
        busy={busy}
        setBusy={setBusy}
      />
    </Screen>
  );
}

function NotificationsList({
  filter,
  emptyMessage,
  port,
  role,
  busy,
  setBusy,
}: {
  filter: NotificationReadStatus | undefined;
  emptyMessage: string;
  port: NotificationsPort;
  role: NoticesRole;
  busy: boolean;
  setBusy: (busy: boolean) => void;
}) {
  const colors = useAccessibilityColors();
  const navigation = useNavigation();
  const read = useCallback(() => port.list(filter, null), [filter, port]);
  const firstPage = useAsyncResource(read);
  const [extraPages, setExtraPages] = useState<Awaited<ReturnType<NotificationsPort["list"]>>[]>(
    [],
  );
  const [readIds, setReadIds] = useState<ReadonlySet<OwnNotification["id"]>>(new Set());
  const [message, setMessage] = useState<string | null>(null);
  const running = useRef(false);

  async function perform(task: () => Promise<void>, fallback: string) {
    if (running.current) return;
    running.current = true;
    setBusy(true);
    setMessage(null);
    try {
      await task();
    } catch (error) {
      setMessage(toMobileOperationError(error, fallback).message);
    } finally {
      running.current = false;
      setBusy(false);
    }
  }

  async function markRead(id: OwnNotification["id"]) {
    await port.markRead(id);
    setReadIds((previous) => new Set(previous).add(id));
  }

  async function openNotice(id: OwnNotification["id"]) {
    let opened: OwnNotification;
    try {
      opened = await port.open(id);
    } catch (error) {
      if (mobileOperationErrorCode(error) !== "unauthorized") throw error;
      setMessage(
        "Ya no tienes acceso al detalle de este aviso. Si crees que es un error, comunícate con CERETI.",
      );
      return;
    }

    if (opened.readStatus === "pending") await markRead(opened.id).catch(() => undefined);
    if (navigation.isFocused()) await openDetail(role, opened);
  }

  if (firstPage.status === "loading") {
    return <StudentText accessibilityLiveRegion="polite">Cargando tus avisos…</StudentText>;
  }
  if (firstPage.status === "error") {
    return (
      <>
        <StudentText accessibilityRole="alert" style={{ color: colors.error }}>
          {toMobileOperationError(firstPage.error, "No pudimos cargar tus avisos.").message}
        </StudentText>
        <Action label="Reintentar" onPress={firstPage.reload} />
      </>
    );
  }

  const lastPage = extraPages.at(-1) ?? firstPage.data;
  const notices = [
    ...new Map(
      [firstPage.data, ...extraPages].flatMap(({ page }) =>
        page.map((notice) => [notice.id, notice] as const),
      ),
    ).values(),
  ].filter((notice) => filter !== "pending" || !readIds.has(notice.id));

  return (
    <>
      {message ? (
        <StudentText accessibilityRole="alert" style={{ color: colors.error }}>
          {message}
        </StudentText>
      ) : null}
      {notices.length === 0 && lastPage.isDone ? <StudentText>{emptyMessage}</StudentText> : null}
      {notices.map((notice) => {
        const pending = notice.readStatus === "pending" && !readIds.has(notice.id);
        return (
          <View key={notice.id} style={[styles.card, { backgroundColor: colors.surface }]}>
            <StudentText accessibilityRole="header" weight="bold">
              {NOTIFICATION_EVENT_KIND_LABELS[notice.kind]}
            </StudentText>
            <StudentText>
              {pending ? "Pendiente" : "Leído"} · {dateTime.format(notice.occurredAt)}
            </StudentText>
            <View style={styles.actions}>
              <Action
                label="Ver detalle"
                disabled={busy}
                onPress={() =>
                  void perform(
                    () => openNotice(notice.id),
                    "No pudimos abrir el aviso. Inténtalo de nuevo.",
                  )
                }
              />
              {pending ? (
                <Action
                  label="Marcar como leído"
                  disabled={busy}
                  onPress={() =>
                    void perform(
                      () => markRead(notice.id),
                      "No pudimos marcar el aviso como leído. Inténtalo de nuevo.",
                    )
                  }
                />
              ) : null}
            </View>
          </View>
        );
      })}
      {lastPage.isDone ? null : (
        <Action
          label="Cargar más"
          disabled={busy}
          onPress={() =>
            void perform(async () => {
              const nextPage = await port.list(filter, lastPage.continueCursor);
              setExtraPages((previous) => [...previous, nextPage]);
            }, "No pudimos cargar más avisos. Inténtalo de nuevo.")
          }
        />
      )}
    </>
  );
}

const styles = StyleSheet.create({
  actions: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  card: { borderRadius: 12, padding: 16, gap: 8 },
});
