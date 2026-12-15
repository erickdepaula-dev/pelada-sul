"use client";
import { FormEvent, useState } from "react";
import { Field } from "@/components/SignupForm";
import { Alert, Button, Card, Chip, cx, PositionChip, SectionTitle, TeamDot } from "@/components/ui";
import { fmtDateTime, fmtDateTitle, maskPhone, waLink } from "@/lib/format";
import { AdminBoard, Entry, groupBoard, LIMITS, Position, Team, TEAM_META, TEAMS, teamsOf } from "@/lib/types";
import { useAction } from "./useAction";

const STATUS_LABEL = {
  open: { text: "Inscrições abertas", tone: "lime" as const },
  closed: { text: "Inscrições encerradas", tone: "warning" as const },
  drawn: { text: "Times sorteados", tone: "lime" as const },
  played: { text: "Jogada", tone: "neutral" as const },
  cancelled: { text: "Cancelada", tone: "danger" as const },
};

export function messageFor(e: Entry, gameAt: string) {
  const when = fmtDateTime(gameAt);
  if (e.slot === "confirmed" && e.team)
    return `Oi, ${e.name}! Você está no time ${TEAM_META[e.team].label} na pelada de ${when}. Bom jogo! ⚽`;
  if (e.slot === "confirmed" && e.fixed_gk)
    return `Oi, ${e.name}! Você é goleiro fixo na pelada de ${when}. Bom jogo! ⚽`;
  if (e.slot === "confirmed") return `Oi, ${e.name}! Você está confirmado na pelada de ${when}. ⚽`;
  return `Oi, ${e.name}! Você está em ${e.wait_pos}º na lista de espera da pelada de ${when}. Aviso se abrir vaga.`;
}

export function RoundTab({ board, refresh, onOpenCourt }: { board: AdminBoard; refresh: () => Promise<void>; onOpenCourt: () => void }) {
  const { round, entries } = board;
  const g = groupBoard(entries);
  const { busy, error, run } = useAction(refresh);
  const [confirmDraw, setConfirmDraw] = useState(false);
  const [missingGk, setMissingGk] = useState<number | null>(null);
  const drawn = round.status === "drawn";
  const status = STATUS_LABEL[round.status];

  async function draw(force = false) {
    const res = await run<{ ok: boolean; missing_gk?: number }>("draw", "admin_draw", { p_force_rotation: force, p_round: round.id });
    setConfirmDraw(false);
    setMissingGk(res && !res.ok ? res.missing_gk ?? null : null);
  }

  // Com 2 ou mais goleiros o sorteio roda sozinho (2 = goleiros fixos); com menos, pede revezamento.
  const gkShort = 2 - g.gks.length;
  const claimedCount = entries.filter((e) => e.payment === "claimed").length;
  const presentCount = entries.filter((e) => e.slot === "confirmed" && e.attended === true).length;

  return (
    <>
      <Card className="mb-4">
        <div className="flex items-start justify-between gap-2">
          <div>
            <p className="text-lg font-bold">{fmtDateTitle(round.game_at)}</p>
            <p className="text-sm text-muted">
              Prazo {fmtDateTime(round.deadline_at, false)} · Sorteio {fmtDateTime(round.draw_at, false)}
            </p>
          </div>
          <Chip tone={status.tone}>{status.text}</Chip>
        </div>
        <p className="mt-3 text-sm">
          🧤 {g.gks.length}/{LIMITS.gk} · ⚽ {g.field.length}/{LIMITS.field} · ⏳ {g.waitlist.length}/{LIMITS.waitlist}
        </p>

        {gkShort > 0 && round.status !== "cancelled" && (
          <div className="mt-3">
            <Alert tone="warning">
              Falta{gkShort > 1 ? "m" : ""} {gkShort} goleiro{gkShort > 1 ? "s" : ""} (o mínimo é 2, fixos um em cada gol).
              Mude alguém da linha para o gol (toque no jogador) ou sorteie com revezamento.
            </Alert>
          </div>
        )}
        {!drawn && round.status !== "cancelled" && round.status !== "played" && (
          <p className="mt-3 text-xs text-muted">
            {presentCount > 0
              ? `${presentCount} marcado${presentCount > 1 ? "s" : ""} presente${presentCount > 1 ? "s" : ""} na Quadra: o sorteio usa os presentes e quem não chegou vai para o último time.`
              : "Ninguém marcado presente na Quadra: o sorteio usa todos os confirmados."}
          </p>
        )}
        {claimedCount > 0 && (
          <div className="mt-3">
            <Alert tone="warning">
              {claimedCount} jogador{claimedCount > 1 ? "es avisaram" : " avisou"} que pagou. Confira o Pix e confirme.
              <Button size="sm" className="mt-2 w-full" onClick={onOpenCourt}>Ver pagamentos</Button>
            </Alert>
          </div>
        )}
        {missingGk !== null && (
          <div className="mt-3 space-y-2">
            <Alert tone="danger">O sorteio não rodou: faltam {missingGk} goleiro(s).</Alert>
            <Button variant="secondary" className="w-full" loading={busy === "draw"} onClick={() => draw(true)}>
              Sortear com revezamento no gol
            </Button>
          </div>
        )}

        <div className="mt-4 grid grid-cols-2 gap-2">
          {confirmDraw ? (
            <>
              <Button loading={busy === "draw"} onClick={() => draw(false)}>Confirmar {drawn ? "ressorteio" : "sorteio"}</Button>
              <Button variant="ghost" onClick={() => setConfirmDraw(false)}>Voltar</Button>
            </>
          ) : (
            <Button className="col-span-2" disabled={round.status === "cancelled" || round.status === "played"} onClick={() => setConfirmDraw(true)}>
              🎲 {drawn ? "Ressortear times" : "Sortear agora"}
            </Button>
          )}
          {round.status !== "open" && round.status !== "played" && (
            <Button variant="secondary" loading={busy === "reopen"} onClick={() => run("reopen", "admin_set_round_status", { p_round: round.id, p_status: "open" })}>
              Reabrir inscrições
            </Button>
          )}
          {round.status === "open" && (
            <Button variant="secondary" loading={busy === "close"} onClick={() => run("close", "admin_set_round_status", { p_round: round.id, p_status: "closed" })}>
              Encerrar inscrições
            </Button>
          )}
          {round.status !== "cancelled" && round.status !== "played" && (
            <Button
              variant="danger"
              loading={busy === "cancel"}
              onClick={() => {
                const note = prompt("Motivo do cancelamento (aparece para todos):", "Feriado");
                if (note !== null) run("cancel", "admin_set_round_status", { p_round: round.id, p_status: "cancelled", p_note: note });
              }}
            >
              Cancelar semana
            </Button>
          )}
        </div>
        {error && <div className="mt-3"><Alert tone="danger">{error}</Alert></div>}
      </Card>

      <AddPlayer roundId={round.id} refresh={refresh} />

      {drawn ? (
        <>
          {g.fixedGks.length > 0 && <EntryGroup title="🧤 Goleiros fixos" entries={g.fixedGks} board={board} refresh={refresh} />}
          {teamsOf(round, g.byTeam).map((t) => (
            <EntryGroup key={t} title={<><TeamDot team={t} /> {TEAM_META[t].label}</>} entries={g.byTeam[t]} board={board} refresh={refresh} />
          ))}
        </>
      ) : (
        <>
          <EntryGroup title="Goleiros" entries={g.gks} board={board} refresh={refresh} />
          <EntryGroup title="Linha" entries={g.field} board={board} refresh={refresh} />
        </>
      )}
      <EntryGroup title="Espera" entries={g.waitlist} board={board} refresh={refresh} />
    </>
  );
}

function AddPlayer({ roundId, refresh }: { roundId: string; refresh: () => Promise<void> }) {
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [position, setPosition] = useState<Position>("field");
  const { busy, error, run } = useAction(refresh);

  async function submit(e: FormEvent) {
    e.preventDefault();
    const res = await run("add", "admin_add", { p_name: name, p_whatsapp: phone.replace(/\D/g, ""), p_position: position, p_round: roundId });
    if (res) {
      setName("");
      setPhone("");
    }
  }

  if (!open) return <Button variant="secondary" className="mb-4 w-full" onClick={() => setOpen(true)}>＋ Adicionar jogador</Button>;
  return (
    <Card className="mb-4">
      <SectionTitle aside={<Button variant="ghost" size="sm" onClick={() => setOpen(false)}>Fechar</Button>}>Adicionar jogador</SectionTitle>
      <form onSubmit={submit} className="space-y-3">
        <Field label="Nome" htmlFor="add-name">
          <input id="add-name" className="input" value={name} onChange={(e) => setName(e.target.value)} required minLength={2} />
        </Field>
        <Field label="WhatsApp (opcional)" htmlFor="add-phone">
          <input id="add-phone" type="tel" className="input" value={phone} onChange={(e) => setPhone(maskPhone(e.target.value))} />
        </Field>
        <div className="grid grid-cols-2 gap-2">
          {(["field", "gk"] as const).map((p) => (
            <button key={p} type="button" aria-pressed={position === p} onClick={() => setPosition(p)}
              className={cx("h-11 rounded-[var(--radius-input)] border font-semibold", position === p ? "border-lime bg-lime/15 text-lime" : "border-line text-muted")}>
              {p === "gk" ? "🧤 Goleiro" : "⚽ Linha"}
            </button>
          ))}
        </div>
        {error && <Alert tone="danger">{error}</Alert>}
        <Button type="submit" className="w-full" loading={busy === "add"}>Adicionar</Button>
      </form>
    </Card>
  );
}

function EntryGroup({ title, entries, board, refresh }: { title: React.ReactNode; entries: Entry[]; board: AdminBoard; refresh: () => Promise<void> }) {
  return (
    <Card className="mb-3">
      <SectionTitle aside={<span className="text-xs text-muted">{entries.length}</span>}>
        <span className="inline-flex items-center gap-2">{title}</span>
      </SectionTitle>
      {entries.length === 0 ? <p className="text-sm text-muted">Ninguém.</p> : (
        <ul className="divide-y divide-line">
          {entries.map((e) => <AdminRow key={e.id} e={e} board={board} refresh={refresh} />)}
        </ul>
      )}
    </Card>
  );
}

function AdminRow({ e, board, refresh }: { e: Entry; board: AdminBoard; refresh: () => Promise<void> }) {
  const [open, setOpen] = useState(false);
  const { busy, error, run } = useAction(refresh);
  const realPhone = e.whatsapp && !e.whatsapp.startsWith("sem-whatsapp");
  const drawn = board.round.status === "drawn";

  return (
    <li className="py-2">
      <button className="flex w-full items-center gap-2 text-left" onClick={() => setOpen(!open)} aria-expanded={open}>
        <span className="flex-1 truncate font-medium">
          {e.slot !== "confirmed" && <span className="mr-1 text-xs text-muted">{e.wait_pos}º</span>}
          {e.name}
        </span>
        {e.is_monthly ? (
          <Chip tone="lime">Mensal</Chip>
        ) : e.slot === "confirmed" && (
          e.payment === "confirmed" ? <Chip tone="lime">Pago</Chip> : e.payment === "claimed" ? <Chip tone="warning">Avisou que pagou</Chip> : null
        )}
        <PositionChip position={e.position} />
      </button>
      {open && (
        <div className="mt-2 flex flex-wrap gap-2 pb-1">
          {e.slot === "confirmed" && (e.payment === "pending" || e.payment === "claimed") && (
            <Button size="sm" variant={e.payment === "claimed" ? "primary" : "secondary"} loading={busy === "pay"}
              onClick={() => run("pay", "admin_set_payment", { p_signup: e.id, p_payment: "confirmed" })}>
              ✓ Confirmar pagamento
            </Button>
          )}
          <Button size="sm" variant="secondary" loading={busy === "pos"}
            onClick={() => run("pos", "admin_set_position", { p_signup: e.id, p_position: e.position === "gk" ? "field" : "gk" })}>
            Mover para {e.position === "gk" ? "linha" : "gol"}
          </Button>
          {drawn && (
            <select
              aria-label="Trocar time"
              className="h-9 rounded-[var(--radius-input)] border border-line bg-elevated px-2 text-sm"
              value={e.fixed_gk ? "fixo" : e.team ?? ""}
              onChange={(ev) =>
                ev.target.value === "fixo"
                  ? run("team", "admin_set_fixed_gk", { p_signup: e.id })
                  : run("team", "admin_set_team", { p_signup: e.id, p_team: ev.target.value || null })
              }
            >
              <option value="">Sem time (espera)</option>
              {e.position === "gk" && <option value="fixo">Goleiro fixo</option>}
              {TEAMS.map((t: Team) => <option key={t} value={t}>{TEAM_META[t].label}</option>)}
            </select>
          )}
          {realPhone && (
            <a href={waLink(e.whatsapp!, messageFor(e, board.round.game_at))} target="_blank" rel="noreferrer"
              className="inline-flex h-9 items-center rounded-[var(--radius-input)] border border-lime/40 px-3 text-sm font-semibold text-lime">
              💬 Avisar
            </a>
          )}
          <Button size="sm" variant="danger" loading={busy === "rm"}
            onClick={() => confirm(`Remover ${e.name}?${e.team || e.fixed_gk ? " O 1º da espera entra no lugar." : ""}`) && run("rm", "admin_remove", { p_signup: e.id })}>
            Remover
          </Button>
          {error && <Alert tone="danger">{error}</Alert>}
        </div>
      )}
    </li>
  );
}
