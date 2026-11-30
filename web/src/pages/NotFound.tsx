import { href } from "../lib/router.ts";
import { ButtonLink, PageHeader, useTitle } from "../ui/components.tsx";

export function NotFound() {
  useTitle("Nicht gefunden");
  return (
    <div class="page page--narrow stack stack--6">
      <PageHeader title="Seite nicht gefunden" description="Diese Adresse gibt es im Dashboard nicht. Prüfe den Link oder geh zurück zur Startseite." />
      <div>
        <ButtonLink to={href("home")} variant="primary" icon="home">
          Zur Startseite
        </ButtonLink>
      </div>
    </div>
  );
}
