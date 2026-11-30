/** Event-Leiste des Leitstands: Name, Status, Uhr, Verbindung und Spielsteuerung in einer Zeile. */

import { useState } from "preact/hooks";
import { formatDuration, text } from "../../lib/format.ts";
import type { LiveState } from "../../lib/live.ts";
import { can } from "../../lib/roles.ts";
import { href, navigate } from "../../lib/router.ts";
import { api, errorText, notify } from "../../lib/session.ts";
import { eventElapsed, isPaused, remaining, timeLimit } from "../../lib/time.ts";
import type { EventAction, EventDto, Game, Role } from "../../lib/types.ts";
import { Button, Link, Menu, StatusBadge, StatusDot, Tooltip, buttonClass, confirm, useNow, type MenuEntry } from "../../ui/components.tsx";
import { Icon } from "../../ui/icons.tsx";

export const LIVE_LABELS: Record<LiveState, string> = {
  connecting: "Verbinde …",
  open: "Live verbunden",
  closed: "Getrennt, verbinde neu",
  denied: "Kein Live-Zugang",
};

export function Connection({ live }: { live: LiveState }) {
  const lost = live === "closed" || live === "denied";
  return (
    <span class={`conn ${live}`} role="status" aria-live="polite">
      {lost ? <Icon name="wifi-off" size={16} /> : <StatusDot tone={live === "open" ? "ok" : "info"} />}
      <span class="conn-text">{LIVE_LABELS[live]}</span>
    </span>
  );
}

/** Restzeit bei globalem Limit, sonst Laufzeit des Events. */
export function EventClock({ event, game }: { event: EventDto; game: Game | null }) {
  const now = useNow();
  const { limit, duration } = timeLimit(game);
  const rest = limit === "global" ? remaining(game, event, null, now) : null;
  const elapsed = eventElapsed(event, now);
  // Bei Pause und Rückruf steht die Uhr; das soll man sehen.
  const stopped = isPaused(event);
  if (rest !== null) {
    return (
      <span class={`clock${rest < 600 ? " low" : ""}${stopped ? " stopped" : ""}`}>
        <span class="clock-label">{stopped ? "Restzeit, angehalten" : "Restzeit"}</span>
        <span class="clock-value num">{formatDuration(rest)}</span>
      </span>
    );
  }
  return (
    <span class={`clock${stopped ? " stopped" : ""}`}>
      <span class="clock-label">
        {event.status === "draft" ? "Noch nicht gestartet" : stopped ? "Laufzeit, angehalten" : "Laufzeit"}
        {limit === "per_team" && duration ? <span class="clock-extra"> · je Team {formatDuration(duration)}</span> : null}
      </span>
      <span class="clock-value num">{elapsed === null ? "–:––" : formatDuration(elapsed)}</span>
    </span>
  );
}

export function ControlHeader({
  event,
  game,
  role,
  live,
  onChanged,
  simpleView,
}: {
  event: EventDto;
  game: Game | null;
  role: Role | undefined;
  live: LiveState;
  onChanged: (e: EventDto) => void;
  /** Betreuung: Wechsel zur einfachen Ansicht anbieten */
  simpleView?: boolean;
}) {
  const [busy, setBusy] = useState<EventAction | null>(null);
  const manage = can(role, "event.manage");

  const run = async (action: EventAction, reason?: string) => {
    setBusy(action);
    try {
      onChanged(await api.eventAction(event.id, action, reason));
    } catch (err) {
      notify(errorText(err), "error");
    } finally {
      setBusy(null);
    }
  };

  const recall = async () => {
    const answer = await confirm({
      title: "Alle zurück zum Sammelpunkt?",
      body: (
        <>
          <p>Das Spiel wird angehalten. Alle Teams bekommen sofort den Rückruf mit Weg zum Sammelpunkt.</p>
          <p class="muted small">Mit „Fortsetzen“ geht das Spiel danach weiter.</p>
        </>
      ),
      confirm: "Rückruf senden",
      safety: true,
      input: { label: "Grund (geht an alle Teams)", placeholder: "z. B. Gewitter zieht auf", multiline: true },
    });
    if (answer.ok) await run("recall", answer.value || undefined);
  };

  const end = async () => {
    const answer = await confirm({
      title: event.status === "draft" ? "Event absagen?" : "Event beenden?",
      body: <p>Danach können Teams nicht mehr spielen und nicht mehr beitreten. Rangliste und Logbuch bleiben.</p>,
      confirm: event.status === "draft" ? "Absagen" : "Beenden",
    });
    if (answer.ok) await run("end");
  };

  const start = async () => {
    const answer = await confirm({
      title: "Event starten?",
      body: <p>Die Uhr läuft los, Teams können Stationen auslösen.</p>,
      confirm: "Starten",
    });
    if (answer.ok) await run("start");
  };

  const s = event.status;
  const more: MenuEntry[] = [
    ...(simpleView ? [{ id: "simple", label: "Einfache Ansicht", icon: "users" as const, onSelect: () => navigate(href("supervisor", { eventId: event.id })) }] : []),
    ...(manage && s !== "ended" ? [{ id: "end", label: s === "draft" ? "Event absagen" : "Event beenden", icon: "stop" as const, danger: true, disabled: !!busy, onSelect: () => void end() }] : []),
  ];

  return (
    <header class="eventbar">
      <div class="eb-id">
        <Tooltip text="Zu den Event-Details">
          <Link to={href("event", { eventId: event.id })} class={buttonClass({ variant: "ghost", size: "sm", icon: true })} aria-label="Event-Details">
            <Icon name="back" size={16} />
          </Link>
        </Tooltip>
        <div class="eb-title">
          <h1 title={event.name}>{event.name}</h1>
          <span class="eb-game" title={text(event.gameTitle)}>
            {text(event.gameTitle)}
          </span>
        </div>
        <span class="control-status eb-badge">
          <StatusBadge status={s} />
        </span>
      </div>
      <div class="eb-status">
        <EventClock event={event} game={game} />
        <Connection live={live} />
      </div>
      <div class="control-actions eb-actions" role="group" aria-label="Spielsteuerung">
        {manage && s === "draft" && (
          <Button variant="primary" icon="play" disabled={!!busy} loading={busy === "start"} onClick={() => void start()}>
            Start
          </Button>
        )}
        {manage && s === "running" && (
          <Button icon="pause" class="eb-pause" aria-label="Pause" disabled={!!busy} loading={busy === "pause"} onClick={() => void run("pause")}>
            <span class="eb-label">Pause</span>
          </Button>
        )}
        {manage && (s === "paused" || s === "recalled") && (
          <Button variant="primary" icon="play" disabled={!!busy} loading={busy === "resume"} onClick={() => void run("resume")}>
            Fortsetzen
          </Button>
        )}
        {manage && (s === "running" || s === "paused") && (
          <Button variant="safety" icon="flag" disabled={!!busy} onClick={() => void recall()}>
            Rückruf
          </Button>
        )}
        {more.length > 0 && <Menu items={more} label="Weitere Aktionen" icon="more" />}
      </div>
    </header>
  );
}
