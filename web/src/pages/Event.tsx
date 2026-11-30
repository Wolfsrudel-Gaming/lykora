import { useState } from "preact/hooks";
import { formatWhen, fromLocalInput, text, toLocalInput } from "../lib/format.ts";
import { can } from "../lib/roles.ts";
import { href, navigate } from "../lib/router.ts";
import { api, errorText, notify, roleIn } from "../lib/session.ts";
import type { EventDto } from "../lib/types.ts";
import { Button, ButtonLink, Card, Dialog, ErrorState, Field, IconButton, Input, Link, Menu, Notice, PageHeader, PrintHeader, SectionHeader, SkeletonCard, StatusBadge, confirm, useLoad, useTitle, type MenuEntry } from "../ui/components.tsx";
import { QrCode } from "../ui/qr.tsx";
import { RETENTION_HINT } from "./EventNew.tsx";

const ACTIVE = ["running", "paused", "recalled"];

export async function copy(value: string, what: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(value);
    notify(`${what} kopiert`, "ok");
  } catch {
    notify(`${what} ließ sich nicht kopieren. Bitte von Hand markieren.`, "warn");
  }
}

/** Teilen über das Betriebssystem, wo es das gibt; sonst bleibt nur das Kopieren. */
async function share(event: EventDto): Promise<void> {
  try {
    await navigator.share({ title: event.name, text: `Mitspielen bei „${event.name}“ mit dem Code ${event.join.code}`, url: event.join.url });
  } catch {
    // Abgebrochen: nichts zu tun.
  }
}

export function EventPage({ eventId }: { eventId: string }) {
  const { data: event, error, loading, reload, setData } = useLoad(() => api.event(eventId), [eventId]);
  const [editing, setEditing] = useState(false);
  useTitle(event?.name ?? "Event");
  if (loading && !event) {
    return (
      <div class="page stack stack--6">
        <PageHeader breadcrumb={[{ label: "Events", to: href("events") }, { label: "Event" }]} title="Event lädt …" />
        <SkeletonCard lines={4} />
      </div>
    );
  }
  if (!event) {
    return (
      <div class="page stack stack--6">
        <PageHeader breadcrumb={[{ label: "Events", to: href("events") }, { label: "Event" }]} title="Event" />
        <ErrorState error={error} retry={reload} />
      </div>
    );
  }
  const role = roleIn(event.orgId);
  const manage = can(role, "event.manage");
  const supervisor = role === "supervisor";
  const active = ACTIVE.includes(event.status);
  const canShare = typeof navigator !== "undefined" && typeof navigator.share === "function";

  const remove = async () => {
    const answer = await confirm({
      title: "Event löschen?",
      body: <p>„{event.name}“ wird mit allen Teams, Positionen, Fotos, Nachrichten und dem Logbuch gelöscht. Das lässt sich nicht rückgängig machen.</p>,
      confirm: "Endgültig löschen",
    });
    if (!answer.ok) return;
    try {
      await api.deleteEvent(event.id);
      notify(`Event „${event.name}“ gelöscht`, "ok");
      navigate(href("events"));
    } catch (err) {
      notify(errorText(err), "error");
    }
  };

  const more: MenuEntry[] = [
    ...(!supervisor ? [{ id: "supervisor", label: "Betreuer-Ansicht", icon: "users", onSelect: () => navigate(href("supervisor", { eventId })) } as MenuEntry] : []),
    { id: "print", label: "Aushang drucken", icon: "print", onSelect: () => window.print() },
    ...(manage
      ? ([
          { type: "separator" },
          { id: "delete", label: active ? "Löschen (erst nach dem Ende)" : "Löschen", icon: "trash", danger: true, disabled: active, onSelect: () => void remove() },
        ] as MenuEntry[])
      : []),
  ];

  const open = (
    <ButtonLink to={href(supervisor ? "supervisor" : "control", { eventId })} variant="primary" icon={event.status === "ended" ? "trophy" : "play"}>
      {event.status === "ended" ? "Auswertung" : supervisor ? "Betreuer-Ansicht" : "Leitstand öffnen"}
    </ButtonLink>
  );

  return (
    <div class="page stack stack--6 event-page">
      <PrintHeader title={event.name} subtitle="Einstieg für Teams" />
      <PageHeader
        breadcrumb={[{ label: "Events", to: href("events") }, { label: event.name }]}
        title={event.name}
        status={<StatusBadge status={event.status} />}
        description={
          <>
            {can(role, "game.read") ? <Link to={href("game", { gameId: event.gameId })}>{text(event.gameTitle)}</Link> : text(event.gameTitle)} ·{" "}
            {event.gameVersion === null ? "Probestand" : `Version ${event.gameVersion}`}
            {event.scheduledAt && <> · {formatWhen(event.scheduledAt)}</>}
          </>
        }
        actions={
          <div class="event-actions no-print">
            <Menu items={more} label="Weitere Aktionen" variant="secondary" />
            {manage && (
              <Button variant="secondary" icon="edit" onClick={() => setEditing(true)}>
                Bearbeiten
              </Button>
            )}
            {open}
          </div>
        }
      />

      <div class="grid-12">
        <Card class="col-8" aria-labelledby="einstieg">
          <div class="stack stack--6">
            <SectionHeader id="einstieg" title="Einstieg für Teams" description="Code, Link und QR bringen ein Team in dieses Event." />
            <div class="event-code">
              <div class="stack stack--1">
                <span class="eyebrow">Event-Code</span>
                <span class="join-code">{event.join.code}</span>
              </div>
              <IconButton class="no-print" label="Code kopieren" icon="copy" variant="secondary" onClick={() => void copy(event.join.code, "Code")} />
            </div>
            <div class="stack stack--2">
              <span class="eyebrow">Link für Teams</span>
              <div class="event-link">
                <a href={event.join.url} class="event-link__url">
                  {event.join.url}
                </a>
                <span class="event-link__actions no-print">
                  <IconButton label="Link kopieren" icon="link" variant="secondary" onClick={() => void copy(event.join.url, "Link")} />
                  {canShare && (
                    <Button variant="secondary" icon="send" onClick={() => void share(event)}>
                      Teilen
                    </Button>
                  )}
                </span>
              </div>
            </div>
            {event.supervisorPin && (
              <div class="stack stack--2">
                <span class="eyebrow">Betreuer-PIN{event.supervisorRequired ? " (Pflicht)" : ""}</span>
                <span class="pin">{event.supervisorPin}</span>
                <p class="muted">
                  {event.supervisorRequired
                    ? "Minderjährige Teams starten erst, wenn ein Betreuer diese PIN in der App eingibt. Nur an Betreuer geben."
                    : "Bestätigt in der App, dass ein Betreuer dabei ist. Nur an Betreuer geben."}
                </p>
              </div>
            )}
          </div>
        </Card>
        <Card class="col-4 event-qr" aria-label="QR-Code">
          <QrCode value={event.join.qr} label={`QR-Code für den Einstieg mit Code ${event.join.code}`} />
          <p class="muted">Mit der Lykora-App scannen. Enthält Server und Code.</p>
          <Button class="no-print" variant="secondary" icon="print" block onClick={() => window.print()}>
            Aushang drucken
          </Button>
        </Card>
      </div>

      <Card class="no-print" aria-labelledby="angaben">
        <div class="stack stack--4">
          <SectionHeader id="angaben" title="Angaben" />
          <dl class="kv">
            <dt>Spiel</dt>
            <dd>
              {can(role, "game.read") ? <Link to={href("game", { gameId: event.gameId })}>{text(event.gameTitle)}</Link> : text(event.gameTitle)} ·{" "}
              {event.gameVersion === null ? "Probestand" : `Version ${event.gameVersion}`}
            </dd>
            <dt>Termin</dt>
            <dd>{formatWhen(event.scheduledAt)}</dd>
            <dt>Gestartet</dt>
            <dd>{formatWhen(event.startedAt)}</dd>
            <dt>Beendet</dt>
            <dd>{formatWhen(event.endedAt)}</dd>
            <dt>Pausen</dt>
            <dd>{event.pauses.length}</dd>
            <dt>Aufbewahrung</dt>
            <dd>
              {event.retentionDays} Tage nach dem Ende{event.purgedAt ? ` · personenbezogene Daten gelöscht am ${formatWhen(event.purgedAt)}` : ""}
            </dd>
            <dt>Angelegt</dt>
            <dd>{formatWhen(event.createdAt)}</dd>
          </dl>
        </div>
      </Card>

      {manage && (
        <EditDialog
          event={event}
          open={editing}
          onClose={() => setEditing(false)}
          onSaved={(e) => {
            setData(e);
            setEditing(false);
            notify("Event gespeichert", "ok");
          }}
        />
      )}
    </div>
  );
}

function EditDialog({ event, open, onClose, onSaved }: { event: EventDto; open: boolean; onClose: () => void; onSaved: (e: EventDto) => void }) {
  const [name, setName] = useState(event.name);
  const [when, setWhen] = useState(toLocalInput(event.scheduledAt));
  const [retention, setRetention] = useState(String(event.retentionDays));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const save = async (e: Event) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      onSaved(await api.updateEvent(event.id, { name: name.trim(), scheduledAt: fromLocalInput(when), retentionDays: Number(retention) }));
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog
      open={open}
      title="Event bearbeiten"
      onClose={onClose}
      footer={
        <>
          <Button variant="ghost" onClick={onClose}>
            Abbrechen
          </Button>
          <Button type="submit" form="event-edit" variant="primary" loading={busy}>
            Speichern
          </Button>
        </>
      }
    >
      <form id="event-edit" class="stack stack--4" onSubmit={save}>
        <Field label="Name">
          <Input required value={name} onInput={(e) => setName(e.currentTarget.value)} />
        </Field>
        <Field label="Termin" hint="Leer lassen für ohne Termin">
          <Input type="datetime-local" value={when} onInput={(e) => setWhen(e.currentTarget.value)} />
        </Field>
        <Field label="Aufbewahrung (Tage)" hint={RETENTION_HINT}>
          <Input type="number" min={1} max={365} required value={retention} onInput={(e) => setRetention(e.currentTarget.value)} />
        </Field>
        {error && <Notice status="danger">{error}</Notice>}
      </form>
    </Dialog>
  );
}
