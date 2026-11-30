/**
 * Betreuer-Ansicht fürs Handy: Teams, SOS, Funk, Prüfungen und Karte, ohne Eingriffe.
 * Große Ziele, untere Reiterleiste. Knöpfe erscheinen nur mit dem passenden Recht (wie im Server, lib/roles.ts).
 */

import "./control.css";
import { useState } from "preact/hooks";
import type { TeamPatch } from "../../lib/api.ts";
import { formatBattery, formatDuration, formatRelative } from "../../lib/format.ts";
import { can } from "../../lib/roles.ts";
import { href, setQuery, useLocation } from "../../lib/router.ts";
import { api, errorText, notify } from "../../lib/session.ts";
import { remaining } from "../../lib/time.ts";
import type { OverviewTeam } from "../../lib/types.ts";
import { severity, sortWarnings } from "../../lib/warnings.ts";
import { Badge, Button, ButtonLink, EmptyState, ErrorState, Skeleton, StatusBadge, Tabs, TeamDot, useNow, useTitle, type TabDef } from "../../ui/components.tsx";
import { Icon } from "../../ui/icons.tsx";
import { MapView } from "./Control.tsx";
import { Connection, EventClock } from "./Header.tsx";
import { Radio, useUnread, type SendKind, type Thread } from "./Radio.tsx";
import { pendingReviews, Reviews } from "./Reviews.tsx";
import { RecallBanner, SosPanel } from "./Safety.tsx";
import { sortTeams, WARNING_ICONS } from "./Teams.tsx";
import { isFatal, useControl } from "./useControl.ts";

type Tab = "teams" | "funk" | "pruefungen" | "karte";

export function SupervisorPage({ eventId }: { eventId: string }) {
  const control = useControl(eventId);
  const { state } = control;
  const loc = useLocation();
  const [radioPreset, setRadioPreset] = useState<{ thread: Thread; kind: SendKind; key: number } | null>(null);
  const [focus, setFocus] = useState<{ lat: number; lon: number; key: number } | null>(null);
  const unread = useUnread(state.messages);
  // Offene SOS stehen vorne im Titel, damit sie auch im Hintergrund-Tab auffallen.
  const openSos = state.sos.filter((s) => !s.resolved_at).length;
  useTitle(`${openSos ? `SOS (${openSos}) · ` : ""}${state.event ? `Betreuung ${state.event.name}` : "Betreuung"}`);

  if (!state.event) {
    return (
      <div class="supervisor">
        {state.error ? (
          <ErrorState title="Event nicht geladen" error={state.error} retry={isFatal(state.error) ? undefined : () => void control.reload()} />
        ) : (
          <div class="stack" aria-busy="true" aria-label="Lade Event …">
            <Skeleton shape="title" width="60%" />
            <Skeleton shape="block" height="96px" />
            <Skeleton shape="block" height="96px" />
          </div>
        )}
      </div>
    );
  }
  const event = state.event;
  const role = state.role;
  const tab = (loc.query.get("tab") as Tab | null) ?? "teams";
  const setTab = (t: Tab) => setQuery({ tab: t });
  const openRadio = (teamId: string) => {
    setRadioPreset({ thread: teamId, kind: "chat", key: Date.now() });
    setTab("funk");
  };
  const focusOn = (lat: number, lon: number) => {
    setFocus({ lat, lon, key: Date.now() });
    setTab("karte");
  };

  const tabs: TabDef<Tab>[] = [
    { id: "teams", label: "Teams", icon: "users", count: state.teams.length },
    { id: "funk", label: "Funk", icon: "radio", count: unread, countClass: "on" },
    { id: "pruefungen", label: "Prüfungen", icon: "camera", count: pendingReviews(state.teams).length, countClass: "on" },
    ...(can(role, "event.positions") ? [{ id: "karte" as const, label: "Karte", icon: "map" as const }] : []),
  ];

  return (
    <div class="supervisor">
      <header class="sv-head">
        <div class="sv-title">
          <h1 title={event.name}>{event.name}</h1>
          <StatusBadge status={event.status} />
        </div>
        <div class="sv-sub">
          <EventClock event={event} game={state.game} />
          <Connection live={state.live} />
          {/* Betreuung mit Tablet will manchmal die große Karte; die volle Ansicht zeigt trotzdem nur, was sie darf. */}
          <ButtonLink to={href("control", { eventId }, { voll: "1" })} size="sm" variant="ghost" icon="external-link">
            {role === "supervisor" ? "Volle Ansicht" : "Leitstand"}
          </ButtonLink>
        </div>
      </header>
      {state.error && !isFatal(state.error) ? <ErrorState title="Verbindung gestört" error={state.error} retry={() => void control.reload()} /> : null}
      <div class="control-safety">
        <SosPanel large sos={state.sos} teams={state.teams} role={role} eventId={eventId} onChanged={() => void control.reloadSos()} onFocus={can(role, "event.positions") ? focusOn : undefined} />
        <RecallBanner event={event} game={state.game} teams={state.teams} />
      </div>
      <div class="sv-tabbar">
        <Tabs tabs={tabs} value={tab} onChange={setTab} label="Betreuer-Ansicht" />
      </div>
      <div class="sv-body" role="tabpanel" aria-labelledby={`tab-${tab}`}>
        {tab === "teams" &&
          (!state.loaded ? (
            <div class="stack" aria-busy="true">
              <Skeleton shape="block" height="140px" />
              <Skeleton shape="block" height="140px" />
            </div>
          ) : state.teams.length ? (
            <ul class="list sv-teams">
              {sortTeams(state.teams).map((t) => (
                <SupervisorTeam key={t.id} team={t} eventId={eventId} control={control} onMessage={() => openRadio(t.id)} onFocus={focusOn} />
              ))}
            </ul>
          ) : (
            <EmptyState icon="users" title="Noch keine Teams">
              Teams treten mit dem Code <span class="mono">{event.join.code}</span> in der App bei.
            </EmptyState>
          ))}
        {tab === "funk" && (
          <Radio
            eventId={eventId}
            game={state.game}
            teams={state.teams}
            messages={state.messages}
            canSend={can(role, "event.message")}
            preset={radioPreset}
            onSent={() => void control.reloadMessages()}
          />
        )}
        {tab === "pruefungen" && (
          <Reviews eventId={eventId} game={state.game} teams={state.teams} canReview={can(role, "event.review")} uploadTick={state.uploadTick} onDone={() => void control.reloadOverview()} />
        )}
        {tab === "karte" && (
          <div class="map-tab">
            <MapView game={state.game} teams={state.teams} sos={state.sos} selected={null} track={null} focus={focus} onSelect={() => setTab("teams")} />
          </div>
        )}
      </div>
    </div>
  );
}

function SupervisorTeam({
  team,
  eventId,
  control,
  onMessage,
  onFocus,
}: {
  team: OverviewTeam;
  eventId: string;
  control: ReturnType<typeof useControl>;
  onMessage: () => void;
  onFocus: (lat: number, lon: number) => void;
}) {
  const { state } = control;
  const now = useNow(5000);
  const [open, setOpen] = useState(false);
  const [phone, setPhone] = useState<string | null | undefined>(undefined);
  const [busy, setBusy] = useState(false);
  const role = state.role;
  const event = state.event!;
  const p = team.progress;
  const rest = remaining(state.game, event, { startedAt: team.startedAt, finishedAt: team.finishedAt, timePenalty: p.timePenalty }, now);

  const patchTeam = async (patch: TeamPatch, done: string) => {
    setBusy(true);
    try {
      await api.updateTeam(eventId, team.id, patch);
      notify(done, "ok");
      await control.reloadOverview();
    } catch (err) {
      notify(errorText(err), "error");
    } finally {
      setBusy(false);
    }
  };

  const toggle = async () => {
    setOpen(!open);
    // Notfallnummer gibt es nur im Team-Detail (mit Prüfrecht).
    if (!open && phone === undefined && can(role, "event.review")) {
      api
        .team(eventId, team.id)
        .then((d) => setPhone(d.emergencyPhone ?? null))
        .catch(() => setPhone(null));
    }
  };

  const warns = sortWarnings(team.warnings);
  const share = p.stations > 0 ? Math.round((p.solved / p.stations) * 100) : 0;
  return (
    <li class={`sv-team${team.openSos ? " sos" : ""}`}>
      <button type="button" class="sv-team-head" aria-expanded={open} onClick={() => void toggle()}>
        <TeamDot color={team.color} id={team.id} />
        <strong class="sv-name">{team.name}</strong>
        {team.openSos > 0 && (
          <Badge variant="safety" dot>
            SOS
          </Badge>
        )}
        {team.arrivedAt && (
          <Badge variant="info">
            <Icon name="flag" size={16} />
            Am Sammelpunkt
          </Badge>
        )}
        <span class="spacer" />
        <Icon name={open ? "chevron-up" : "chevron-down"} size={20} />
      </button>
      <div class="sv-prog">
        <span class={`progress${team.finishedAt ? " is-done" : ""}`} aria-hidden="true">
          <span style={{ width: `${share}%` }} />
        </span>
        <span class="progress-label">
          {p.solved}/{p.stations} Stationen
        </span>
      </div>
      <div class="sv-team-meta">
        <span class="sv-m">
          <Icon name="signal" size={16} />
          Kontakt {formatRelative(team.lastSeenAt, now)}
        </span>
        <span class="sv-m">
          <Icon name={team.battery !== null && team.battery < 0.2 ? "battery-low" : "battery"} size={16} />
          Akku {formatBattery(team.battery)}
        </span>
        {rest !== null && !team.finishedAt && (
          <span class="sv-m">
            <Icon name="clock" size={16} />
            <span class="num">{formatDuration(rest)}</span> übrig
          </span>
        )}
        {event.supervisorRequired && !team.supervisorPresent && (
          <Badge variant="warn">
            <Icon name="user" size={16} />
            Betreuung fehlt
          </Badge>
        )}
      </div>
      {warns.length > 0 && (
        <ul class="list sv-warns">
          {warns.map((w, i) => (
            <li key={i} class={`warn warn-${severity(w.kind)}`}>
              <Icon name={WARNING_ICONS[w.kind]} size={16} class="warn-icon" />
              <span class="warn-text sv-warn-text">{w.message}</span>
            </li>
          ))}
        </ul>
      )}
      <div class="sv-actions">
        {can(role, "event.message") && (
          <Button size="lg" icon="radio" onClick={onMessage}>
            Nachricht
          </Button>
        )}
        {can(role, "event.review") && !team.supervisorPresent && (
          <Button size="lg" variant="primary" icon="check" disabled={busy} onClick={() => void patchTeam({ supervisorPresent: true }, `Betreuer für ${team.name} bestätigt`)}>
            Betreuer bestätigen
          </Button>
        )}
        {can(role, "event.review") && !team.arrivedAt && (
          <Button size="lg" icon="flag" disabled={busy} onClick={() => void patchTeam({ arrived: true }, `${team.name} am Sammelpunkt`)}>
            Angekommen
          </Button>
        )}
        {team.position && can(role, "event.positions") && (
          <Button size="lg" icon="pin" onClick={() => onFocus(team.position!.lat, team.position!.lon)}>
            Karte
          </Button>
        )}
      </div>
      {open && (
        <dl class="kv sv-detail">
          <dt>Punkte</dt>
          <dd class="num">
            {p.points}
            {p.rank !== undefined ? ` · Rang ${p.rank}` : ""}
          </dd>
          {p.totalFragments > 0 && (
            <>
              <dt>Fragmente</dt>
              <dd class="num">
                {p.fragments}/{p.totalFragments}
              </dd>
            </>
          )}
          <dt>Hinweise</dt>
          <dd class="num">{p.hintsUsed}</dd>
          <dt>Mitglieder</dt>
          <dd>{team.members.join(", ") || "–"}</dd>
          {phone !== undefined && (
            <>
              <dt>Notfall</dt>
              <dd>
                {phone ? (
                  <a class="btn btn--secondary" href={`tel:${phone.replace(/[^+\d]/g, "")}`}>
                    <Icon name="phone" size={20} />
                    <span class="num">{phone}</span>
                  </a>
                ) : (
                  "nicht angegeben"
                )}
              </dd>
            </>
          )}
        </dl>
      )}
    </li>
  );
}
