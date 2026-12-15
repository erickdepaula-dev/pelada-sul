"use client";
import { useEffect, useState } from "react";
import { Alert, Brand, Card, Chip, TeamCard } from "@/components/ui";
import { fmtDateTitle } from "@/lib/format";
import { rpc } from "@/lib/supabase";
import { LineupNames } from "@/components/LineupNames";
import { Entry, groupBoard, rankLineups, Round, TEAM_META, teamsOf } from "@/lib/types";

type Past = { round: Round; entries: Entry[] };

export default function HistoricoPage() {
  const [items, setItems] = useState<Past[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);

  useEffect(() => {
    rpc<Past[]>("get_history", { p_limit: 20 }).then(setItems, (e) => setError(e.message));
  }, []);

  return (
    <>
      <Brand subtitle="Histórico" />
      {error && <Alert tone="danger">{error}</Alert>}
      {items?.length === 0 && <Card><p className="text-sm text-muted">Ainda não há peladas anteriores.</p></Card>}
      <div className="space-y-3">
        {items?.map(({ round, entries }) => {
          const g = groupBoard(entries);
          const expanded = open === round.id;
          return (
            <Card key={round.id}>
              <button className="flex w-full items-center justify-between text-left" onClick={() => setOpen(expanded ? null : round.id)} aria-expanded={expanded}>
                <div>
                  <p className="font-bold">{fmtDateTitle(round.game_at)}</p>
                  <p className="text-sm text-muted">{entries.filter((e) => e.slot === "confirmed").length} jogadores</p>
                </div>
                {round.status === "cancelled" ? <Chip tone="danger">Cancelada</Chip> : round.status === "drawn" ? <Chip tone="lime">Esta semana</Chip> : <Chip>{expanded ? "Fechar" : "Ver times"}</Chip>}
              </button>
              {expanded && (
                <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <Champion round={round} entries={entries} />
                  {g.fixedGks.length > 0 && (
                    <p className="text-sm sm:col-span-2">🧤 Goleiros fixos: {g.fixedGks.map((e) => e.name).join(" e ")}</p>
                  )}
                  {teamsOf(round, g.byTeam).map((t) => (
                    <TeamCard key={t} team={t} members={g.byTeam[t]} highlightMine={false} gkMode={round.matchup?.gk_mode} />
                  ))}
                </div>
              )}
            </Card>
          );
        })}
      </div>
    </>
  );
}

/** A formação com mais vitórias na semana (a da foto de capa). */
function Champion({ round, entries }: Past) {
  const { champion, byPenalty } = rankLineups(round.matchup);
  if (!champion) return null;
  return (
    <div className="rounded-[var(--radius-input)] border border-lime/40 px-3 py-2 sm:col-span-2">
      <p className="mb-1 text-sm font-semibold text-lime">
        🏆 Mais vitórias: {TEAM_META[champion.team].label} · {champion.wins} vitória{champion.wins === 1 ? "" : "s"}
        {byPenalty && " (nos pênaltis)"}
      </p>
      <LineupNames lineup={champion} byId={new Map(entries.map((e) => [e.id, e]))} />
    </div>
  );
}
