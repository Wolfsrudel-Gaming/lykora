import { useState } from "preact/hooks";
import { plural } from "../lib/format.ts";
import { can, ROLE_HINTS, ROLE_LABELS, ROLES } from "../lib/roles.ts";
import { api, errorText, notify, refreshOrgs, session } from "../lib/session.ts";
import { useStore } from "../lib/store.ts";
import type { Member, Role } from "../lib/types.ts";
import { Avatar, Badge, Button, Card, DataTable, EmptyState, ErrorState, Field, Input, Menu, Notice, PageHeader, Select, SectionHeader, confirm, useLoad, useTitle, type Column } from "../ui/components.tsx";

export function MembersPage() {
  useTitle("Mitglieder");
  const s = useStore(session);
  const org = s.orgs.find((o) => o.id === s.orgId);
  const admin = can(org?.role, "org.manage");
  const { data, error, loading, reload, setData } = useLoad(() => (s.orgId && admin ? api.members(s.orgId) : Promise.resolve([])), [s.orgId, admin]);

  if (!admin) {
    return (
      <div class="page page--narrow stack stack--6">
        <PageHeader title="Mitglieder" />
        <Notice status="info">Mitglieder verwalten nur Admins der Organisation.</Notice>
      </div>
    );
  }

  const changeRole = async (m: Member, role: Role) => {
    if (m.role === role) return;
    try {
      await api.addMember(s.orgId!, { email: m.email, role });
      setData((data ?? []).map((x) => (x.id === m.id ? { ...x, role } : x)));
      if (m.id === s.user?.id) await refreshOrgs();
      notify(`${m.name} ist jetzt ${ROLE_LABELS[role]}`, "ok");
    } catch (err) {
      notify(errorText(err), "error");
      reload();
    }
  };

  const remove = async (m: Member) => {
    const answer = await confirm({
      title: "Mitglied entfernen?",
      body: <p>{m.name} verliert den Zugang zu dieser Organisation. Das Konto selbst bleibt bestehen.</p>,
      confirm: "Entfernen",
    });
    if (!answer.ok) return;
    try {
      await api.removeMember(s.orgId!, m.id);
      setData((data ?? []).filter((x) => x.id !== m.id));
      notify(`${m.name} entfernt`, "ok");
    } catch (err) {
      notify(errorText(err), "error");
    }
  };

  const columns: Column<Member>[] = [
    {
      key: "name",
      header: "Name",
      label: "",
      cell: (m) => (
        <span class="member-name">
          <Avatar name={m.name} size="sm" tone={m.role === "admin" ? "accent" : undefined} />
          <span class="member-name__text">
            <strong>{m.name}</strong>
            {m.id === s.user?.id && <span class="muted"> (du)</span>}
          </span>
          {m.disabled && (
            <Badge variant="warn" dot>
              Gesperrt
            </Badge>
          )}
        </span>
      ),
    },
    { key: "email", header: "E-Mail", cell: (m) => <span class="wrap-anywhere">{m.email}</span> },
    { key: "role", header: "Rolle", cell: (m) => <Badge variant={m.role === "admin" ? "accent" : "neutral"}>{ROLE_LABELS[m.role]}</Badge> },
    {
      key: "actions",
      header: "Aktionen",
      actions: true,
      cell: (m) =>
        m.id === s.user?.id ? null : (
          <Menu
            label={`Aktionen für ${m.name}`}
            items={[
              { type: "heading", label: "Rolle ändern" },
              ...ROLES.map((r) => ({ id: `role-${r}`, label: ROLE_LABELS[r], checked: m.role === r, onSelect: () => void changeRole(m, r) })),
              { type: "separator" },
              { id: "remove", label: "Entfernen", icon: "trash", danger: true, onSelect: () => void remove(m) },
            ]}
          />
        ),
    },
  ];

  return (
    <div class="page stack stack--6 members">
      <PageHeader title="Mitglieder" description={org?.name ? `Wer in „${org.name}“ Zugang hat.` : "Wer Zugang hat."} />
      {error && !data ? (
        <ErrorState error={error} retry={reload} />
      ) : (
        <Card aria-labelledby="members-list">
          <div class="stack stack--3">
            <SectionHeader id="members-list" title="Wer Zugang hat" description={data ? plural(data.length, "Mitglied", "Mitglieder") : undefined} />
            <div class="members-table">
              <DataTable
                caption="Mitglieder der Organisation"
                columns={columns}
                rows={data ?? []}
                rowKey={(m) => m.id}
                loading={loading && !data}
                empty={<EmptyState variant="inline" icon="users" title="Keine Mitglieder" />}
              />
            </div>
          </div>
        </Card>
      )}
      <div class="grid-12">
        <div class="col-8">
          <AddMember orgId={s.orgId!} onAdded={(m) => setData([...(data ?? []).filter((x) => x.id !== m.id), m].sort((a, b) => a.name.localeCompare(b.name, "de")))} />
        </div>
        <Card class="col-4" aria-labelledby="roles">
          <div class="stack stack--4">
            <SectionHeader id="roles" title="Rollen" description="Was wer darf." />
            <ul class="role-list">
              {ROLES.map((r) => (
                <li key={r}>
                  <Badge variant={r === "admin" ? "accent" : "neutral"}>{ROLE_LABELS[r]}</Badge>
                  <p>{ROLE_HINTS[r]}</p>
                </li>
              ))}
            </ul>
          </div>
        </Card>
      </div>
    </div>
  );
}

function AddMember({ orgId, onAdded }: { orgId: string; onAdded: (m: Member) => void }) {
  const [email, setEmail] = useState("");
  const [name, setName] = useState("");
  const [password, setPassword] = useState("");
  const [role, setRole] = useState<Role>("supervisor");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: Event) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const m = await api.addMember(orgId, { email: email.trim(), name: name.trim() || undefined, password: password || undefined, role });
      onAdded({ ...m, disabled: false, role });
      notify(`${m.name} hinzugefügt`, "ok");
      setEmail("");
      setName("");
      setPassword("");
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card as="form" onSubmit={submit} aria-labelledby="member-new">
      <div class="stack stack--4">
        <SectionHeader
          id="member-new"
          title="Mitglied hinzufügen"
          description="Gibt es die E-Mail schon, bekommt die Person nur die Rolle. Für neue Konten Name und ein Startpasswort (mindestens 10 Zeichen) angeben und sicher weitergeben."
        />
        <div class="grid-2">
          <Field label="E-Mail">
            <Input type="email" required value={email} onInput={(e) => setEmail(e.currentTarget.value)} />
          </Field>
          <Field label="Rolle">
            <Select value={role} onChange={(e) => setRole(e.currentTarget.value as Role)}>
              {ROLES.map((r) => (
                <option key={r} value={r}>
                  {ROLE_LABELS[r]}
                </option>
              ))}
            </Select>
          </Field>
          <Field label="Name (neues Konto)">
            <Input value={name} autoComplete="off" onInput={(e) => setName(e.currentTarget.value)} />
          </Field>
          <Field label="Startpasswort (neues Konto)">
            <Input type="password" minLength={10} autoComplete="new-password" value={password} onInput={(e) => setPassword(e.currentTarget.value)} />
          </Field>
        </div>
        {error && <Notice status="danger">{error}</Notice>}
        <div class="form-actions">
          <Button type="submit" variant="primary" icon="plus" loading={busy}>
            Hinzufügen
          </Button>
        </div>
      </div>
    </Card>
  );
}
