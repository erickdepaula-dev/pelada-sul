"use client";
import { Session } from "@supabase/supabase-js";
import { FormEvent, useCallback, useEffect, useState } from "react";
import { CourtTab } from "@/components/admin/CourtTab";
import { PlayersTab } from "@/components/admin/PlayersTab";
import { RoundTab } from "@/components/admin/RoundTab";
import { SettingsTab } from "@/components/admin/SettingsTab";
import { Field } from "@/components/SignupForm";
import { Alert, Brand, Button, Card, cx } from "@/components/ui";
import { rpc, SESSION_EXPIRED_EVENT, SESSION_EXPIRED_MSG, supabase } from "@/lib/supabase";
import { AdminBoard } from "@/lib/types";

const TABS = [
  { id: "rodada", label: "Rodada" },
  { id: "quadra", label: "Quadra" },
  { id: "jogadores", label: "Jogadores" },
  { id: "config", label: "Config" },
] as const;
type TabId = (typeof TABS)[number]["id"];

export default function AdminPage() {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [isAdmin, setIsAdmin] = useState<boolean | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  useEffect(() => {
    const sb = supabase();
    sb.auth.getSession().then(({ data }) => setSession(data.session));
    const { data } = sb.auth.onAuthStateChange((_e, s) => setSession(s));
    // Uma ação chegou ao banco sem login válido: sai e mostra o login com o aviso.
    const onExpired = () => {
      setNotice(SESSION_EXPIRED_MSG);
      sb.auth.signOut({ scope: "local" }).finally(() => setSession(null));
    };
    window.addEventListener(SESSION_EXPIRED_EVENT, onExpired);
    return () => {
      data.subscription.unsubscribe();
      window.removeEventListener(SESSION_EXPIRED_EVENT, onExpired);
    };
  }, []);

  useEffect(() => {
    if (!session) return;
    rpc<boolean>("is_admin").then(setIsAdmin, () => setIsAdmin(false));
  }, [session]);

  if (session === undefined) return <Brand subtitle="Painel do admin" />;
  if (!session) return <Login notice={notice} />;
  if (isAdmin === null) return <Brand subtitle="Painel do admin" />;
  if (!isAdmin)
    return (
      <>
        <Brand subtitle="Painel do admin" />
        <Alert tone="danger">
          {session.user.email} não está na lista de admins. Peça para um admin te adicionar em Config.
        </Alert>
        <Button variant="ghost" className="mt-3" onClick={() => supabase().auth.signOut()}>Sair</Button>
      </>
    );
  return <Panel email={session.user.email ?? ""} />;
}

function Panel({ email }: { email: string }) {
  const [tab, setTab] = useState<TabId>("rodada");
  const [board, setBoard] = useState<AdminBoard | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      setBoard(await rpc<AdminBoard>("admin_board"));
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);
  // Carrega ao abrir e se mantém atualizado: a cada 20s e quando o admin volta para a aba
  // (ex.: alguém tocou em "Já paguei" com o painel aberto).
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- carga inicial
    refresh();
    const id = setInterval(refresh, 20_000);
    const onVisible = () => document.visibilityState === "visible" && refresh();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [refresh]);

  return (
    <>
      <div className="flex items-center justify-between pt-5 pb-3">
        <h1 className="font-brush text-3xl"><span className="text-lime">Admin</span> SUL</h1>
        <Button variant="ghost" size="sm" onClick={() => supabase().auth.signOut()} title={email}>Sair</Button>
      </div>
      <div role="tablist" className="sticky top-0 z-10 -mx-4 mb-4 flex gap-1 border-b border-line bg-bg/90 px-4 py-2 backdrop-blur">
        {TABS.map((t) => (
          <button
            key={t.id}
            role="tab"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={cx("h-9 flex-1 rounded-full text-sm font-semibold", tab === t.id ? "bg-lime text-black" : "text-muted hover:text-chalk")}
          >
            {t.label}
          </button>
        ))}
      </div>
      {error && <div className="mb-3"><Alert tone="danger">{error}</Alert></div>}
      {!board ? (
        <Card><p className="text-sm text-muted">Carregando…</p></Card>
      ) : tab === "rodada" ? (
        <RoundTab board={board} refresh={refresh} onOpenCourt={() => setTab("quadra")} />
      ) : tab === "quadra" ? (
        <CourtTab board={board} refresh={refresh} />
      ) : tab === "jogadores" ? (
        <PlayersTab monthlyEnabled={board.settings.monthly_enabled} />
      ) : (
        <SettingsTab board={board} me={email} refresh={refresh} />
      )}
    </>
  );
}

function Login({ notice }: { notice: string | null }) {
  const [mode, setMode] = useState<"senha" | "codigo">("senha");
  return (
    <>
      <Brand subtitle="Painel do admin" />
      {notice && <div className="mb-3"><Alert tone="warning">{notice}</Alert></div>}
      <div role="tablist" className="mb-3 grid grid-cols-2 gap-1 rounded-full border border-line p-1">
        {([["senha", "E-mail e senha"], ["codigo", "Código por e-mail"]] as const).map(([id, label]) => (
          <button
            key={id}
            role="tab"
            aria-selected={mode === id}
            onClick={() => setMode(id)}
            className={cx("h-9 rounded-full text-sm font-semibold", mode === id ? "bg-lime text-black" : "text-muted hover:text-chalk")}
          >
            {label}
          </button>
        ))}
      </div>
      {mode === "senha" ? <PasswordLogin /> : <CodeLogin />}
    </>
  );
}

function PasswordLogin() {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    const { error } = await supabase().auth.signInWithPassword({ email: email.trim().toLowerCase(), password });
    setLoading(false);
    if (error) setError(/invalid/i.test(error.message) ? "E-mail ou senha incorretos." : error.message);
  }

  return (
    <Card>
      <form onSubmit={submit} className="space-y-3">
        <Field label="E-mail do admin" htmlFor="email">
          <input id="email" type="email" required autoComplete="username" className="input" value={email} onChange={(e) => setEmail(e.target.value)} />
        </Field>
        <Field label="Senha" htmlFor="password">
          <input id="password" type="password" required autoComplete="current-password" className="input" value={password} onChange={(e) => setPassword(e.target.value)} />
        </Field>
        {error && <Alert tone="danger">{error}</Alert>}
        <Button type="submit" className="w-full" loading={loading}>Entrar</Button>
        <p className="text-xs text-muted">Sem senha ainda? Peça para outro admin definir em Config → Admins.</p>
      </form>
    </Card>
  );
}

function CodeLogin() {
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [sent, setSent] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const cleanEmail = email.trim().toLowerCase();

  async function send(e?: FormEvent) {
    e?.preventDefault();
    setLoading(true);
    setError(null);
    const { error } = await supabase().auth.signInWithOtp({
      email: cleanEmail,
      options: { emailRedirectTo: `${location.origin}/admin`, shouldCreateUser: true },
    });
    setLoading(false);
    if (error) setError(/rate|seconds/i.test(error.message) ? "Aguarde um pouco antes de pedir outro código." : error.message);
    else setSent(true);
  }

  // Entrar com o código do e-mail, nesta mesma aba (não depende de qual app abre o link).
  async function verify(e: FormEvent) {
    e.preventDefault();
    setLoading(true);
    setError(null);
    const { error } = await supabase().auth.verifyOtp({ email: cleanEmail, token: code.trim(), type: "email" });
    setLoading(false);
    if (error) setError("Código inválido ou vencido. Confira o último e-mail ou peça outro código.");
  }

  return (
    <Card>
        {sent ? (
          <form onSubmit={verify} className="space-y-3">
            <p className="text-sm text-muted">
              Enviamos um e-mail para <strong className="text-chalk">{cleanEmail}</strong>. Digite o código que veio nele:
            </p>
            <Field label="Código do e-mail" htmlFor="code">
              <input
                id="code"
                className="input text-center text-2xl tracking-[0.4em]"
                inputMode="numeric"
                autoComplete="one-time-code"
                maxLength={10}
                value={code}
                onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))}
                autoFocus
              />
            </Field>
            {error && <Alert tone="danger">{error}</Alert>}
            <Button type="submit" className="w-full" loading={loading} disabled={code.length < 6}>Entrar</Button>
            <p className="text-xs text-muted">Também dá para tocar no link do e-mail, desde que ele abra neste mesmo navegador.</p>
            <div className="flex justify-between">
              <Button type="button" variant="ghost" size="sm" onClick={() => { setSent(false); setCode(""); setError(null); }}>Trocar e-mail</Button>
              <Button type="button" variant="ghost" size="sm" onClick={() => send()}>Reenviar código</Button>
            </div>
          </form>
        ) : (
          <form onSubmit={send} className="space-y-3">
            <Field label="E-mail do admin" htmlFor="email">
              <input id="email" type="email" required autoComplete="email" className="input" value={email} onChange={(e) => setEmail(e.target.value)} />
            </Field>
            {error && <Alert tone="danger">{error}</Alert>}
            <Button type="submit" className="w-full" loading={loading}>Receber código de acesso</Button>
          </form>
        )}
    </Card>
  );
}
