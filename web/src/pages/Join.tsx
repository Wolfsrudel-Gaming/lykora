import { appJoinLink, base, serverUrl } from "../lib/base.ts";
import { buttonClass, Card, useTitle } from "../ui/components.tsx";
import { Icon, Lantern } from "../ui/icons.tsx";
import { QrCode } from "../ui/qr.tsx";

const STEPS = [
  "Lykora-App auf dem Android-Handy installieren. Die Spielleitung gibt euch den Link zur App.",
  "Auf „Lykora-App öffnen“ tippen. Die App kennt dann Server und Event.",
  "Öffnet sich nichts: in der App „Code eingeben“ wählen und den Code oben eintippen.",
  "Team anlegen: Name, Farbe und eine Notfallnummer. Die Betreuer-PIN bekommt eure Begleitung von der Spielleitung.",
];

/** Landeseite für Spieler hinter dem Link im Einstiegs-QR; ohne Anmeldung. */
export function JoinPage({ code }: { code: string }) {
  useTitle("Mitspielen");
  const clean = code.trim().toUpperCase();
  const link = appJoinLink(serverUrl(base()), clean);
  return (
    <main class="player">
      <div class="player__column">
        <span class="wordmark wordmark--xl">
          <Lantern />
          Lykora
        </span>
        <h1 class="t-heading player__title">Mitspielen</h1>
        <div class="player__code">
          <span class="eyebrow">Event-Code</span>
          <span class="join-code" aria-label={`Event-Code ${clean.split("").join(" ")}`}>
            {clean}
          </span>
        </div>
        <a class={buttonClass({ variant: "primary", size: "lg", block: true })} href={link}>
          <Icon name="external" />
          Lykora-App öffnen
        </a>
        <Card aria-labelledby="anleitung" class="player__card">
          <h2 id="anleitung" class="t-subhead">
            So geht’s
          </h2>
          <ol class="steps">
            {STEPS.map((text) => (
              <li key={text}>{text}</li>
            ))}
          </ol>
        </Card>
        <Card aria-labelledby="qr-titel" class="player__card">
          <h2 id="qr-titel" class="t-subhead">
            Am Computer?
          </h2>
          <p class="muted">Diesen Code mit der Lykora-App scannen:</p>
          <div class="player__qr">
            <QrCode value={link} label={`QR-Code zum Beitreten mit Code ${clean}`} size={360} />
          </div>
        </Card>
      </div>
    </main>
  );
}
