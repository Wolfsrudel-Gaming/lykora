/**
 * Einstellungen: „Darstellung“ für alle, „Server und Updates“ für Admins der Instanz.
 * Texte, Zustände und der Fortschritt eines Updates kommen aus lib/update.ts.
 */

import { Fragment } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { ApiError } from "../lib/api.ts";
import { formatDate, formatRelative, formatWhen, STATUS_LABELS } from "../lib/format.ts";
import { href } from "../lib/router.ts";
import { api, errorText, notify, session, setTheme, theme, type Theme } from "../lib/session.ts";
import { useStore } from "../lib/store.ts";
import type { UpdateEntry, UpdateState, UpdateStatus } from "../lib/types.ts";
import {
  applyRefusal,
  buildLabel,
  followTrack,
  noteUpdateStatus,
  noteVersion,
  serverAway,
  shortCommit,
  startTrack,
  STEPS,
  trackProgress,
  TRIGGER_LABELS,
  UPDATE_STATE_LABELS,
  UPDATER_STATE_LABELS,
  updateRunning,
  updateView,
  versionText,
  windowError,
  windowText,
  zonedWhen,
  type Progress,
  type Track,
} from "../lib/update.ts";
import { Badge, Button, Card, DataTable, EmptyState, ErrorState, Field, Input, Link, Notice, PageHeader, SectionHeader, Skeleton, Spinner, Switch, confirm, useNow, useTitle, type Column } from "../ui/components.tsx";
import { Icon, type IconName } from "../ui/icons.tsx";

export function SettingsPage() {
  useTitle("Einstellungen");
  const s = useStore(session);
  return (
    <div class="page page--narrow stack stack--6 settings">
      <PageHeader title="Einstellungen" description={s.instanceAdmin ? "Darstellung auf diesem Gerät sowie Server und Updates." : "Darstellung auf diesem Gerät."} />
      <Appearance />
      {s.instanceAdmin && <ServerUpdates />}
    </div>
  );
}

// Darstellung

const THEMES: { value: Theme; label: string; hint: string; icon: IconName }[] = [
  { value: "night", label: "Nacht", hint: "Dunkel, der Standard: blendet nicht im Gelände und am Leitstand.", icon: "moon" },
  { value: "day", label: "Tag", hint: "Hell, für Büro und Tageslicht.", icon: "sun" },
  { value: "system", label: "System", hint: "Folgt der Einstellung deines Geräts.", icon: "sliders" },
];

function Appearance() {
  const { value } = useStore(theme);
  return (
    <Card aria-labelledby="darstellung">
      <div class="stack stack--4">
        <SectionHeader id="darstellung" title="Darstellung" description="Gilt für dieses Gerät. Der Schalter in der Kopfzeile tut dasselbe." />
        <fieldset class="theme-choice">
          <legend class="sr-only">Thema</legend>
          {THEMES.map((t) => (
            <label key={t.value} class={`theme-card${value === t.value ? " is-selected" : ""}`}>
              <input type="radio" name="theme" value={t.value} checked={value === t.value} onChange={() => setTheme(t.value)} />
              <span class="theme-card__icon" aria-hidden="true">
                <Icon name={t.icon} size={24} />
              </span>
              <span class="theme-card__text">
                <strong>{t.label}</strong>
                <small>{t.hint}</small>
              </span>
            </label>
          ))}
        </fieldset>
      </div>
    </Card>
  );
}

// Server und Updates

/** Der Stand kommt alle 30 s; während eines Updates alle 3 s, auch wenn der Server gerade neu startet. */
const IDLE_POLL_MS = 30_000;
const BUSY_POLL_MS = 3_000;

function ServerUpdates() {
  const [status, setStatus] = useState<UpdateStatus | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [track, setTrack] = useState<Track | null>(null);
  const [reachable, setReachable] = useState(true);
  const [busy, setBusy] = useState<"check" | "apply" | null>(null);
  const [refusal, setRefusal] = useState<string | null>(null);
  const now = useNow(5000);
  const trackRef = useRef(track);
  trackRef.current = track;

  const progress = track ? trackProgress(track, reachable ? status : null, reachable, now) : null;
  const polling = !!track && !progress?.done;

  const load = async () => {
    try {
      const st = await api.updateStatus();
      setStatus(st);
      setError(null);
      setReachable(true);
      noteUpdateStatus(st);
      const t = trackRef.current;
      // Ein Update, das jemand anders oder der Server selbst angestoßen hat, wird ebenso begleitet.
      if (t) setTrack(followTrack(t, st, true));
      else if (updateRunning(st)) setTrack(startTrack(st));
    } catch (err) {
      const t = trackRef.current;
      if (t && err instanceof ApiError && serverAway(err.status)) {
        setReachable(false);
        setTrack(followTrack(t, null, false));
      } else if (!t) {
        setError(err);
      }
    }
  };

  useEffect(() => {
    void load();
    const timer = setInterval(() => void load(), polling ? BUSY_POLL_MS : IDLE_POLL_MS);
    return () => clearInterval(timer);
  }, [polling]);

  // Nach dem Update kennt diese Seite die neue Version schon: Das Band „Neu laden“ erscheint sofort.
  useEffect(() => {
    if (progress?.stage === "succeeded" && status) noteVersion(status.current);
  }, [progress?.stage]);

  const check = async () => {
    setBusy("check");
    setRefusal(null);
    try {
      const st = await api.checkUpdate();
      setStatus(st);
      setError(null);
      noteUpdateStatus(st);
    } catch (err) {
      notify(errorText(err), "error");
    } finally {
      setBusy(null);
    }
  };

  const apply = async () => {
    if (!status?.available) return;
    const answer = await confirm({
      title: `Auf ${buildLabel(status.available)} aktualisieren?`,
      body: (
        <>
          <p>Der Updater lädt die neue Version und ersetzt den Server-Container. Dabei ist Lykora kurz nicht erreichbar, meist unter einer Minute.</p>
          <p>Startet die neue Version nicht gesund, geht es von selbst zurück auf die bisherige.</p>
        </>
      ),
      confirm: "Jetzt aktualisieren",
    });
    if (!answer.ok) return;
    setBusy("apply");
    setRefusal(null);
    try {
      const st = await api.applyUpdate();
      setStatus(st);
      setReachable(true);
      setTrack(startTrack(st));
    } catch (err) {
      if (err instanceof ApiError && err.status === 409) {
        setRefusal(applyRefusal(err.code, err.message));
        void load();
      } else {
        notify(errorText(err), "error");
      }
    } finally {
      setBusy(null);
    }
  };

  if (!status) {
    return (
      <Card aria-labelledby="server">
        <div class="stack stack--4">
          <SectionHeader id="server" title="Server und Updates" />
          {error ? (
            <ErrorState error={error} retry={() => void load()} />
          ) : (
            <div class="stack stack--2" role="status" aria-label="Lädt den Stand der Updates">
              <Skeleton shape="title" width="60%" />
              <Skeleton width="90%" />
              <Skeleton width="75%" />
            </div>
          )}
        </div>
      </Card>
    );
  }

  const view = updateView(status, now);
  const inProgress = view.kind === "in_progress" || polling;
  return (
    <>
      <Card aria-labelledby="server">
        <div class="stack stack--4">
          <SectionHeader id="server" title="Server und Updates" description="Lykora aktualisiert sich über einen Updater, nie während eines Events." />
          <Notice status={view.tone} title={view.title}>
            {view.detail && <p>{view.detail}</p>}
            {view.hint && <p class="notice-hint">{view.hint}</p>}
          </Notice>
          <dl class="kv">
            <dt>Installiert</dt>
            <dd>{versionText(status.current)}</dd>
            <dt>Image</dt>
            <dd>{status.image ? <code>{status.image}</code> : "–"}</dd>
            <dt>Geprüft</dt>
            <dd>{status.lastCheckAt ? `${formatWhen(status.lastCheckAt)} (${formatRelative(status.lastCheckAt, now)})` : "noch nie"}</dd>
          </dl>
          {!status.configured ? (
            <NotConfigured image={status.image} />
          ) : (
            <>
              {refusal && <Notice status="danger">{refusal}</Notice>}
              {view.applyBlocked && (
                <p class="muted" id="apply-hint">
                  {view.applyBlocked}
                </p>
              )}
              <div class="form-actions">
                <Button icon="refresh" loading={busy === "check"} disabled={busy !== null || inProgress} onClick={() => void check()}>
                  {busy === "check" ? "Prüft …" : "Jetzt prüfen"}
                </Button>
                <Button
                  variant="primary"
                  icon="download"
                  disabled={busy !== null || inProgress || !status.available || !!view.applyBlocked}
                  aria-describedby={view.applyBlocked ? "apply-hint" : undefined}
                  loading={busy === "apply"}
                  onClick={() => void apply()}
                >
                  Jetzt aktualisieren
                </Button>
              </div>
            </>
          )}
        </div>
      </Card>
      {progress && <ProgressCard progress={progress} onClose={progress.done ? () => setTrack(null) : undefined} />}
      {status.available && !inProgress && <AvailableCard status={status} />}
      {status.configured && <AutoSettings status={status} waiting={view.waiting} now={now} onSaved={setStatus} />}
      {status.configured && <UpdaterCard status={status} now={now} />}
      <HistoryCard history={status.history} />
    </>
  );
}

/** Ohne LYKORA_IMAGE oder mit einem lokal gebauten Image gibt es keine Updates; die Technik steht eingeklappt darunter. */
function NotConfigured({ image }: { image: string | null }) {
  return (
    <details class="tech-details">
      <summary>
        <Icon name="chevron-right" size={16} class="tech-details__caret" />
        Technische Hinweise: Updates einrichten
      </summary>
      <div class="stack stack--2">
        {image ? (
          <p>
            <code>LYKORA_IMAGE={image}</code> ist ein selbst gebautes Image, das in keiner Registry liegt; daraus lässt sich nichts erneuern. Für Updates in{" "}
            <code>.env</code> ein Image von ghcr.io eintragen, z. B. <code>LYKORA_IMAGE=ghcr.io/wolfsrudel-gaming/lykora:testbuild</code>, dann{" "}
            <code>docker compose pull && docker compose up -d</code>.
          </p>
        ) : (
          <>
            <p>
              Ohne <code>LYKORA_IMAGE</code> weiß der Server nicht, wo neue Versionen erscheinen. In <code>.env</code> setzen, z. B.{" "}
              <code>LYKORA_IMAGE=ghcr.io/wolfsrudel-gaming/lykora:testbuild</code>, dann <code>docker compose up -d</code>.
            </p>
            <p>Ein lokal gebautes Image lässt sich nicht aus einer Registry erneuern; dafür gibt es keine Updates.</p>
          </>
        )}
      </div>
    </details>
  );
}

function ProgressCard({ progress, onClose }: { progress: Progress; onClose?: () => void }) {
  const failed = progress.done && progress.stage !== "succeeded";
  return (
    <Card class={`update-progress ${progress.stage}`} aria-labelledby="fortschritt">
      <div class="stack stack--4">
        <SectionHeader id="fortschritt" title="Update" />
        <ol class="update-steps">
          {STEPS.map((label, i) => {
            const done = i < progress.step || (progress.done && progress.stage === "succeeded");
            const current = i === progress.step && !progress.done;
            return (
              <li key={label} class={done ? "done" : current ? "current" : failed && i === progress.step ? "failed" : ""} aria-current={current ? "step" : undefined}>
                <span class="update-steps__mark" aria-hidden="true">
                  {done ? <Icon name="check" size={16} /> : current ? <Spinner size={16} /> : failed && i === progress.step ? <Icon name="x" size={16} /> : i + 1}
                </span>
                <span>{label}</span>
              </li>
            );
          })}
        </ol>
        <div role="status" aria-live="polite">
          <Notice status={progress.done ? (progress.stage === "succeeded" ? "ok" : "danger") : "info"} title={progress.title}>
            {progress.detail && <p>{progress.detail}</p>}
          </Notice>
        </div>
        {onClose && (
          <div class="form-actions">
            <Button variant="ghost" onClick={onClose}>
              Ausblenden
            </Button>
            {progress.stage === "succeeded" && (
              <Button variant="primary" icon="refresh" onClick={() => window.location.reload()}>
                Neu laden
              </Button>
            )}
          </div>
        )}
      </div>
    </Card>
  );
}

function AvailableCard({ status }: { status: UpdateStatus }) {
  const next = status.available!;
  return (
    <Card aria-labelledby="neu">
      <div class="stack stack--4">
        <SectionHeader id="neu" title="Neue Version" />
        <dl class="kv">
          <dt>Version</dt>
          <dd>{versionText(next)}</dd>
          <dt>Installiert</dt>
          <dd>{versionText(status.current)}</dd>
        </dl>
        <div class="stack stack--2">
          <h3 class="t-label">Änderungen</h3>
          {status.changes.length ? (
            <ul class="changes">
              {status.changes.map((c) => (
                <li key={c.sha}>
                  <a href={c.url} target="_blank" rel="noopener">
                    {c.title}
                  </a>{" "}
                  <span class="muted mono">
                    {shortCommit(c.sha)}
                    {c.date ? ` · ${formatDate(c.date)}` : ""}
                  </span>
                </li>
              ))}
            </ul>
          ) : (
            <p class="muted">Keine Liste der Änderungen: GitHub war nicht erreichbar oder die Commits sind dort nicht zu finden.</p>
          )}
        </div>
      </div>
    </Card>
  );
}

/** Was ein automatisches Update gerade aufhält: laufende Events mit Link oder das nächste Zeitfenster. */
function Blocked({ status, now }: { status: UpdateStatus; now: number }) {
  const b = status.blockedBy;
  if (!b) return null;
  if (b.reason === "event_running") {
    return (
      <p class="muted">
        Gerade aktiv:{" "}
        {b.events.map((e, i) => (
          <Fragment key={e.id}>
            {i > 0 && ", "}
            <Link to={href("event", { eventId: e.id })}>{e.name}</Link> ({STATUS_LABELS[e.status]})
          </Fragment>
        ))}
      </p>
    );
  }
  return (
    <p class="muted">
      Nächstes Zeitfenster: {zonedWhen(b.nextWindowAt, status.timezone, now)} ({status.timezone}).
    </p>
  );
}

function AutoSettings({ status, waiting, now, onSaved }: { status: UpdateStatus; waiting: string | null; now: number; onSaved: (st: UpdateStatus) => void }) {
  const { settings } = status;
  const [auto, setAuto] = useState(settings.auto);
  const [useWindow, setUseWindow] = useState(!!settings.window);
  const [from, setFrom] = useState(settings.window?.from ?? "03:00");
  const [to, setTo] = useState(settings.window?.to ?? "05:00");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // Was der Server hat, gilt; das Formular folgt, sobald es sich dort ändert.
  useEffect(() => {
    setAuto(settings.auto);
    setUseWindow(!!settings.window);
    if (settings.window) {
      setFrom(settings.window.from);
      setTo(settings.window.to);
    }
  }, [settings.auto, settings.window?.from, settings.window?.to]);

  const next = { auto, window: useWindow ? { from, to } : null };
  const windowProblem = useWindow ? windowError(from, to) : null;
  const dirty = auto !== settings.auto || (next.window?.from ?? null) !== (settings.window?.from ?? null) || (next.window?.to ?? null) !== (settings.window?.to ?? null);

  const submit = async (e: Event) => {
    e.preventDefault();
    if (windowProblem) return setError(windowProblem);
    setBusy(true);
    setError(null);
    try {
      const st = await api.saveUpdateSettings(next);
      onSaved(st);
      noteUpdateStatus(st);
      notify(auto ? "Automatische Updates sind an." : "Automatische Updates sind aus.", "ok");
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card as="form" onSubmit={submit} aria-labelledby="auto">
      <div class="stack stack--4">
        <SectionHeader id="auto" title="Automatische Updates" />
        <Switch label="Updates automatisch einspielen" checked={auto} aria-describedby="auto-hint" onChange={(e) => setAuto(e.currentTarget.checked)} />
        <div id="auto-hint" class="stack stack--2 muted">
          <p>Liegt eine neue Version in der Registry, spielt der Updater sie von selbst ein: Server samt Dashboard, nicht die App.</p>
          <ul class="bullets">
            <li>Nie während eines Events: Solange ein Event läuft, pausiert ist oder im Rückruf steht, wartet das Update.</li>
            <li>Rückfall: Startet die neue Version nicht gesund, läuft die bisherige weiter.</li>
            <li>Beim Neustart ist der Server kurz nicht erreichbar, meist unter einer Minute. Die App holt den Abgleich danach nach.</li>
          </ul>
        </div>
        <Switch label="Nur in einem Zeitfenster" checked={useWindow} onChange={(e) => setUseWindow(e.currentTarget.checked)} />
        {useWindow && (
          <div class="window-fields">
            <Field label="Von">
              <Input type="time" required value={from} onInput={(e) => setFrom(e.currentTarget.value)} />
            </Field>
            <Field label="Bis">
              <Input type="time" required value={to} onInput={(e) => setTo(e.currentTarget.value)} />
            </Field>
            <p class="muted" role="status">
              Zeitzone des Servers: {status.timezone}. {windowProblem ?? windowText({ from, to })}
            </p>
          </div>
        )}
        {waiting && (
          <Notice status="info">
            <p>{waiting}</p>
            <Blocked status={status} now={now} />
          </Notice>
        )}
        {error && <Notice status="danger">{error}</Notice>}
        <div class="form-actions">
          <Button type="submit" variant="primary" loading={busy} disabled={!dirty || !!windowProblem}>
            Speichern
          </Button>
        </div>
      </div>
    </Card>
  );
}

function UpdaterCard({ status, now }: { status: UpdateStatus; now: number }) {
  const u = status.updater;
  return (
    <Card aria-labelledby="updater">
      <div class="stack stack--4">
        <SectionHeader
          id="updater"
          title="Updater"
          actions={
            <Badge variant={u.connected ? "ok" : "warn"} dot>
              {u.connected ? "Verbunden" : "Nicht verbunden"}
            </Badge>
          }
        />
        <dl class="kv">
          <dt>Zuletzt gesehen</dt>
          <dd>{u.lastSeenAt ? `${formatRelative(u.lastSeenAt, now)} (${formatWhen(u.lastSeenAt)})` : "noch nie"}</dd>
          <dt>Zustand</dt>
          <dd>
            {u.state ? UPDATER_STATE_LABELS[u.state] : "–"}
            {u.message && <span class="muted"> – {u.message}</span>}
          </dd>
        </dl>
        {!u.connected && (
          <>
            <Notice status="warn" title="Der Updater meldet sich nicht.">
              Er ist ein eigener Container aus demselben Image und fragt den Server etwa jede Minute. Ohne ihn wird nichts eingespielt.
            </Notice>
            <details class="tech-details">
              <summary>
                <Icon name="chevron-right" size={16} class="tech-details__caret" />
                Technische Hinweise: Updater einrichten
              </summary>
              <div class="stack stack--2">
                <p>
                  Einrichtung auf dem Server im Ordner mit <code>compose.yaml</code>:
                </p>
                <pre>
                  <code>docker compose pull{"\n"}docker compose up -d</code>
                </pre>
                <p>
                  Der Dienst <code>updater</code> braucht den Docker-Socket (<code>/var/run/docker.sock</code>, sonst <code>DOCKER_SOCKET</code> in <code>.env</code>) und
                  liest den Token aus dem Volume <code>data</code>. Was er tut, zeigt <code>docker compose logs updater</code>.
                </p>
              </div>
            </details>
          </>
        )}
      </div>
    </Card>
  );
}

const HISTORY_BADGE: Record<UpdateState, { variant: "ok" | "danger" | "warn" | "accent"; dot: boolean }> = {
  running: { variant: "accent", dot: true },
  succeeded: { variant: "ok", dot: true },
  failed: { variant: "danger", dot: true },
  rolled_back: { variant: "warn", dot: true },
};

const HISTORY_COLUMNS: Column<UpdateEntry>[] = [
  { key: "when", header: "Wann", cell: (h) => <span class="mono">{formatWhen(h.startedAt)}</span> },
  {
    key: "version",
    header: "Version",
    cell: (h) => (
      <span class="history-version">
        {buildLabel(h.from)}
        <Icon name="arrow-right" size={16} />
        {buildLabel(h.to)}
      </span>
    ),
  },
  { key: "trigger", header: "Auslöser", cell: (h) => TRIGGER_LABELS[h.trigger] },
  {
    key: "result",
    header: "Ergebnis",
    cell: (h) => (
      <div class="stack stack--1">
        <span>
          <Badge variant={HISTORY_BADGE[h.state].variant} dot={HISTORY_BADGE[h.state].dot}>
            {UPDATE_STATE_LABELS[h.state]}
          </Badge>
        </span>
        {h.message && <span class="muted">{h.message}</span>}
      </div>
    ),
  },
];

function HistoryCard({ history }: { history: UpdateEntry[] }) {
  return (
    <Card aria-labelledby="verlauf">
      <div class="stack stack--3">
        <SectionHeader id="verlauf" title="Verlauf" />
        <DataTable
          caption="Bisherige Updates"
          columns={HISTORY_COLUMNS}
          rows={history}
          rowKey={(h) => String(h.id)}
          empty={<EmptyState variant="inline" icon="clock" title="Noch keine Updates" />}
        />
      </div>
    </Card>
  );
}
