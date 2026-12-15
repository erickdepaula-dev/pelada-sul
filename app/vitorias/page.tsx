"use client";
import { useState } from "react";
import { LineupNames as Names } from "@/components/LineupNames";
import { Alert, Brand, Button, Card, SectionTitle, TeamDot, cx } from "@/components/ui";
import { fmtDateTitle } from "@/lib/format";
import { rpc } from "@/lib/supabase";
import { groupBoard, Lineup, rankLineups, TEAM_META } from "@/lib/types";
import { useBoard } from "@/lib/useBoard";

/**
 * Vitórias da semana por formação: o time são os jogadores em campo, não a cor.
 * O campeão é o da foto de capa da semana; empate no topo se decide nos pênaltis.
 */
export default function VitoriasPage() {
  const { board, error, refresh } = useBoard();
  const [open, setOpen] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  if (!board) return (<><Brand subtitle="Vitórias da semana" />{error && <Alert tone="danger">{error}</Alert>}</>);

  const matchup = board.round.matchup;
  const { ranking, top, champion, byPenalty } = rankLineups(matchup);
  const g = groupBoard(board.entries);
  const byId = new Map(board.entries.map((e) => [e.id, e]));
  const label = formationLabels(ranking);
  const canPenalty = board.round.status === "drawn";

  async function penalty(lineup: string[] | null, key: string) {
    setBusy(key);
    setActionError(null);
    try {
      await rpc("set_penalty_winner", { p_round: board!.round.id, p_lineup: lineup });
      await refresh();
    } catch (e) {
      setActionError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      <Brand subtitle="Vitórias da semana" />
      <p className="mb-4 text-center text-sm text-muted">{fmtDateTitle(board.round.game_at)}</p>

      {ranking.length === 0 ? (
        <Card className="text-center">
          <p className="font-brush text-2xl">Nenhuma vitória ainda</p>
          <p className="mt-2 text-sm text-muted">Conforme os jogos acontecem, marque quem perdeu na aba Times.</p>
        </Card>
      ) : (
        <>
          {champion ? (
            <Card className="mb-3 border-lime/40">
              <SectionTitle aside={byPenalty && <span className="text-xs text-muted">nos pênaltis</span>}>🏆 Mais vitórias</SectionTitle>
              <p className="mb-2 flex items-center gap-2 text-lg font-bold">
                <TeamDot team={champion.team} /> {label.get(champion.key)} · {plural(champion.wins)}
              </p>
              <Names lineup={champion} byId={byId} />
              {g.fixedGks.length > 0 && (
                <p className="mt-2 text-xs text-muted">🧤 Goleiros fixos: {g.fixedGks.map((e) => e.name).join(" e ")}</p>
              )}
              {byPenalty && canPenalty && (
                <Button size="sm" variant="ghost" className="mt-2" loading={busy === "undo"} onClick={() => penalty(null, "undo")}>
                  ↩ Desfazer pênaltis
                </Button>
              )}
            </Card>
          ) : (
            <Card className="mb-3 border-warning/40">
              <SectionTitle>⚖️ Empate em {plural(top[0].wins)}</SectionTitle>
              <p className="mb-3 text-sm text-muted">Decidam nos pênaltis e marquem quem ganhou.</p>
              <div className="space-y-2">
                {top.map((l) => (
                  <Button key={l.key} variant="secondary" className="w-full" disabled={!canPenalty}
                    loading={busy === l.key} onClick={() => penalty(l.ids, l.key)}>
                    <TeamDot team={l.team} className="mr-2" /> {label.get(l.key)} ganhou nos pênaltis
                  </Button>
                ))}
              </div>
            </Card>
          )}

          {actionError && <div className="mb-3"><Alert tone="danger">{actionError}</Alert></div>}

          <Card>
            <SectionTitle aside={<span className="text-xs text-muted">toque para ver os nomes</span>}>Ranking</SectionTitle>
            <ul className="divide-y divide-line">
              {ranking.map((l, i) => {
                const expanded = open === l.key;
                return (
                  <li key={l.key} className="py-2">
                    <button className="flex w-full items-center gap-2 text-left" aria-expanded={expanded}
                      onClick={() => setOpen(expanded ? null : l.key)}>
                      <span className="w-6 text-sm text-muted">{i + 1}º</span>
                      <TeamDot team={l.team} />
                      <span className={cx("flex-1 font-medium", champion?.key === l.key && "text-lime")}>{label.get(l.key)}</span>
                      <span className="text-sm font-bold tabular-nums">{plural(l.wins)}</span>
                    </button>
                    {expanded && <div className="mt-2 pl-8"><Names lineup={l} byId={byId} /></div>}
                  </li>
                );
              })}
            </ul>
            <p className="mt-3 text-xs text-muted">
              O time são os jogadores, não a cor: se mudou alguém (um emprestado, por exemplo), conta como outro time.
            </p>
          </Card>
        </>
      )}
    </>
  );
}

const plural = (n: number) => `${n} vitória${n === 1 ? "" : "s"}`;

/** "Preto", ou "Preto · 2ª formação" quando a mesma cor teve mais de uma formação vencedora. */
function formationLabels(ranking: Lineup[]) {
  const seen = new Map<string, number>();
  const out = new Map<string, string>();
  const total = new Map<string, number>();
  for (const l of ranking) total.set(l.team, (total.get(l.team) ?? 0) + 1);
  for (const l of ranking) {
    const n = (seen.get(l.team) ?? 0) + 1;
    seen.set(l.team, n);
    out.set(l.key, total.get(l.team)! > 1 ? `${TEAM_META[l.team].label} · ${n}ª formação` : TEAM_META[l.team].label);
  }
  return out;
}
