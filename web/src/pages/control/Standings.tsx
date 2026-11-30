/** Rangliste (Tabelle, in schmalen Panels als Karten) und Export der Ergebnisse. */

import { useState } from "preact/hooks";
import { saveBlob } from "../../lib/download.ts";
import { formatDuration, plural } from "../../lib/format.ts";
import { api, errorText, notify } from "../../lib/session.ts";
import type { OverviewTeam } from "../../lib/types.ts";
import { Badge, Button, EmptyState, ErrorState, SkeletonRows, TeamDot, useLoad } from "../../ui/components.tsx";
import { Icon } from "../../ui/icons.tsx";

export function ExportButton({ eventId, file, label }: { eventId: string; file: "results.csv" | "log.csv"; label: string }) {
  const [busy, setBusy] = useState(false);
  return (
    <Button
      size="sm"
      icon="download"
      loading={busy}
      onClick={async () => {
        setBusy(true);
        try {
          saveBlob(await api.exportFile(eventId, file), file);
        } catch (err) {
          notify(errorText(err), "error");
        } finally {
          setBusy(false);
        }
      }}
    >
      {label}
    </Button>
  );
}

export function Standings({ eventId, teams, tick }: { eventId: string; teams: OverviewTeam[]; tick: number }) {
  const { data, error, loading, reload } = useLoad(() => api.standings(eventId), [eventId, tick]);
  return (
    <div class="tab-stack">
      <div class="tab-toolbar">
        <span class="t-eyebrow">Rangliste</span>
        <ExportButton eventId={eventId} file="results.csv" label="Ergebnisse (CSV)" />
      </div>
      {error && !data ? (
        <ErrorState title="Rangliste nicht geladen" error={error} retry={reload} />
      ) : loading && !data ? (
        <SkeletonRows rows={4} label="Rangliste lädt …" />
      ) : !data?.length ? (
        <EmptyState icon="trophy" title="Noch keine Teams">
          Sobald Teams beitreten, erscheint hier die Rangliste.
        </EmptyState>
      ) : (
        <div class="standings-wrap">
          <div class="st-head" aria-hidden="true">
            <span class="st-h-rank">Rang</span>
            <span class="st-h-team">Team</span>
            <span class="st-h-prog">Fortschritt</span>
            <span class="st-h-pts">Punkte</span>
            <span class="st-h-time">Zeit</span>
          </div>
          <ol class="standings" aria-label="Rangliste">
            {data.map((r) => {
              const t = teams.find((x) => x.id === r.teamId);
              const stations = t?.progress.stations ?? 0;
              const share = stations > 0 ? Math.round((r.solved / stations) * 100) : 0;
              return (
                <li key={r.teamId} class={`st-row${r.rank === 1 ? " first" : ""}`}>
                  <span class="st-rank num">
                    {r.rank === 1 && <Icon name="trophy" size={16} />}
                    <span class="sr-only">Rang </span>
                    {r.rank}
                  </span>
                  <span class="st-team">
                    {t && <TeamDot color={t.color} id={t.id} />}
                    <span class="st-name">
                      <strong>{r.name ?? t?.name ?? "Team"}</strong>
                      <span class="st-sub">
                        {r.fragments > 0 && `${plural(r.fragments, "Fragment", "Fragmente")}`}
                        {r.fragments > 0 && r.hintsUsed > 0 && " · "}
                        {r.hintsUsed > 0 && plural(r.hintsUsed, "Hinweis", "Hinweise")}
                      </span>
                    </span>
                  </span>
                  <span class="st-prog">
                    <span class={`progress${r.finished ? " is-done" : ""}`} aria-hidden="true">
                      <span style={{ width: `${share}%` }} />
                    </span>
                    <span class="progress-label">{stations > 0 ? `${r.solved}/${stations} Stationen` : `${r.solved} Stationen`}</span>
                  </span>
                  <span class="st-pts num">
                    {r.points}
                    <span class="st-unit"> Punkte</span>
                  </span>
                  <span class="st-time">
                    {r.finished ? (
                      <Badge variant="ok">
                        <Icon name="check" size={16} />
                        <span class="num">{r.finishTime !== null ? formatDuration(r.finishTime) : "Im Ziel"}</span>
                      </Badge>
                    ) : (
                      <span class="muted">unterwegs</span>
                    )}
                  </span>
                </li>
              );
            })}
          </ol>
        </div>
      )}
    </div>
  );
}
