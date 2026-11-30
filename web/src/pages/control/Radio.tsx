/** Funk: Gesprächsverlauf je Team und an alle, Senden als Nachricht, Hinweis oder Story. */

import { useEffect, useRef, useState } from "preact/hooks";
import { formatClock } from "../../lib/format.ts";
import { audioName, incomingTone, KIND_LABELS, parseCue, senderLabel, senderOptions, thread, TONE_LABELS, unreadByTeam } from "../../lib/messages.ts";
import { api, errorText, notify } from "../../lib/session.ts";
import type { Game, Message, OverviewTeam } from "../../lib/types.ts";
import { Badge, Button, EmptyState, Field, Notice, Select, Textarea } from "../../ui/components.tsx";
import { Icon } from "../../ui/icons.tsx";

export type Thread = string | "all" | "inbox";
export type SendKind = "chat" | "hint" | "story";

/** Zuletzt gesehene Nachricht je Team, über den Wechsel der Reiter hinweg. */
const seen: Record<string, number> = {};
const watchers = new Set<() => void>();

/** Markiert eine Meldung als gelesen und sagt allen Zählern (Reiter, Teamliste) Bescheid. */
function markSeen(teamId: string, id: number): boolean {
  if (id <= (seen[teamId] ?? 0)) return false;
  seen[teamId] = id;
  watchers.forEach((fn) => fn());
  return true;
}

/** Ungelesene Meldungen von Teams, für die Zahl am Reiter. */
export function unreadTotal(messages: Message[]): number {
  return Object.values(unreadByTeam(messages, seen)).reduce((a, b) => a + b, 0);
}

/** Wie unreadTotal, rechnet aber neu, sobald im Funk etwas gelesen wird (der Zähler am Reiter bleibt sonst veraltet). */
export function useUnread(messages: Message[]): number {
  const [, rerender] = useState(0);
  useEffect(() => {
    const fn = () => rerender((n) => n + 1);
    watchers.add(fn);
    return () => void watchers.delete(fn);
  }, []);
  return unreadTotal(messages);
}

export function MessageBubble({ m, game, showTeam, onReply }: { m: Message; game: Game | null; showTeam?: boolean; onReply?: () => void }) {
  const incoming = m.direction === "from_team";
  const tone = incomingTone(m);
  const cue = m.kind === "cue" ? parseCue(m.body) : null;
  const who = incoming ? (m.team_name ?? "Team") : senderLabel(m.sender, game);
  const to = !incoming ? (m.team_id ? (m.team_name ?? "Team") : "alle") : null;
  return (
    <li class={`msg ${incoming ? "in" : "out"}${m.team_id === null ? " broadcast" : ""}${tone !== "normal" ? ` tone-${tone}` : ""}`}>
      <div class="msg-head">
        <strong class="msg-who">{who}</strong>
        {to && (showTeam || m.team_id === null) && <span class="muted">an {to}</span>}
        {m.kind !== "chat" && <Badge variant="neutral">{KIND_LABELS[m.kind]}</Badge>}
        {tone !== "normal" && (
          <Badge variant="warn">
            <Icon name="alert" size={16} />
            {TONE_LABELS[tone]}
          </Badge>
        )}
        <span class="msg-time num">{formatClock(m.created_at)}</span>
      </div>
      {cue ? (
        <p class="msg-cue">
          <Icon name="sound" size={16} />
          <span>
            Klang „{audioName(cue.audio)}“ mit {Math.round((cue.volume ?? 0.8) * 100)} %{cue.text ? ` · ${cue.text}` : ""}
          </span>
        </p>
      ) : (
        <p class="msg-body">{m.body}</p>
      )}
      {!incoming && m.user_name && <span class="msg-by">gesendet von {m.user_name}</span>}
      {incoming && onReply && (
        <Button size="sm" icon="send" class="msg-reply" onClick={onReply}>
          Antworten
        </Button>
      )}
    </li>
  );
}

export function Radio({
  eventId,
  game,
  teams,
  messages,
  canSend,
  preset,
  onSent,
}: {
  eventId: string;
  game: Game | null;
  teams: OverviewTeam[];
  messages: Message[];
  canSend: boolean;
  preset: { thread: Thread; kind: SendKind; key: number } | null;
  onSent: () => void;
}) {
  const [current, setCurrent] = useState<Thread>(preset?.thread ?? "inbox");
  const [kind, setKind] = useState<SendKind>(preset?.kind ?? "chat");
  const [sender, setSender] = useState("hq");
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [, rerender] = useState(0);
  const list = useRef<HTMLOListElement>(null);
  const input = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    if (!preset) return;
    setCurrent(preset.thread);
    setKind(preset.kind);
    input.current?.focus();
  }, [preset?.key]);

  const shown = current === "inbox" ? messages.filter((m) => m.direction === "from_team") : thread(messages, current === "all" ? null : current);

  // Was im offenen Verlauf steht, gilt als gelesen; der Zähler am Reiter rechnet sofort neu.
  useEffect(() => {
    if (current === "all") return;
    let changed = false;
    for (const m of shown) if (m.direction === "from_team" && m.team_id && markSeen(m.team_id, m.id)) changed = true;
    if (changed) rerender((n) => n + 1);
    list.current?.lastElementChild?.scrollIntoView({ block: "nearest" });
  }, [current, shown.length]);

  const reply = (teamId: string) => {
    setCurrent(teamId);
    setKind("chat");
    setTimeout(() => input.current?.focus(), 0);
  };

  const unread = unreadByTeam(messages, seen);
  const target = current === "inbox" || current === "all" ? null : current;
  const teamName = (id: string) => teams.find((t) => t.id === id)?.name ?? "Team";
  const hintBlocked = kind === "hint" && !target;

  const send = async (e: Event) => {
    e.preventDefault();
    if (!body.trim() || hintBlocked) return;
    setBusy(true);
    try {
      await api.sendMessage(eventId, { teamId: target, body: body.trim(), kind, sender });
      setBody("");
      notify(target ? `An ${teamName(target)} gesendet` : "An alle Teams gesendet", "ok");
      onSent();
    } catch (err) {
      notify(errorText(err), "error");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div class="radio">
      <div class="radio-threads">
        <Field label="Verlauf">
          <Select id="funk-verlauf" value={current} onChange={(e) => setCurrent(e.currentTarget.value)}>
            <option value="inbox">Eingang (alle Meldungen von Teams)</option>
            <option value="all">An alle Teams</option>
            {teams.map((t) => (
              <option key={t.id} value={t.id}>
                {t.name}
                {unread[t.id] ? ` (${unread[t.id]} neu)` : ""}
              </option>
            ))}
          </Select>
        </Field>
      </div>
      <div class="radio-log">
        {shown.length === 0 ? (
          <EmptyState icon="radio" title={current === "inbox" ? "Noch keine Meldungen von Teams" : "Noch keine Nachrichten"} >
            {current === "inbox" ? "Schnellmeldungen der Teams erscheinen hier sofort." : canSend ? "Schreib unten die erste Nachricht." : undefined}
          </EmptyState>
        ) : (
          <ol class="msgs" ref={list} aria-live="polite" aria-label="Nachrichten">
            {shown.slice(-200).map((m) => (
              <MessageBubble
                key={m.id}
                m={m}
                game={game}
                showTeam={current === "inbox" || current === "all"}
                onReply={canSend && current === "inbox" && m.team_id ? () => reply(m.team_id!) : undefined}
              />
            ))}
          </ol>
        )}
      </div>
      {canSend && current === "inbox" && <p class="radio-hint">Zum Antworten bei einer Meldung „Antworten“ wählen oder oben ein Team oder „An alle Teams“.</p>}
      {canSend && current !== "inbox" && (
        <form class="composer" onSubmit={send}>
          <div class="composer-head">
            <span class="t-eyebrow">An {target ? teamName(target) : "alle Teams"}</span>
          </div>
          <div class="grid-2">
            <Field label="Art">
              <Select value={kind} onChange={(e) => setKind(e.currentTarget.value as SendKind)}>
                <option value="chat">Nachricht</option>
                <option value="hint">Hinweis</option>
                <option value="story">Story</option>
              </Select>
            </Field>
            <Field label="Absender">
              <Select value={sender} onChange={(e) => setSender(e.currentTarget.value)}>
                {senderOptions(game).map((o) => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </Select>
            </Field>
          </div>
          <label for="funk-text" class="sr-only">
            Text
          </label>
          <Textarea
            id="funk-text"
            innerRef={input}
            value={body}
            maxLength={2000}
            rows={2}
            placeholder={kind === "hint" ? "Hinweis für das Team …" : "Funkspruch …"}
            onInput={(e) => setBody(e.currentTarget.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && (e.ctrlKey || e.metaKey)) void send(e);
            }}
          />
          {hintBlocked && <Notice status="info">Hinweise gehen an ein bestimmtes Team. Wähle oben unter „Verlauf“ ein Team.</Notice>}
          <div class="composer-foot">
            <span class="small muted">Strg+Enter sendet</span>
            <Button type="submit" variant="primary" icon="send" loading={busy} disabled={!body.trim() || hintBlocked}>
              Senden
            </Button>
          </div>
        </form>
      )}
    </div>
  );
}
