"use client";
import { FormEvent, useState } from "react";
import { Field } from "@/components/SignupForm";
import { Alert, Button, Card, SectionTitle } from "@/components/ui";
import { WEEKDAYS } from "@/lib/format";
import { AdminBoard, Settings } from "@/lib/types";
import { useAction } from "./useAction";

export function SettingsTab({ board, me, refresh }: { board: AdminBoard; me: string; refresh: () => Promise<void> }) {
  const [s, setS] = useState<Settings>(board.settings);
  const [admins, setAdmins] = useState((board.admins ?? []).join("\n"));
  const [saved, setSaved] = useState<string | null>(null);
  const { busy, error, run } = useAction(refresh);
  const set = <K extends keyof Settings>(k: K, v: Settings[K]) => setS((p) => ({ ...p, [k]: v }));

  async function save(e: FormEvent) {
    e.preventDefault();
    setSaved(null);
    await run("save", "admin_update_settings", { p: s });
    setSaved("Configurações salvas.");
  }

  async function saveAdmins() {
    setSaved(null);
    const list = admins.split(/[\s,;]+/).map((x) => x.trim().toLowerCase()).filter(Boolean);
    if (!list.includes(me.toLowerCase())) list.push(me.toLowerCase());
    await run("admins", "admin_set_admins", { p_emails: list });
    setSaved("Admins atualizados.");
  }

  return (
    <form onSubmit={save} className="space-y-4">
      <Card>
        <SectionTitle>Agenda semanal</SectionTitle>
        <div className="space-y-3">
          <WhenField label="Jogo" day={s.game_weekday} time={s.game_time} onDay={(v) => set("game_weekday", v)} onTime={(v) => set("game_time", v)} />
          <WhenField label="Fim das inscrições" day={s.deadline_weekday} time={s.deadline_time} onDay={(v) => set("deadline_weekday", v)} onTime={(v) => set("deadline_time", v)} />
          <WhenField label="Sorteio automático" day={s.draw_weekday} time={s.draw_time} onDay={(v) => set("draw_weekday", v)} onTime={(v) => set("draw_time", v)} />
          <Field label="Local" htmlFor="loc">
            <input id="loc" className="input" value={s.location} onChange={(e) => set("location", e.target.value)} placeholder="Quadra da igreja" />
          </Field>
        </div>
      </Card>

      <Card>
        <SectionTitle>Pagamento</SectionTitle>
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-2">
            <Money label="Diária (R$)" id="daily" cents={s.daily_price_cents} onChange={(v) => set("daily_price_cents", v)} />
            <Money label="Mensal (R$)" id="monthly" cents={s.monthly_price_cents} onChange={(v) => set("monthly_price_cents", v)} />
          </div>
          <Field label="Chave Pix" htmlFor="pix">
            <input id="pix" className="input" value={s.pix_key} onChange={(e) => set("pix_key", e.target.value)} />
          </Field>
          <Field label="Nome de quem recebe" htmlFor="pixname">
            <input id="pixname" className="input" value={s.pix_name} onChange={(e) => set("pix_name", e.target.value)} />
          </Field>
          <label className="flex items-center justify-between gap-3 rounded-[var(--radius-input)] border border-line bg-elevated p-3">
            <span>
              <span className="block font-semibold">Mensalistas com prioridade</span>
              <span className="text-xs text-muted">Mensalista inscrito garante vaga antes dos diaristas.</span>
            </span>
            <input type="checkbox" className="size-6 accent-[var(--lime)]" checked={s.monthly_enabled} onChange={(e) => set("monthly_enabled", e.target.checked)} />
          </label>
        </div>
      </Card>

      <Button type="submit" size="lg" className="w-full" loading={busy === "save"}>Salvar configurações</Button>

      <Card>
        <SectionTitle>Admins</SectionTitle>
        <Field label="Um e-mail por linha" htmlFor="admins">
          <textarea id="admins" rows={3} className="input h-auto py-2" value={admins} onChange={(e) => setAdmins(e.target.value)} />
        </Field>
        <Button type="button" variant="secondary" className="mt-3 w-full" loading={busy === "admins"} onClick={saveAdmins}>Salvar admins</Button>
        <AdminPassword admins={board.admins ?? []} me={me} />
      </Card>

      {error && <Alert tone="danger">{error}</Alert>}
      {saved && !error && <Alert tone="lime">{saved}</Alert>}
    </form>
  );
}

function WhenField({ label, day, time, onDay, onTime }: { label: string; day: number; time: string; onDay: (v: number) => void; onTime: (v: string) => void }) {
  const id = label.replace(/\W/g, "");
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm text-muted">{label}</label>
      <div className="grid grid-cols-[1fr_7rem] gap-2">
        <select id={id} className="input" value={day} onChange={(e) => onDay(Number(e.target.value))}>
          {WEEKDAYS.map((d, i) => <option key={d} value={i}>{d}</option>)}
        </select>
        <input type="time" aria-label={`${label} — horário`} className="input" value={time} onChange={(e) => onTime(e.target.value)} />
      </div>
    </div>
  );
}

function Money({ label, id, cents, onChange }: { label: string; id: string; cents: number; onChange: (v: number) => void }) {
  return (
    <Field label={label} htmlFor={id}>
      <input id={id} className="input" inputMode="decimal" defaultValue={(cents / 100).toFixed(2).replace(".", ",")}
        onChange={(e) => onChange(Math.round(Number(e.target.value.replace(/\./g, "").replace(",", ".")) * 100) || 0)} />
    </Field>
  );
}

/** Define a senha de um admin (o próprio ou outro). Não envia e-mail: passe a senha em particular. */
function AdminPassword({ admins, me }: { admins: string[]; me: string }) {
  const [email, setEmail] = useState(admins.find((a) => a !== me.toLowerCase()) ?? me.toLowerCase());
  const [password, setPassword] = useState("");
  const [done, setDone] = useState<string | null>(null);
  const { busy, error, run } = useAction(() => undefined);

  async function save() {
    setDone(null);
    const ok = await run<null>("pwd", "admin_set_password", { p_email: email, p_password: password });
    if (ok !== undefined) {
      setDone(`Senha de ${email} definida. Passe para a pessoa em particular; ela entra em /admin com e-mail e senha.`);
      setPassword("");
    }
  }

  return (
    <div className="mt-5 space-y-3 border-t border-line pt-4">
      <p className="text-sm font-semibold">Definir senha de acesso</p>
      <select aria-label="Admin" className="input" value={email} onChange={(e) => setEmail(e.target.value)}>
        {admins.map((a) => (
          <option key={a} value={a}>{a}{a === me.toLowerCase() ? " (você)" : ""}</option>
        ))}
      </select>
      <input
        type="text"
        aria-label="Nova senha"
        className="input"
        placeholder="Nova senha (mínimo 8 caracteres)"
        autoComplete="new-password"
        value={password}
        onChange={(e) => setPassword(e.target.value)}
      />
      <Button type="button" variant="secondary" className="w-full" loading={busy === "pwd"} disabled={password.length < 8} onClick={save}>
        Salvar senha
      </Button>
      {error && <Alert tone="danger">{error}</Alert>}
      {done && <Alert tone="lime">{done}</Alert>}
      <p className="text-xs text-muted">Para um admin novo: adicione o e-mail na lista acima, salve, e depois defina a senha aqui.</p>
    </div>
  );
}
