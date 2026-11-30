import { useState } from "preact/hooks";
import { errorText, signIn } from "../lib/session.ts";
import { Button, Field, Input, Notice, useTitle } from "../ui/components.tsx";
import { Lantern } from "../ui/icons.tsx";

export function LoginPage() {
  useTitle("Anmelden");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const submit = async (e: Event) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await signIn(email.trim(), password);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setBusy(false);
    }
  };

  return (
    <main class="login">
      <div class="login__column">
        <header class="login__brand">
          <span class="wordmark wordmark--xl">
            <Lantern />
            Lykora
          </span>
          <p class="login__claim">Der Leitstand für Geländespiele.</p>
        </header>
        <form class="card login__card" onSubmit={submit} aria-labelledby="login-title">
          <h1 id="login-title" class="t-heading">
            Anmelden
          </h1>
          <Field label="E-Mail">
            <Input type="email" name="email" autoComplete="username" required value={email} onInput={(e) => setEmail(e.currentTarget.value)} />
          </Field>
          <Field label="Passwort">
            <Input type="password" name="password" autoComplete="current-password" required value={password} onInput={(e) => setPassword(e.currentTarget.value)} />
          </Field>
          {/* Die Zeile für Fehler hat immer ihre Höhe: nichts rutscht, wenn eine Meldung erscheint. */}
          <div class="login__error">{error && <Notice status="danger">{error}</Notice>}</div>
          <Button type="submit" variant="primary" size="lg" block loading={busy}>
            {busy ? "Melde an …" : "Anmelden"}
          </Button>
        </form>
        <p class="login__help">Zugänge vergibt, wer in deiner Organisation Admin ist.</p>
      </div>
    </main>
  );
}
