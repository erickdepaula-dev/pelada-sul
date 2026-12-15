"use client";
import { useMemo, useState } from "react";
import { rpc } from "@/lib/supabase";
import { Board, Entry, Team, TEAM_META } from "@/lib/types";
import { Alert, Button, Card, SectionTitle, TeamCard, TeamDot } from "./ui";

/**
 * Jogo em andamento ("quem ganha fica"): quem está em campo, a fila e o botão "Time X perdeu".
 * Ao marcar a derrota, o banco manda o perdedor para o fim da fila, coloca o próximo em campo e,
 * se faltar gente, sorteia entre os jogadores do perdedor quem completa. Aberto a todos.
 */
export function LiveGame({ board, refresh }: { board: Board; refresh: () => Promise<void> }) {
  const matchup = board.round.matchup;
  const state = matchup?.state;
  const [confirmLoser, setConfirmLoser] = useState<Team | null>(null);
  const [confirmUndo, setConfirmUndo] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const byId = useMemo(() => new Map(board.entries.map((e) => [e.id, e])), [board.entries]);
  const membersOf = (t: Team) => board.entries.filter((e) => e.slot === "confirmed" && e.team === t);
  const names = (ids: string[] = []) => ids.map((id) => byId.get(id)).filter((e): e is Entry => !!e);

  // Com só 2 times não há fila: ninguém sai, mas o resultado conta para as vitórias.
  if (!matchup || !state || board.round.status !== "drawn") return null;

  const last = matchup.games?.at(-1);

  async function call(fn: string, args: Record<string, unknown>) {
    setBusy(true);
    setError(null);
    try {
      await rpc(fn, { p_round: board.round.id, ...args });
      await refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
      setConfirmLoser(null);
      setConfirmUndo(false);
    }
  }

  return (
    <Card className="mb-3 border-lime/40">
      <SectionTitle aside={<span className="text-xs text-muted">quem ganha fica</span>}>⚽ Jogo {state.game}</SectionTitle>

      <div className="mb-3 grid grid-cols-1 gap-3 sm:grid-cols-2">
        {state.field.map((t) => (
          <TeamCard key={t} team={t} members={membersOf(t)} lent={names(state.loans[t])} gkMode={matchup.gk_mode} />
        ))}
      </div>

      {confirmLoser ? (
        <div className="space-y-2">
          <p className="text-center text-sm">
            Confirmar: o <strong>{TEAM_META[confirmLoser].label}</strong> perdeu?
          </p>
          <div className="grid grid-cols-2 gap-2">
            <Button loading={busy} onClick={() => call("report_loss", { p_loser: confirmLoser })}>Confirmar</Button>
            <Button variant="ghost" onClick={() => setConfirmLoser(null)}>Voltar</Button>
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2">
          {state.field.map((t) => (
            <Button key={t} variant="secondary" onClick={() => setConfirmLoser(t)}>
              {TEAM_META[t].label} perdeu
            </Button>
          ))}
        </div>
      )}

      {state.queue.length > 0 && (
        <>
          <p className="mt-4 mb-1 text-xs text-muted">Próximos a entrar</p>
          <p className="flex flex-wrap items-center gap-3 text-sm">
            {state.queue.map((t, i) => (
              <span key={t} className="inline-flex items-center gap-1.5">
                <span className="text-muted">{i + 1}º</span> <TeamDot team={t} /> {TEAM_META[t].label}
              </span>
            ))}
          </p>
        </>
      )}

      {last && (
        <div className="mt-4 rounded-[var(--radius-input)] border border-line px-3 py-2 text-sm">
          <p>
            Jogo {last.n}: o <strong>{TEAM_META[last.loser].label}</strong> perdeu
            {last.entering !== last.loser && <> e entrou o <strong>{TEAM_META[last.entering].label}</strong></>}.
          </p>
          {Object.entries(last.lent).map(([t, ids]) => (
            <p key={t} className="mt-1 text-muted">
              🎲 Completam o {TEAM_META[t as Team].label}: {names(ids).map((e) => e.name).join(", ")}
            </p>
          ))}
          {confirmUndo ? (
            <div className="mt-2 grid grid-cols-2 gap-2">
              <Button size="sm" variant="danger" loading={busy} onClick={() => call("undo_game", {})}>Desfazer</Button>
              <Button size="sm" variant="ghost" onClick={() => setConfirmUndo(false)}>Voltar</Button>
            </div>
          ) : (
            <Button size="sm" variant="ghost" className="mt-1" onClick={() => setConfirmUndo(true)}>↩ Desfazer último</Button>
          )}
        </div>
      )}

      {error && <div className="mt-3"><Alert tone="danger">{error}</Alert></div>}
    </Card>
  );
}
