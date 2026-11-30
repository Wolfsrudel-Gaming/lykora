import { useState } from "preact/hooks";
import { formatWhen, plural, text } from "../lib/format.ts";
import { can } from "../lib/roles.ts";
import { href } from "../lib/router.ts";
import { api, session } from "../lib/session.ts";
import { useStore } from "../lib/store.ts";
import type { EventDto, EventStatus } from "../lib/types.ts";
import { Badge, ButtonLink, Chip, DataTable, EmptyState, ErrorState, Input, Link, PageHeader, Segmented, StatusBadge, useLoad, useTitle, type Column } from "../ui/components.tsx";
import { Icon } from "../ui/icons.tsx";

const ORDER: Record<EventStatus, number> = { recalled: 0, running: 1, paused: 2, draft: 3, ended: 4 };

type Filter = "all" | "live" | "planned" | "ended";

const matches = (e: EventDto, f: Filter) => f === "all" || (f === "live" ? e.status === "running" || e.status === "paused" || e.status === "recalled" : f === "planned" ? e.status === "draft" : e.status === "ended");

export function EventsPage() {
  useTitle("Events");
  const s = useStore(session);
  const role = s.orgs.find((o) => o.id === s.orgId)?.role;
  const manage = can(role, "event.manage");
  const supervisor = role === "supervisor";
  const { data, error, loading, reload } = useLoad(() => (s.orgId ? api.events(s.orgId) : Promise.resolve([])), [s.orgId]);
  const [filter, setFilter] = useState<Filter>("all");
  const [query, setQuery] = useState("");

  const all = [...(data ?? [])].sort((a, b) => ORDER[a.status] - ORDER[b.status]);
  // Probeläufe aus dem Baukasten stehen eingeklappt ganz unten und zählen nicht zu den echten Events.
  const tests = all.filter((e) => e.test);
  const events = all.filter((e) => !e.test);
  const counts = {
    all: events.length,
    live: events.filter((e) => matches(e, "live")).length,
    planned: events.filter((e) => matches(e, "planned")).length,
    ended: events.filter((e) => matches(e, "ended")).length,
  };
  const q = query.trim().toLowerCase();
  const shown = events.filter((e) => matches(e, filter) && (!q || `${e.name} ${text(e.gameTitle)} ${e.join.code}`.toLowerCase().includes(q)));

  const columns: Column<EventDto>[] = [
    {
      key: "name",
      header: "Event",
      label: "",
      cell: (e) => (
        <div class="event-name">
          <Link to={href("event", { eventId: e.id })} class="event-name__link">
            {e.name}
          </Link>
          <span class="event-name__game">
            {text(e.gameTitle)} · {e.gameVersion === null ? "Probestand" : `Version ${e.gameVersion}`}
          </span>
        </div>
      ),
    },
    { key: "status", header: "Status", label: "", cell: (e) => <StatusBadge status={e.status} /> },
    {
      key: "when",
      header: "Termin",
      cell: (e) => (
        <span class="event-when">
          {e.scheduledAt ? formatWhen(e.scheduledAt) : e.startedAt ? `Gestartet ${formatWhen(e.startedAt)}` : <span class="muted">Ohne Termin</span>}
        </span>
      ),
    },
    {
      key: "code",
      header: "Code",
      cell: (e) => (
        <Chip size="sm">
          <span class="mono">{e.join.code}</span>
        </Chip>
      ),
    },
    {
      key: "actions",
      header: "Öffnen",
      actions: true,
      cell: (e) => (
        <ButtonLink to={href(supervisor ? "supervisor" : "control", { eventId: e.id })} size="sm" variant={e.status === "running" || e.status === "paused" || e.status === "recalled" ? "primary" : "secondary"}>
          {e.status === "ended" ? "Auswertung" : supervisor ? "Betreuer-Ansicht" : "Leitstand"}
        </ButtonLink>
      ),
    },
  ];

  const createLink = (
    <ButtonLink to={href("eventNew")} variant="primary" icon="plus">
      Event anlegen
    </ButtonLink>
  );
  const none = !loading && !error && all.length === 0;

  return (
    <div class="page stack stack--6">
      <PageHeader
        title="Events"
        description={data && events.length > 0 ? plural(events.length, "Event", "Events") + (counts.live ? `, davon ${counts.live} aktiv` : "") : "Alle Events deiner Organisation."}
        actions={manage && !none ? createLink : undefined}
      />
      {error && !data ? (
        <ErrorState error={error} retry={reload} />
      ) : none ? (
        <EmptyState
          variant="page"
          icon="calendar"
          title="Noch keine Events"
          action={manage ? createLink : undefined}
        >
          {manage ? "Lege ein Event aus einem veröffentlichten Spiel an. Dann bekommen Teams Code und QR zum Mitspielen." : "Sobald die Spielleitung ein Event anlegt, erscheint es hier."}
        </EmptyState>
      ) : (
        <>
          <div class="event-filter">
            <Segmented
              label="Events filtern"
              value={filter}
              onChange={setFilter}
              options={[
                { id: "all", label: `Alle ${counts.all}` },
                { id: "live", label: `Laufend ${counts.live}` },
                { id: "planned", label: `Geplant ${counts.planned}` },
                { id: "ended", label: `Beendet ${counts.ended}` },
              ]}
            />
            <div class="event-filter__search">
              <Input
                type="search"
                aria-label="Events durchsuchen"
                placeholder="Name, Spiel oder Code"
                prefix={<Icon name="search" size={16} />}
                value={query}
                onInput={(e) => setQuery(e.currentTarget.value)}
              />
            </div>
          </div>
          <div class="event-list">
          <DataTable
            caption="Events deiner Organisation"
            columns={columns}
            rows={shown}
            rowKey={(e) => e.id}
            loading={loading && !data}
            empty={
              <EmptyState variant="inline" icon="search" title="Kein Event gefunden">
                {q ? `Zu „${query.trim()}“ gibt es in dieser Auswahl nichts.` : "In dieser Auswahl ist nichts."}
              </EmptyState>
            }
          />
          </div>
          {tests.length > 0 && (
            <details class="event-tests">
              <summary>
                <Icon name="chevron-right" size={16} class="event-tests__caret" />
                Probeläufe
                <Badge variant="neutral" keepCase>
                  {tests.length}
                </Badge>
              </summary>
              <div class="stack stack--3">
                <p class="muted">Probeläufe aus dem Baukasten werden nach 7 Tagen gelöscht.</p>
                <div class="event-list">
                  <DataTable caption="Probeläufe aus dem Baukasten" columns={columns} rows={tests} rowKey={(e) => e.id} />
                </div>
              </div>
            </details>
          )}
        </>
      )}
    </div>
  );
}
