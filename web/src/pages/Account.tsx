import { useState } from "preact/hooks";
import { ROLE_LABELS } from "../lib/roles.ts";
import { api, errorText, notify, session, signOut } from "../lib/session.ts";
import { useStore } from "../lib/store.ts";
import { Avatar, Badge, Button, Card, Field, Input, Notice, PageHeader, SectionHeader, useTitle } from "../ui/components.tsx";

export function AccountPage() {
  useTitle("Konto");
  const s = useStore(session);
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [repeat, setRepeat] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: Event) => {
    e.preventDefault();
    if (next !== repeat) return setError("Die beiden neuen Passwörter stimmen nicht überein.");
    if (next.length < 10) return setError("Das neue Passwort braucht mindestens 10 Zeichen.");
    setBusy(true);
    setError(null);
    try {
      await api.changePassword(current, next);
      setCurrent("");
      setNext("");
      setRepeat("");
      notify("Passwort geändert. Andere Anmeldungen wurden beendet.", "ok");
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div class="page page--narrow stack stack--6">
      <PageHeader title="Konto" description="Deine Zugangsdaten und Rollen." />
      <Card aria-labelledby="profil" class="account-profile">
        <Avatar name={s.user?.name ?? "?"} size="lg" tone="accent" />
        <div class="account-profile__main">
          <h2 id="profil" class="t-subhead">
            {s.user?.name}
          </h2>
          <p class="muted wrap-anywhere">{s.user?.email}</p>
        </div>
        {s.orgs.length > 0 && (
          <ul class="account-roles" aria-label="Rollen">
            {s.orgs.map((o) => (
              <li key={o.id}>
                <span class="wrap-anywhere">{o.name}</span>
                <Badge variant={o.role === "admin" ? "accent" : "neutral"}>{ROLE_LABELS[o.role]}</Badge>
              </li>
            ))}
          </ul>
        )}
      </Card>
      <Card as="form" onSubmit={submit} aria-labelledby="pw">
        <div class="stack stack--4">
          <SectionHeader id="pw" title="Passwort ändern" description="Beim Ändern werden alle anderen Anmeldungen beendet." />
          <input type="email" autoComplete="username" value={s.user?.email ?? ""} readOnly hidden />
          <Field label="Aktuelles Passwort">
            <Input type="password" autoComplete="current-password" required value={current} onInput={(e) => setCurrent(e.currentTarget.value)} />
          </Field>
          <Field label="Neues Passwort" hint="Mindestens 10 Zeichen">
            <Input type="password" autoComplete="new-password" minLength={10} required value={next} onInput={(e) => setNext(e.currentTarget.value)} />
          </Field>
          <Field label="Neues Passwort wiederholen">
            <Input type="password" autoComplete="new-password" minLength={10} required value={repeat} onInput={(e) => setRepeat(e.currentTarget.value)} />
          </Field>
          {error && <Notice status="danger">{error}</Notice>}
          <div class="form-actions">
            <Button type="submit" variant="primary" loading={busy}>
              Passwort ändern
            </Button>
          </div>
        </div>
      </Card>
      <Card class="account-signout">
        <div>
          <strong>Auf diesem Gerät abmelden</strong>
          <p class="muted">Du musst dich danach neu anmelden.</p>
        </div>
        <Button variant="secondary" icon="logout" onClick={() => void signOut()}>
          Abmelden
        </Button>
      </Card>
    </div>
  );
}
