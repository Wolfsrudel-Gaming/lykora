import { useState } from "preact/hooks";
import { slugify } from "../lib/format.ts";
import { ROLE_LABELS } from "../lib/roles.ts";
import { href, navigate } from "../lib/router.ts";
import { api, errorText, notify, refreshOrgs, selectOrg, session } from "../lib/session.ts";
import { useStore } from "../lib/store.ts";
import { Avatar, Badge, Button, Card, EmptyState, Field, Input, Notice, PageHeader, SectionHeader, useTitle } from "../ui/components.tsx";
import { Icon } from "../ui/icons.tsx";

export function OrgsPage() {
  useTitle("Organisation");
  const s = useStore(session);
  const isAdmin = s.orgs.some((o) => o.role === "admin");
  const [name, setName] = useState("");
  const [slug, setSlug] = useState("");
  const [slugTouched, setSlugTouched] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const choose = (id: string) => {
    selectOrg(id);
    navigate(href("home"));
  };

  const create = async (e: Event) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const org = await api.createOrg(name.trim(), slug);
      await refreshOrgs();
      selectOrg(org.id);
      notify(`Organisation „${org.name}“ angelegt`, "ok");
      navigate(href("home"));
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div class="page page--narrow stack stack--6">
      <PageHeader title="Organisation" description="Spiele, Events und Mitglieder sind je Organisation getrennt." />
      <Card aria-labelledby="orgs-list">
        <div class="stack stack--3">
          <SectionHeader id="orgs-list" title="Deine Organisationen" />
          {s.orgs.length === 0 ? (
            <EmptyState variant="inline" icon="building" title="Noch keine Organisation">
              Lass dich von einer Admin oder einem Admin einladen.
            </EmptyState>
          ) : (
            <ul class="org-list">
              {s.orgs.map((o) => (
                <li key={o.id} class="org-row">
                  <Avatar name={o.name} square tone={o.id === s.orgId ? "accent" : undefined} />
                  <div class="org-row__main">
                    <strong class="wrap-anywhere">{o.name}</strong>
                    <span class="org-row__meta">
                      <span class="mono">{o.slug}</span>
                      <Badge variant={o.role === "admin" ? "accent" : "neutral"}>{ROLE_LABELS[o.role]}</Badge>
                    </span>
                  </div>
                  {o.id === s.orgId ? (
                    <span class="org-row__current">
                      <Icon name="check-circle" size={16} />
                      Gewählt
                    </span>
                  ) : (
                    <Button size="sm" onClick={() => choose(o.id)}>
                      Wählen
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </div>
      </Card>
      {isAdmin && (
        <Card as="form" onSubmit={create} aria-labelledby="org-new">
          <div class="stack stack--4">
            <SectionHeader id="org-new" title="Neue Organisation" description="Du wirst dort Admin." />
            <Field label="Name">
              <Input
                required
                value={name}
                onInput={(e) => {
                  setName(e.currentTarget.value);
                  if (!slugTouched) setSlug(slugify(e.currentTarget.value));
                }}
              />
            </Field>
            <Field label="Kürzel" hint="2 bis 40 Zeichen: Kleinbuchstaben, Ziffern und Bindestriche">
              <Input
                required
                pattern="[a-z0-9\-]{2,40}"
                value={slug}
                onInput={(e) => {
                  setSlugTouched(true);
                  setSlug(e.currentTarget.value);
                }}
              />
            </Field>
            {error && <Notice status="danger">{error}</Notice>}
            <div class="form-actions">
              <Button type="submit" variant="primary" loading={busy}>
                Anlegen
              </Button>
            </div>
          </div>
        </Card>
      )}
    </div>
  );
}
