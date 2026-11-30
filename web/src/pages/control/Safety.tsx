/** Sicherheitsband ganz oben im Leitstand: offene SOS und laufender Rückruf (hier und bei Sperrzonen gilt --safety). */

import { useState } from "preact/hooks";
import { formatClock, formatCoord, formatRelative, text } from "../../lib/format.ts";
import { can } from "../../lib/roles.ts";
import { api, errorText, notify } from "../../lib/session.ts";
import type { EventDto, Game, OverviewTeam, Role, Sos } from "../../lib/types.ts";
import { Badge, Button, TeamDot, useNow } from "../../ui/components.tsx";
import { Icon } from "../../ui/icons.tsx";

const CHANNELS: Record<Sos["channel"], string> = { app: "App", deferred: "App, nachgereicht", sms: "SMS", lora: "LoRa" };

export function SosPanel({
  sos,
  teams,
  role,
  eventId,
  onChanged,
  onFocus,
  onOpenTeam,
  large,
}: {
  sos: Sos[];
  teams: OverviewTeam[];
  role: Role | undefined;
  eventId: string;
  onChanged: () => void;
  onFocus?: (lat: number, lon: number) => void;
  onOpenTeam?: (teamId: string) => void;
  /** Große Ziele fürs Handy (Betreuer-Ansicht) */
  large?: boolean;
}) {
  const now = useNow(15_000);
  const [busy, setBusy] = useState<string | null>(null);
  const open = sos.filter((s) => !s.resolved_at);
  if (!open.length) return null;
  const review = can(role, "event.review");
  const size = large ? "lg" : "md";

  const act = async (s: Sos, action: "ack" | "resolve") => {
    setBusy(s.id + action);
    try {
      await api.sosAction(eventId, s.id, action);
      notify(action === "ack" ? `SOS von ${s.team_name} bestätigt` : `SOS von ${s.team_name} erledigt`, "ok");
      onChanged();
    } catch (err) {
      notify(errorText(err), "error");
    } finally {
      setBusy(null);
    }
  };

  return (
    <section class="safety-box sos-panel" aria-labelledby="sos-title" role="alert">
      <h2 id="sos-title" class="safety-title">
        <Icon name="alert-circle" size={20} />
        SOS · {open.length} offen
      </h2>
      <ul class="list sos-list">
        {open.map((s) => {
          const team = teams.find((t) => t.id === s.team_id);
          const hasPos = s.lat !== null && s.lon !== null;
          return (
            <li key={s.id} class="sos-item">
              <div class="sos-main">
                <div class="sos-top">
                  {team && <TeamDot color={team.color} id={team.id} />}
                  <strong class="sos-team">{s.team_name}</strong>
                  {s.acknowledged_at ? (
                    <Badge variant="neutral">
                      <Icon name="check" size={16} />
                      Bestätigt
                    </Badge>
                  ) : (
                    <Badge variant="safety" dot>
                      Neu
                    </Badge>
                  )}
                  <span class="sos-when">
                    <span class="num">{formatClock(s.client_time)}</span> Uhr · {formatRelative(s.client_time, now)} · {CHANNELS[s.channel]}
                  </span>
                </div>
                {s.message && <p class="sos-message">„{s.message}“</p>}
                <div class="sos-links">
                  {hasPos ? (
                    <>
                      {onFocus && (
                        <Button size="sm" icon="pin" onClick={() => onFocus(s.lat!, s.lon!)}>
                          Auf der Karte
                        </Button>
                      )}
                      <a class="btn btn--secondary btn--sm" href={`https://www.openstreetmap.org/?mlat=${s.lat}&mlon=${s.lon}#map=18/${s.lat}/${s.lon}`} target="_blank" rel="noopener">
                        <Icon name="external" size={16} />
                        <span class="num">
                          {formatCoord(s.lat!, s.lon!)}
                          {s.accuracy ? ` ± ${Math.round(s.accuracy)} m` : ""}
                        </span>
                      </a>
                    </>
                  ) : (
                    <span class="sos-nopos">
                      <Icon name="crosshair" size={16} />
                      Ohne Position
                    </span>
                  )}
                  {s.emergency_phone && (
                    <a class="btn btn--secondary btn--sm" href={`tel:${s.emergency_phone.replace(/[^+\d]/g, "")}`}>
                      <Icon name="phone" size={16} />
                      <span class="num">{s.emergency_phone}</span>
                    </a>
                  )}
                  {onOpenTeam && (
                    <Button size="sm" icon="users" onClick={() => onOpenTeam(s.team_id)}>
                      Team öffnen
                    </Button>
                  )}
                </div>
                {s.acknowledged_at && (
                  <p class="sos-ack">
                    Bestätigt {s.acknowledged_by_name ? `von ${s.acknowledged_by_name} ` : ""}um {formatClock(s.acknowledged_at)} Uhr
                  </p>
                )}
              </div>
              {review && (
                <div class="sos-actions">
                  {!s.acknowledged_at && (
                    <Button variant="safety" size={size} icon="check" loading={busy === s.id + "ack"} disabled={!!busy} onClick={() => void act(s, "ack")}>
                      Bestätigen
                    </Button>
                  )}
                  <Button size={size} icon="check-circle" loading={busy === s.id + "resolve"} disabled={!!busy} onClick={() => void act(s, "resolve")}>
                    Erledigt
                  </Button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
  );
}

export function RecallBanner({ event, game, teams }: { event: EventDto; game: Game | null; teams: OverviewTeam[] }) {
  if (event.status !== "recalled") return null;
  const arrived = teams.filter((t) => t.arrivedAt);
  const missing = teams.filter((t) => !t.arrivedAt);
  const point = game ? text(game.field.assemblyPoint.name, game.meta.languages[0] ?? "de") : "";
  const share = teams.length ? Math.round((arrived.length / teams.length) * 100) : 0;
  return (
    <section class="safety-box recall" aria-labelledby="recall-title" role="status">
      <h2 id="recall-title" class="safety-title">
        <Icon name="flag" size={20} />
        Rückruf aktiv{point ? ` · ${point}` : ""}
      </h2>
      <div class="recall-body">
        <p>
          <strong class="num">
            {arrived.length} von {teams.length}
          </strong>{" "}
          Teams am Sammelpunkt.
          {missing.length > 0 && <> Unterwegs: {missing.map((t) => t.name).join(", ")}.</>}
        </p>
        <span class="progress recall-bar" aria-hidden="true">
          <span style={{ width: `${share}%` }} />
        </span>
      </div>
    </section>
  );
}
