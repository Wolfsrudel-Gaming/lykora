import { useEffect, useState } from "preact/hooks";
import { can } from "./lib/roles.ts";
import { href, matchRoute, navigate, useLocation, type Match, type RouteName } from "./lib/router.ts";
import { onLiveReconnect } from "./lib/live.ts";
import { api, currentOrg, restoreSession, selectOrg, session, setTheme, signOut, theme } from "./lib/session.ts";
import { useStore } from "./lib/store.ts";
import { buildLabel, dismissVersion, newerVersion, refreshUpdateHint, updateHint, versionNotice, watchVersion } from "./lib/update.ts";
import { Avatar, Banner, Button, ConfirmHost, ErrorNotice, IconButton, Link, Loading, Menu, Segmented, Sheet, Toasts, type MenuEntry } from "./ui/components.tsx";
import { Icon, Lantern, type IconName } from "./ui/icons.tsx";
import { lazyPage } from "./ui/lazy.tsx";
import { LoginPage } from "./pages/Login.tsx";
import { JoinPage } from "./pages/Join.tsx";
import { OrgsPage } from "./pages/Orgs.tsx";
import { EventsPage } from "./pages/Events.tsx";
import { EventNewPage } from "./pages/EventNew.tsx";
import { EventPage } from "./pages/Event.tsx";
import { MembersPage } from "./pages/Members.tsx";
import { AccountPage } from "./pages/Account.tsx";
import { SettingsPage } from "./pages/Settings.tsx";
import { NotFound } from "./pages/NotFound.tsx";

// Leitstand (mit Karte) und Spiele-Werkzeuge kommen als eigene Chunks.
const ControlPage = lazyPage(() => import("./pages/control/Control.tsx").then((m) => m.ControlPage));
const SupervisorPage = lazyPage(() => import("./pages/control/Supervisor.tsx").then((m) => m.SupervisorPage));
const DesignPage = lazyPage(() => import("./pages/design/Design.tsx").then((m) => m.DesignPage));
const GamesPage = lazyPage(() => import("./pages/games/Games.tsx").then((m) => m.GamesPage));
const GamePage = lazyPage(() => import("./pages/games/Game.tsx").then((m) => m.GamePage));
const MediaPage = lazyPage(() => import("./pages/games/Media.tsx").then((m) => m.MediaPage));
const SoundPage = lazyPage(() => import("./pages/games/Sound.tsx").then((m) => m.SoundPage));
const MaterialsPage = lazyPage(() => import("./pages/games/Materials.tsx").then((m) => m.MaterialsPage));
// Baukasten als eigener Chunk; Assistent und Vor-Ort-Modus kommen über das Verzeichnis der Bereiche.
const EditorPage = lazyPage(() => import("./pages/games/editor/EditorShell.tsx").then((m) => m.EditorShell));
const GameNewPage = lazyPage(() => import("./pages/games/editor/sections.ts").then((m) => m.PAGES.gameNew()));
const OnSitePage = lazyPage(() => import("./pages/games/editor/sections.ts").then((m) => m.PAGES.onSite()));

/** Startseite je nach Rolle: Events für die Spielleitung, Spiele für Autoren. */
function homeRoute(): RouteName {
  const role = currentOrg()?.role;
  if (can(role, "event.read")) return "events";
  if (can(role, "game.read")) return "games";
  return "orgs";
}

function Page({ match }: { match: Match }) {
  const p = match.params;
  switch (match.name) {
    case "orgs":
      return <OrgsPage />;
    case "events":
      return <EventsPage />;
    case "eventNew":
      return <EventNewPage />;
    case "event":
      return <EventPage eventId={p.eventId!} />;
    case "control":
      return <ControlPage eventId={p.eventId!} />;
    case "supervisor":
      return <SupervisorPage eventId={p.eventId!} />;
    case "games":
      return <GamesPage />;
    case "game":
      return <GamePage gameId={p.gameId!} />;
    case "gameMedia":
      return <MediaPage gameId={p.gameId!} />;
    case "gameSound":
      return <SoundPage gameId={p.gameId!} />;
    case "gameMaterials":
      return <MaterialsPage gameId={p.gameId!} />;
    case "gameNew":
      return <GameNewPage />;
    case "onSite":
      return <OnSitePage gameId={p.gameId!} />;
    // Alle drei Baukasten-Adressen nutzen dieselbe Komponente, damit ein Bereichswechsel nicht neu lädt.
    case "editor":
    case "editorSection":
    case "editorStation":
      return <EditorPage gameId={p.gameId!} section={p.section ?? (p.stationId ? "stationen" : undefined)} stationId={p.stationId} />;
    case "members":
      return <MembersPage />;
    case "account":
      return <AccountPage />;
    case "settings":
      return <SettingsPage />;
    default:
      return <NotFound />;
  }
}

function TopBar({ match }: { match: Match | null }) {
  const s = useStore(session);
  const { value: mode, resolved } = useStore(theme);
  const hint = useStore(updateHint);
  const [open, setOpen] = useState(false);
  const loc = useLocation();
  useEffect(() => setOpen(false), [loc.path]);
  // Punkt am Avatar für Admins der Instanz; refreshUpdateHint fragt höchstens alle 10 Minuten.
  useEffect(() => {
    if (!s.instanceAdmin) return;
    const refresh = () => void refreshUpdateHint(() => api.updateStatus());
    refresh();
    const timer = setInterval(refresh, 60_000);
    return () => clearInterval(timer);
  }, [s.instanceAdmin]);
  // Nur für Admins der Instanz: Nach einem Nutzerwechsel im selben Tab könnte der Punkt sonst nachleuchten.
  const dot = s.instanceAdmin && hint.available;
  const org = s.orgs.find((o) => o.id === s.orgId);
  const role = org?.role;
  const section = match?.name ?? "";
  const nav: { to: RouteName; label: string; icon: IconName; active: boolean; show: boolean }[] = [
    { to: "events", label: "Events", icon: "calendar", active: ["events", "eventNew", "event", "control", "supervisor"].includes(section), show: can(role, "event.read") },
    { to: "games", label: "Spiele", icon: "map", active: section.startsWith("game") || section.startsWith("editor") || section === "onSite", show: can(role, "game.read") },
    { to: "members", label: "Mitglieder", icon: "users", active: section === "members", show: can(role, "org.manage") },
  ];
  const visible = nav.filter((n) => n.show);
  const name = s.user?.name ?? "Konto";
  const night = resolved === "night";

  const orgItems: MenuEntry[] = [
    ...(s.orgs.length > 1
      ? ([
          { type: "heading", label: "Organisation wechseln" },
          ...s.orgs.map((o) => ({
            id: `org-${o.id}`,
            label: o.name,
            checked: o.id === s.orgId,
            onSelect: () => {
              if (o.id === s.orgId) return;
              selectOrg(o.id);
              navigate(href(homeRoute()));
            },
          })),
          { type: "separator" },
        ] as MenuEntry[])
      : []),
    { id: "orgs", label: "Organisationen verwalten", icon: "building", onSelect: () => navigate(href("orgs")) },
  ];
  const userItems: MenuEntry[] = [
    { type: "heading", label: s.user?.email ?? name },
    { id: "account", label: "Konto", icon: "user", onSelect: () => navigate(href("account")) },
    { id: "settings", label: dot ? "Einstellungen (Update verfügbar)" : "Einstellungen", icon: "gear", onSelect: () => navigate(href("settings")) },
    { type: "separator" },
    { id: "logout", label: "Abmelden", icon: "logout", onSelect: () => void signOut() },
  ];

  return (
    <header class="topbar">
      <div class="topbar__inner">
        <Link to={href(homeRoute())} class="topbar__brand wordmark" aria-label="Lykora, zur Startseite">
          <Lantern />
          <span class="wordmark-text">Lykora</span>
        </Link>
        <span class="topbar__sep" aria-hidden="true" />
        <div class="topbar__org">
          <Menu items={orgItems} label="Organisation" align="start">
            <span class="topbar__trunc">{org?.name ?? "Organisation"}</span>
          </Menu>
        </div>
        <nav class="topbar__nav" aria-label="Bereiche">
          {visible.map((n) => (
            <Link key={n.to} to={href(n.to)} class="topbar__link" aria-current={n.active ? "page" : undefined}>
              {n.label}
            </Link>
          ))}
        </nav>
        <span class="spacer" />
        <div class="topbar__tools">
          <IconButton
            label={night ? "Tag-Thema einschalten" : "Nacht-Thema einschalten"}
            icon={night ? "sun" : "moon"}
            onClick={() => setTheme(night ? "day" : "night")}
          />
          <div class="topbar__user">
            <Menu items={userItems} label="Konto-Menü" align="end">
              <span class="topbar__avatar">
                <Avatar name={name} size="sm" tone="accent" />
                {dot && <span class="hint-dot" aria-hidden="true" />}
              </span>
              <span class="topbar__user-name">{name}</span>
            </Menu>
          </div>
        </div>
        <span class="topbar__burger">
          <IconButton label="Menü öffnen" icon="menu" aria-expanded={open} onClick={() => setOpen(true)} />
        </span>
      </div>
      <Sheet open={open} title="Menü" onClose={() => setOpen(false)}>
        <div class="sheet-menu">
          <div class="sheet-menu__who">
            <Avatar name={name} tone="accent" />
            <div class="min0">
              <strong>{name}</strong>
              <small>{s.user?.email}</small>
            </div>
          </div>
          <ul class="sheet-menu__list" aria-label="Bereiche">
            {visible.map((n) => (
              <li key={n.to}>
                <Link to={href(n.to)} class="sheet-menu__link" aria-current={n.active ? "page" : undefined}>
                  <Icon name={n.icon} />
                  {n.label}
                </Link>
              </li>
            ))}
          </ul>
          <ul class="sheet-menu__list" aria-label="Konto">
            <li>
              <Link to={href("account")} class="sheet-menu__link" aria-current={section === "account" ? "page" : undefined}>
                <Icon name="user" />
                Konto
              </Link>
            </li>
            <li>
              <Link to={href("settings")} class="sheet-menu__link" aria-current={section === "settings" ? "page" : undefined}>
                <Icon name="gear" />
                {dot ? "Einstellungen (Update verfügbar)" : "Einstellungen"}
              </Link>
            </li>
          </ul>
          <div class="stack stack--2">
            <p class="eyebrow sheet-menu__label">Darstellung</p>
            <Segmented
              label="Thema"
              value={mode}
              options={[
                { id: "night", label: "Nacht", icon: "moon" },
                { id: "day", label: "Tag", icon: "sun" },
                { id: "system", label: "System", icon: "sliders" },
              ]}
              onChange={(v) => setTheme(v)}
            />
          </div>
          <Button variant="secondary" icon="logout" block onClick={() => void signOut()}>
            Abmelden
          </Button>
        </div>
      </Sheet>
    </header>
  );
}

/** Band für alle, wenn der Server seit dem Laden eine andere Version hat. Neu lädt nur der Nutzer selbst. */
function VersionBand() {
  const next = newerVersion(useStore(versionNotice));
  if (!next) return null;
  return (
    <div class="version-band">
      <Banner
        status="info"
        onClose={dismissVersion}
        action={
          <Button size="sm" variant="primary" icon="refresh" onClick={() => window.location.reload()}>
            Neu laden
          </Button>
        }
      >
        Lykora wurde aktualisiert ({buildLabel(next)}). Neu laden, um die neue Version zu nutzen.
      </Banner>
    </div>
  );
}

export function App() {
  const s = useStore(session);
  const loc = useLocation();
  const match = matchRoute(loc.path);
  const signedIn = !!s.token && !!s.user;

  // Versionshinweis: Version beim Laden merken, alle 5 Minuten und nach jedem Wiederverbinden prüfen.
  useEffect(() => {
    if (!signedIn) return;
    return watchVersion(() => api.version(), { onReconnect: onLiveReconnect });
  }, [signedIn]);

  useEffect(() => {
    if (!s.ready || match?.name === "join" || match?.name === "design") return;
    if (!signedIn && match?.name !== "login") {
      const back = loc.path !== "/" ? loc.path + (loc.query.toString() ? `?${loc.query}` : "") : undefined;
      navigate(href("login", {}, { weiter: back }), { replace: true });
    } else if (signedIn && (match?.name === "login" || match?.name === "home")) {
      const next = loc.query.get("weiter");
      navigate(next && next.startsWith("/") && !next.startsWith("//") ? next : href(homeRoute()), { replace: true });
    } else if (signedIn && !s.orgs.length && match?.name !== "orgs" && match?.name !== "account" && match?.name !== "settings") {
      navigate(href("orgs"), { replace: true });
    }
  }, [s.ready, signedIn, match?.name, s.orgs.length]);

  // Ohne Server bleibt die gespeicherte Anmeldung; sobald er wieder antwortet, geht es weiter.
  useEffect(() => {
    if (!s.offline) return;
    const retry = () => void restoreSession();
    const timer = setInterval(retry, 10_000);
    window.addEventListener("online", retry);
    return () => {
      clearInterval(timer);
      window.removeEventListener("online", retry);
    };
  }, [s.offline]);

  // Die Spieler-Landeseite braucht keine Anmeldung.
  if (match?.name === "join") return <JoinPage code={match.params.code!} />;
  // Entwurfsseite: nur über die Adresse /_design, ohne Anmeldung, nicht in der Navigation.
  if (match?.name === "design") return <DesignPage />;
  if (!s.ready && s.offline) {
    return (
      <main class="page page--narrow stack stack--4">
        <h1>Lykora</h1>
        <ErrorNotice error={new Error(`${s.offline} Die Anmeldung bleibt gespeichert; neuer Versuch alle 10 Sekunden.`)} retry={() => void restoreSession()} />
      </main>
    );
  }
  if (!s.ready) return <Loading text="Verbinde …" />;
  if (!signedIn || match?.name === "login") {
    return (
      <>
        <LoginPage />
        <Toasts />
      </>
    );
  }
  return (
    <div class={`shell${match?.name === "control" ? " fill" : ""}`}>
      <a class="sr-only" href="#inhalt">
        Zum Inhalt
      </a>
      <TopBar match={match} />
      <VersionBand />
      <main id="inhalt" class="main">
        {match && match.name !== "home" ? <Page match={match} /> : match ? <Loading /> : <NotFound />}
      </main>
      <ConfirmHost />
      <Toasts />
    </div>
  );
}
