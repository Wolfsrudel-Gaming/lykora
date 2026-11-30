/** Logbuch, live: alles, was im Event passiert, neueste Einträge oben. */

import { useState } from "preact/hooks";
import { formatClockSeconds } from "../../lib/format.ts";
import { detailText, isSafetyLog, logLabel } from "../../lib/labels.ts";
import type { Game, LogEntry, OverviewTeam } from "../../lib/types.ts";
import { Button, Checkbox, EmptyState, Field, Select, Skeleton } from "../../ui/components.tsx";
import { Icon } from "../../ui/icons.tsx";
import { ExportButton } from "./Standings.tsx";

export function Log({ eventId, log, teams, game, loading }: { eventId: string; log: LogEntry[]; teams: OverviewTeam[]; game: Game | null; loading?: boolean }) {
  const [team, setTeam] = useState("");
  const [safety, setSafety] = useState(false);
  const [limit, setLimit] = useState(200);
  const list = log.filter((e) => (!team || e.team_id === team) && (!safety || isSafetyLog(e) || e.kind.startsWith("sos"))).reverse();
  return (
    <div class="tab-stack">
      <div class="log-filter">
        <Field label="Team">
          <Select value={team} onChange={(e) => setTeam(e.currentTarget.value)}>
            <option value="">Alle</option>
            {teams.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
              </option>
            ))}
          </Select>
        </Field>
        <Checkbox label="Nur Sicherheit" checked={safety} onChange={(e) => setSafety(e.currentTarget.checked)} />
        <ExportButton eventId={eventId} file="log.csv" label="Logbuch (CSV)" />
      </div>
      {loading && list.length === 0 ? (
        <div class="stack tight" aria-busy="true">
          <Skeleton width="100%" />
          <Skeleton width="80%" />
          <Skeleton width="90%" />
        </div>
      ) : list.length === 0 ? (
        <EmptyState icon="log" title={team || safety ? "Keine passenden Einträge" : "Noch keine Einträge"}>
          {team || safety ? "Ändere den Filter, um mehr zu sehen." : "Alles, was im Event passiert, erscheint hier."}
        </EmptyState>
      ) : (
        <ol class="log" aria-label="Logbuch">
          {list.slice(0, limit).map((e) => {
            const safe = isSafetyLog(e);
            return (
              <li key={e.id} class={`log-row${safe ? " safety" : ""}`}>
                <span class="log-time num">{formatClockSeconds(e.at)}</span>
                <span class="log-text">
                  {safe && <Icon name="alert-circle" size={16} class="log-icon" />}
                  <strong>{logLabel(e.kind)}</strong>
                  {e.team_name && <span> · {e.team_name}</span>}
                  {e.user_name && <span class="muted"> · {e.user_name}</span>}
                  <span class="log-detail"> {detailText(e.kind, e.data, game)}</span>
                </span>
              </li>
            );
          })}
        </ol>
      )}
      {list.length > limit && (
        <Button size="sm" icon="chevron-down" onClick={() => setLimit(limit + 300)}>
          Ältere zeigen ({list.length - limit})
        </Button>
      )}
    </div>
  );
}
