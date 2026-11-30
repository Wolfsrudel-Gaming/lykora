/** Teamliste mit Fortschritt und Lebenszeichen, dazu die Warnungen des Assistenten. */

import type { ComponentChildren } from "preact";
import { formatBattery, formatDuration, formatRelative, plural } from "../../lib/format.ts";
import { remaining } from "../../lib/time.ts";
import type { EventDto, Game, OverviewTeam, Warning, WarningKind } from "../../lib/types.ts";
import { quickActions, severity, sortWarnings, URGENCY, WARNING_LABELS, type QuickAction, type Severity } from "../../lib/warnings.ts";
import { Badge, Count, EmptyState, Menu, TeamDot, useNow, type BadgeVariant, type MenuEntry } from "../../ui/components.tsx";
import { Icon, type IconName } from "../../ui/icons.tsx";

export interface TeamUi {
  openTeam: (teamId: string) => void;
  openRadio: (teamId: string | null, kind?: "chat" | "hint") => void;
  openReviews: () => void;
  openSos: () => void;
  focusTeam: (teamId: string) => void;
  focusStation: (stationId: string) => void;
}

/** Dringlichstes zuerst: SOS, dann nach schwerster Warnung, dann Name. */
export function sortTeams(teams: OverviewTeam[]): OverviewTeam[] {
  const worst = (t: OverviewTeam) => Math.min(99, ...t.warnings.map((w) => URGENCY[w.kind]));
  return [...teams].sort((a, b) => b.openSos - a.openSos || worst(a) - worst(b) || a.name.localeCompare(b.name, "de"));
}

export const WARNING_ICONS: Record<WarningKind, IconName> = {
  sos: "alert-circle",
  in_restricted_zone: "alert-circle",
  near_restricted_zone: "alert",
  outside_field: "map",
  heartbeat_overdue: "signal",
  no_contact: "wifi-off",
  battery_low: "battery-low",
  review_pending: "camera",
  stuck: "help",
  crowded_station: "users",
};

/** Sicherheitsrot nur für Gefahr für Menschen (SOS, Sperrzone); sonst Warn, dann ruhig. */
const SEVERITY_BADGE: Record<Severity, BadgeVariant> = { safety: "safety", high: "warn", normal: "neutral", low: "neutral" };

export function WarningBadge({ kind }: { kind: WarningKind }) {
  return (
    <Badge variant={SEVERITY_BADGE[severity(kind)]} keepCase>
      <Icon name={WARNING_ICONS[kind]} size={16} />
      {WARNING_LABELS[kind]}
    </Badge>
  );
}

export function TeamList({
  teams,
  event,
  game,
  selected,
  onOpen,
}: {
  teams: OverviewTeam[];
  event: EventDto;
  game: Game | null;
  selected: string | null;
  onOpen: (teamId: string) => void;
}) {
  const now = useNow();
  if (!teams.length) {
    return (
      <EmptyState icon="users" title="Noch keine Teams" variant="inline">
        Teams treten mit dem Event-Code <span class="mono">{event.join.code}</span> in der App bei.
      </EmptyState>
    );
  }
  return (
    <div class="team-list-wrap">
      <ul class="list team-list" aria-label="Teams">
        {sortTeams(teams).map((t) => {
          const rest = remaining(game, event, { startedAt: t.startedAt, finishedAt: t.finishedAt, timePenalty: t.progress.timePenalty }, now);
          const p = t.progress;
          const sos = t.openSos > 0;
          const kinds = [...new Set(sortWarnings(t.warnings).map((w) => w.kind))].filter((k) => k !== "sos");
          const missing = event.supervisorRequired && !t.supervisorPresent;
          const share = p.stations > 0 ? Math.round((p.solved / p.stations) * 100) : 0;
          return (
            <li key={t.id}>
              <button type="button" class={`team-row${sos ? " sos" : ""}${t.id === selected ? " selected" : ""}`} aria-pressed={t.id === selected} onClick={() => onOpen(t.id)}>
                <span class="tr-head">
                  <TeamDot color={t.color} id={t.id} />
                  <strong class="tr-name">{t.name}</strong>
                  {p.rank !== undefined && (
                    <span class="tr-rank num">
                      <Icon name="trophy" size={16} />
                      <span class="sr-only">Rang </span>
                      {p.rank}
                    </span>
                  )}
                </span>
                <span class="tr-progress">
                  <span class={`progress${t.finishedAt ? " is-done" : ""}`} aria-hidden="true">
                    <span style={{ width: `${share}%` }} />
                  </span>
                  <span class="progress-label">
                    {p.solved}/{p.stations} Stationen
                  </span>
                </span>
                <span class="tr-meta">
                  <span class="tr-m">
                    <Icon name="star" size={16} />
                    <span class="num">{p.points}</span> Punkte
                  </span>
                  {p.totalFragments > 0 && (
                    <span class="tr-m">
                      <Icon name="key" size={16} />
                      <span class="num">
                        {p.fragments}/{p.totalFragments}
                      </span>{" "}
                      Fragmente
                    </span>
                  )}
                  {rest !== null && !t.finishedAt && (
                    <span class={`tr-m${rest < 300 ? " is-low" : ""}`}>
                      <Icon name="clock" size={16} />
                      <span class="num">{formatDuration(rest)}</span> übrig
                    </span>
                  )}
                  <span class="tr-m">
                    <Icon name="signal" size={16} />
                    {formatRelative(t.lastSeenAt, now)}
                  </span>
                  <span class="tr-m">
                    <Icon name={t.battery !== null && t.battery < 0.2 ? "battery-low" : "battery"} size={16} />
                    {formatBattery(t.battery)}
                  </span>
                  {p.hintsUsed > 0 && <span class="tr-m">{plural(p.hintsUsed, "Hinweis", "Hinweise")}</span>}
                </span>
                {(sos || t.finishedAt || t.arrivedAt || missing || kinds.length > 0) && (
                  <span class="tr-badges">
                    {sos && (
                      <Badge variant="safety" dot>
                        SOS
                      </Badge>
                    )}
                    {t.finishedAt && (
                      <Badge variant="ok">
                        <Icon name="check" size={16} />
                        Im Ziel
                      </Badge>
                    )}
                    {t.arrivedAt && (
                      <Badge variant="info">
                        <Icon name="flag" size={16} />
                        Am Sammelpunkt
                      </Badge>
                    )}
                    {missing && (
                      <Badge variant="warn">
                        <Icon name="user" size={16} />
                        Betreuung fehlt
                      </Badge>
                    )}
                    {kinds.map((k) => (
                      <WarningBadge key={k} kind={k} />
                    ))}
                  </span>
                )}
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

const ACTION_LABELS: Record<QuickAction, { label: string; icon: IconName }> = {
  sos: { label: "Zum SOS", icon: "alert-circle" },
  team: { label: "Team öffnen", icon: "users" },
  message: { label: "Nachricht senden", icon: "radio" },
  hint: { label: "Hinweis senden", icon: "lightbulb" },
  review: { label: "Prüfen", icon: "camera" },
  map: { label: "Auf der Karte zeigen", icon: "pin" },
};

/** Warnungen des Assistenten: eine Zeile je Warnung, die Handlungen im Menü. */
export function WarningList({ warnings, ui, canMessage, canReview }: { warnings: Warning[]; ui: TeamUi; canMessage: boolean; canReview: boolean }) {
  const list = sortWarnings(warnings);
  if (!list.length) {
    return (
      <p class="warn-empty">
        <Icon name="check-circle" size={16} />
        Keine Warnungen. Alles ruhig.
      </p>
    );
  }
  const run = (w: Warning, a: QuickAction) => {
    if (a === "sos") ui.openSos();
    else if (a === "team" && w.teamId) ui.openTeam(w.teamId);
    else if (a === "message" && w.teamId) ui.openRadio(w.teamId);
    else if (a === "hint" && w.teamId) ui.openRadio(w.teamId, "hint");
    else if (a === "review") ui.openReviews();
    else if (a === "map") {
      if (w.teamId) ui.focusTeam(w.teamId);
      else if (w.stationId) ui.focusStation(w.stationId);
    }
  };
  const allowed = (w: Warning, a: QuickAction) => {
    if ((a === "message" || a === "hint") && !canMessage) return false;
    if (a === "review" && !canReview) return false;
    if ((a === "team" || a === "message" || a === "hint") && !w.teamId) return false;
    return true;
  };
  return (
    <ul class="list warn-list" aria-label="Warnungen">
      {list.map((w, i) => {
        const items: MenuEntry[] = quickActions(w)
          .filter((a) => allowed(w, a))
          .map((a) => ({ id: a, label: ACTION_LABELS[a].label, icon: ACTION_LABELS[a].icon, onSelect: () => run(w, a) }));
        const sev = severity(w.kind);
        return (
          <li key={`${w.kind}-${w.teamId ?? ""}-${w.stationId ?? ""}-${w.zoneId ?? ""}-${i}`} class={`warn warn-${sev}`}>
            <Icon name={WARNING_ICONS[w.kind]} size={16} class="warn-icon" />
            <span class="warn-text" title={`${WARNING_LABELS[w.kind]}: ${w.message}`}>
              <span class="sr-only">{WARNING_LABELS[w.kind]}: </span>
              {w.message}
            </span>
            {items.length > 0 && <Menu items={items} label={`Aktionen: ${w.message}`} icon="more" size="sm" />}
          </li>
        );
      })}
    </ul>
  );
}

/** Spalte „Teams“: Teamliste zuerst, darunter die Warnungen des Assistenten. */
export function TeamsPanel({
  teams,
  event,
  game,
  selected,
  warnings,
  ui,
  canMessage,
  canReview,
}: {
  teams: OverviewTeam[];
  event: EventDto;
  game: Game | null;
  selected: string | null;
  warnings: Warning[];
  ui: TeamUi;
  canMessage: boolean;
  canReview: boolean;
}) {
  const section = (id: string, title: string, count: number | null, body: ComponentChildren) => (
    <section class="tp-section" aria-labelledby={id}>
      <h2 id={id} class="tp-title">
        {title}
        {count !== null && <Count value={count} tone={id === "assist-title" && count > 0 ? "on" : undefined} />}
      </h2>
      {body}
    </section>
  );
  return (
    <div class="teams-panel">
      {section("teams-title", "Teams", teams.length, <TeamList teams={teams} event={event} game={game} selected={selected} onOpen={ui.openTeam} />)}
      {section("assist-title", "Assistent", warnings.length, <WarningList warnings={warnings} ui={ui} canMessage={canMessage} canReview={canReview} />)}
    </div>
  );
}
