/** Ein Team im Detail: Spielstand, Eingriffe, Betreuung, Sammelpunkt und Aktionsprotokoll. */

import { useEffect, useState } from "preact/hooks";
import type { StaffActionType, TeamPatch } from "../../lib/api.ts";
import { formatBattery, formatClock, formatClockSeconds, formatDateTime, formatDuration, formatRelative, formatSpan, plural, text } from "../../lib/format.ts";
import { itemName, stationName } from "../../lib/game.ts";
import { ACTION_LABELS, detailText, REASON_LABELS, VERDICT_LABELS } from "../../lib/labels.ts";
import { can } from "../../lib/roles.ts";
import { api, errorText, notify } from "../../lib/session.ts";
import { remaining } from "../../lib/time.ts";
import type { EventDto, Game, OverviewTeam, Role, TeamDetail as Detail } from "../../lib/types.ts";
import { Badge, Button, Card, EmptyState, ErrorState, Field, IconButton, Input, Select, Skeleton, Stat, StatGrid, TeamDot, confirm, useNow, type BadgeVariant } from "../../ui/components.tsx";
import { Icon } from "../../ui/icons.tsx";

export interface DetailUi {
  openRadio: (teamId: string, kind?: "chat" | "hint") => void;
  openSound: (teamId: string) => void;
  close: () => void;
  trackShown: boolean;
  toggleTrack: () => void;
}

type StationStatus = { label: string; variant: BadgeVariant; icon?: "check" | "clock" | "lock" | "bolt" };

function stationStatus(id: string, d: Detail): StationStatus {
  const st = d.state;
  if (st.solved.includes(id)) return { label: "Gelöst", variant: "ok", icon: "check" };
  if (st.pendingReviews.includes(id)) return { label: "Prüfung offen", variant: "warn", icon: "clock" };
  if (st.locked.includes(id)) return { label: "Gesperrt", variant: "neutral", icon: "lock" };
  if (st.triggered.includes(id)) return { label: "Ausgelöst", variant: "info", icon: "bolt" };
  return { label: "Offen", variant: "neutral" };
}

export function TeamDetail({
  eventId,
  team,
  event,
  game,
  role,
  tick,
  ui,
}: {
  eventId: string;
  team: OverviewTeam;
  event: EventDto;
  game: Game | null;
  role: Role | undefined;
  tick: number;
  ui: DetailUi;
}) {
  const [detail, setDetail] = useState<Detail | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [busy, setBusy] = useState(false);
  const now = useNow(5000);

  const load = () =>
    api
      .team(eventId, team.id)
      .then((d) => {
        setDetail(d);
        setError(null);
      })
      .catch(setError);

  useEffect(() => {
    setDetail(null);
  }, [team.id]);
  useEffect(() => {
    void load();
  }, [team.id, tick]);

  const intervene = can(role, "event.intervene");
  const review = can(role, "event.review");
  const lang = game?.meta.languages[0] ?? "de";

  const patchTeam = async (p: TeamPatch, done: string) => {
    setBusy(true);
    try {
      await api.updateTeam(eventId, team.id, p);
      notify(done, "ok");
      await load();
    } catch (err) {
      notify(errorText(err), "error");
    } finally {
      setBusy(false);
    }
  };

  const staff = async (type: StaffActionType, payload: Record<string, unknown>, note?: string) => {
    setBusy(true);
    try {
      const r = await api.staffAction(eventId, team.id, type, payload, note);
      const o = r.outcome;
      const detail = detailText(type, payload, game);
      if (o && o.status !== "ok") notify(`${team.name}: ${ACTION_LABELS[type]} abgelehnt – ${REASON_LABELS[o.reason ?? "unknown"] ?? o.reason}`, "warn");
      else notify(`${team.name}: ${ACTION_LABELS[type]}${detail ? ` – ${detail}` : ""}`, "ok");
      await load();
    } catch (err) {
      notify(errorText(err), "error");
    } finally {
      setBusy(false);
    }
  };

  const rest = remaining(game, event, { startedAt: team.startedAt, finishedAt: team.finishedAt, timePenalty: team.progress.timePenalty }, now);
  const d = detail;

  const p = team.progress;
  return (
    <article class="team-detail" aria-labelledby="team-title">
      <header class="td-head">
        <TeamDot color={team.color} id={team.id} />
        <h2 id="team-title" class="td-name">
          {team.name}
        </h2>
        {team.openSos > 0 && (
          <Badge variant="safety" dot>
            SOS
          </Badge>
        )}
        {team.finishedAt && (
          <Badge variant="ok">
            <Icon name="check" size={16} />
            Im Ziel
          </Badge>
        )}
        <span class="spacer" />
        <IconButton label="Team schließen" icon="x" size="sm" onClick={ui.close} />
      </header>
      {team.members.length > 0 && <p class="td-members">{team.members.join(", ")}</p>}
      <div class="td-actions">
        {can(role, "event.message") && (
          <>
            <Button size="sm" icon="radio" onClick={() => ui.openRadio(team.id)}>
              Nachricht
            </Button>
            <Button size="sm" icon="lightbulb" onClick={() => ui.openRadio(team.id, "hint")}>
              Hinweis
            </Button>
            <Button size="sm" icon="sound" onClick={() => ui.openSound(team.id)}>
              Klang
            </Button>
          </>
        )}
        {can(role, "event.positions") && (
          <Button size="sm" icon="route" variant={ui.trackShown ? "primary" : "secondary"} aria-pressed={ui.trackShown} onClick={ui.toggleTrack}>
            Laufspur
          </Button>
        )}
      </div>

      <StatGrid>
        <Stat label="Punkte" value={p.points} delta={p.rank !== undefined ? { text: `Rang ${p.rank}`, icon: "trophy" } : undefined} />
        <Stat label="Stationen" value={`${p.solved}/${p.stations}`} unit="gelöst" />
        <Stat label={team.finishedAt ? "Im Ziel" : "Restzeit"} value={team.finishedAt ? `${formatClock(team.finishedAt)} Uhr` : rest !== null ? formatDuration(rest) : "–"} tone={rest !== null && rest < 300 && !team.finishedAt ? "warn" : undefined} />
        <Stat label="Hinweise" value={p.hintsUsed} />
      </StatGrid>

      <dl class="kv td-kv">
        {p.totalFragments > 0 && (
          <>
            <dt>Fragmente</dt>
            <dd class="num">
              {p.fragments} von {p.totalFragments}
            </dd>
          </>
        )}
        <dt>Zeitstrafe</dt>
        <dd class="num">{p.timePenalty ? formatSpan(p.timePenalty) : "keine"}</dd>
        {d && (
          <>
            <dt>Falsch</dt>
            <dd class="num">{plural(d.state.wrongAnswers, "Antwort", "Antworten")}</dd>
          </>
        )}
        <dt>Start</dt>
        <dd>{team.startedAt ? `${formatClock(team.startedAt)} Uhr` : "noch nicht"}</dd>
        <dt>Kontakt</dt>
        <dd>{formatRelative(team.lastSeenAt, now)}</dd>
        <dt>Lebenszeichen</dt>
        <dd>{formatRelative(team.lastHeartbeatAt, now)}</dd>
        <dt>Akku</dt>
        <dd>{formatBattery(team.battery)}</dd>
        {team.position && (
          <>
            <dt>Position</dt>
            <dd>
              {formatRelative(team.position.at, now)}
              {team.position.accuracy ? ` · ± ${Math.round(team.position.accuracy)} m` : ""}
            </dd>
          </>
        )}
        <dt>Betreuung</dt>
        <dd>{team.supervisorPresent ? "dabei" : event.supervisorRequired ? "fehlt (Pflicht)" : "nicht bestätigt"}</dd>
        <dt>Sammelpunkt</dt>
        <dd>{team.arrivedAt ? `angekommen ${formatClock(team.arrivedAt)} Uhr` : "–"}</dd>
        {d?.emergencyPhone !== undefined && (
          <>
            <dt>Notfallnummer</dt>
            <dd>
              {d.emergencyPhone ? (
                <a class="td-phone" href={`tel:${d.emergencyPhone.replace(/[^+\d]/g, "")}`}>
                  <Icon name="phone" size={16} />
                  <span class="num">{d.emergencyPhone}</span>
                </a>
              ) : (
                "nicht angegeben"
              )}
            </dd>
          </>
        )}
        {d?.deviceCode && (
          <>
            <dt>Gerätecode</dt>
            <dd class="mono">{d.deviceCode}</dd>
          </>
        )}
      </dl>

      {review && (
        <div class="td-actions">
          {team.supervisorPresent ? (
            <Button size="sm" disabled={busy} onClick={() => void patchTeam({ supervisorPresent: false }, "Betreuung zurückgenommen")}>
              Betreuung zurücknehmen
            </Button>
          ) : (
            <Button size="sm" variant="primary" icon="check" disabled={busy} onClick={() => void patchTeam({ supervisorPresent: true }, `Betreuer für ${team.name} bestätigt`)}>
              Betreuer bestätigen
            </Button>
          )}
          {team.arrivedAt ? (
            <Button size="sm" disabled={busy} onClick={() => void patchTeam({ arrived: false }, "Ankunft zurückgenommen")}>
              Ankunft zurücknehmen
            </Button>
          ) : (
            <Button size="sm" icon="flag" disabled={busy} onClick={() => void patchTeam({ arrived: true }, `${team.name} am Sammelpunkt`)}>
              Am Sammelpunkt
            </Button>
          )}
        </div>
      )}

      {error ? <ErrorState title="Details nicht geladen" error={error} retry={() => void load()} /> : null}
      {!d && !error && (
        <div class="stack tight" aria-busy="true">
          <Skeleton width="40%" />
          <Skeleton width="100%" height="120px" shape="block" />
        </div>
      )}
      {d && game && (
        <section class="td-section" aria-labelledby="stations-title">
          <h3 id="stations-title" class="td-h">
            Stationen
          </h3>
          <div class="table-wrap" data-density="compact">
            <table class="table">
              <thead>
                <tr>
                  <th>Station</th>
                  <th>Stand</th>
                  <th class="num">Hinweise</th>
                </tr>
              </thead>
              <tbody>
                {game.stations.map((s) => {
                  const st = stationStatus(s.id, d);
                  const hidden = s.visibility === "hidden" && !d.state.revealed.includes(s.id);
                  return (
                    <tr key={s.id}>
                      <td class="wrap-anywhere">{text(s.name, lang) || s.id}</td>
                      <td>
                        <Badge variant={st.variant}>
                          {st.icon && <Icon name={st.icon} size={16} />}
                          {hidden && st.label === "Offen" ? "Versteckt" : st.label}
                        </Badge>
                      </td>
                      <td class="num">
                        {d.state.hints[s.id] ?? 0}/{s.hints?.length ?? 0}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          {(d.state.items.length > 0 || d.state.fragments.length > 0) && (
            <p class="td-inv">
              {d.state.items.length > 0 && <>Gegenstände: {d.state.items.map((i) => itemName(game, i)).join(", ")}. </>}
              {d.state.fragments.length > 0 && <>Fragmente: {d.state.fragments.map((f) => game.fragments?.find((x) => x.id === f)?.value ?? f).join(" ")}</>}
            </p>
          )}
        </section>
      )}

      {d && game && (intervene || review) && <Interventions game={game} detail={d} intervene={intervene} busy={busy} onAction={staff} />}

      {d && (
        <section class="td-section" aria-labelledby="actions-title">
          <h3 id="actions-title" class="td-h">
            Aktionsprotokoll
          </h3>
          {d.actions.length === 0 ? (
            <EmptyState icon="list" title="Noch keine Aktionen" variant="inline" />
          ) : (
            <ol class="action-log">
              {[...d.actions].reverse().map((a) => {
                const o = a.outcome;
                const result = o?.verdict ? VERDICT_LABELS[o.verdict] : o && o.status !== "ok" ? (REASON_LABELS[o.reason ?? "unknown"] ?? o.reason) : "";
                return (
                  <li key={a.client_id} class={`action-row${a.source === "staff" ? " staff" : ""}${o && o.status !== "ok" ? " rejected" : ""}`}>
                    <span class="num action-time">{formatClockSeconds(a.client_time)}</span>
                    <span class="action-text">
                      <strong>{ACTION_LABELS[a.type] ?? a.type}</strong>
                      {a.source === "staff" && <Badge variant="accent">Leitung</Badge>} <span class="action-detail">{detailText(a.type, a.payload, game)}</span>
                      {result && <span class="muted"> · {result}</span>}
                    </span>
                  </li>
                );
              })}
            </ol>
          )}
          <p class="td-first">Erste Aktion: {d.actions[0] ? formatDateTime(d.actions[0].client_time) : "–"}</p>
        </section>
      )}
    </article>
  );
}

const STATION_ACTIONS: { type: StaffActionType; label: string; review?: boolean }[] = [
  { type: "staff_reveal", label: "Freischalten" },
  { type: "staff_lock", label: "Sperren" },
  { type: "staff_unlock", label: "Entsperren" },
  { type: "staff_solve", label: "Als gelöst werten", review: true },
  { type: "staff_reject", label: "Lösung zurückweisen", review: true },
];

function Interventions({
  game,
  detail,
  intervene,
  busy,
  onAction,
}: {
  game: Game;
  detail: Detail;
  intervene: boolean;
  busy: boolean;
  onAction: (type: StaffActionType, payload: Record<string, unknown>, note?: string) => Promise<void>;
}) {
  const [station, setStation] = useState(game.stations[0]?.id ?? "");
  const [points, setPoints] = useState("");
  const [minutes, setMinutes] = useState("");
  const [timeMode, setTimeMode] = useState<"penalty" | "credit">("penalty");
  const [item, setItem] = useState(game.items?.[0]?.id ?? "");
  const [note, setNote] = useState("");

  const stationAction = async (type: StaffActionType, label: string) => {
    if (type === "staff_solve") {
      const answer = await confirm({
        title: "Als gelöst werten?",
        body: <p>{stationName(game, station)} zählt für das Team als gelöst, mit Punkten und Belohnungen.</p>,
        confirm: label,
      });
      if (!answer.ok) return;
    }
    await onAction(type, { station }, note);
  };

  const hasItem = detail.state.items.includes(item);

  return (
    <Card as="section" variant="raised" class="interventions" aria-labelledby="intervene-title">
      <h3 id="intervene-title" class="td-h">
        Eingriffe
      </h3>
      <Field label="Station">
        <Select value={station} onChange={(e) => setStation(e.currentTarget.value)}>
          {game.stations.map((s) => (
            <option key={s.id} value={s.id}>
              {stationName(game, s.id)}
            </option>
          ))}
        </Select>
      </Field>
      <div class="td-actions">
        {STATION_ACTIONS.filter((a) => intervene || a.review).map((a) => (
          <Button key={a.type} size="sm" disabled={busy || !station} onClick={() => void stationAction(a.type, a.label)}>
            {a.label}
          </Button>
        ))}
      </div>
      {intervene && (
        <>
          <form
            class="iv-form"
            onSubmit={(e) => {
              e.preventDefault();
              const amount = Number(points);
              if (amount) void onAction("staff_points", { amount }, note).then(() => setPoints(""));
            }}
          >
            <Field label="Punkte (minus zieht ab)">
              <Input type="number" step={1} value={points} onInput={(e) => setPoints(e.currentTarget.value)} placeholder="z. B. 50 oder -20" />
            </Field>
            <Button type="submit" disabled={busy || !Number(points)}>
              Punkte buchen
            </Button>
          </form>
          <form
            class="iv-form"
            onSubmit={(e) => {
              e.preventDefault();
              const m = Number(minutes);
              if (m > 0) void onAction("staff_time", { seconds: Math.round(m * 60) * (timeMode === "penalty" ? 1 : -1) }, note).then(() => setMinutes(""));
            }}
          >
            <Field label="Minuten">
              <Input type="number" min={0} step={0.5} value={minutes} onInput={(e) => setMinutes(e.currentTarget.value)} />
            </Field>
            <Field label="Art">
              <Select value={timeMode} onChange={(e) => setTimeMode(e.currentTarget.value as "penalty" | "credit")}>
                <option value="penalty">Zeitstrafe</option>
                <option value="credit">Zeitgutschrift</option>
              </Select>
            </Field>
            <Button type="submit" disabled={busy || !(Number(minutes) > 0)}>
              Zeit buchen
            </Button>
          </form>
          {(game.items ?? []).length > 0 && (
            <div class="iv-form">
              <Field label="Gegenstand">
                <Select value={item} onChange={(e) => setItem(e.currentTarget.value)}>
                  {(game.items ?? []).map((i) => (
                    <option key={i.id} value={i.id}>
                      {itemName(game, i.id)}
                      {detail.state.items.includes(i.id) ? " (hat das Team)" : ""}
                    </option>
                  ))}
                </Select>
              </Field>
              <div class="iv-pair">
                <Button disabled={busy || !item || hasItem} onClick={() => void onAction("staff_item", { item }, note)}>
                  Geben
                </Button>
                <Button disabled={busy || !item || !hasItem} onClick={() => void onAction("staff_item", { item, remove: true }, note)}>
                  Nehmen
                </Button>
              </div>
            </div>
          )}
        </>
      )}
      <Field label="Notiz fürs Logbuch (optional)">
        <Input value={note} maxLength={200} onInput={(e) => setNote(e.currentTarget.value)} placeholder="Warum der Eingriff?" />
      </Field>
    </Card>
  );
}
