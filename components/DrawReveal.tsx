"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Board, Entry, groupBoard, Matchup, Team, TEAM_META, TEAMS, teamsOf } from "@/lib/types";
import { Button, Card, SectionTitle, TeamCard, cx } from "./ui";

type Phase = "teams" | "players" | "done";

const SPIN_MS = 90; // troca de nome durante o "embaralhar"
const STOP_AT = [700, 1100, 1500, 1900]; // quando cada vaga do confronto para
const TEAMS_PHASE_MS = 2600;
const PLAYER_STEP_MS = 110;

const seenKey = (b: Board) => `pelada-sul:revelado:${b.round.id}:${b.round.drawn_at ?? ""}`;

/**
 * Revelação do sorteio em duas etapas: primeiro o confronto (quem joga o 1º jogo e a fila
 * do "quem ganha fica"), depois os jogadores caindo nos times. Roda uma vez por aparelho
 * a cada sorteio; depois mostra o resultado direto, com a opção de rever.
 */
export function DrawReveal({ board }: { board: Board }) {
  const g = useMemo(() => groupBoard(board.entries), [board.entries]);
  const matchup = board.round.matchup ?? null;
  const teams = useMemo(() => teamsOf(board.round, g.byTeam), [board.round, g]);
  const gkMode = matchup?.gk_mode;
  const [phase, setPhase] = useState<Phase>("done");
  const [elapsed, setElapsed] = useState(0);
  const [step, setStep] = useState(0);
  const gridRef = useRef<HTMLDivElement>(null);

  // Ordem de revelação: os goleiros de todos os times, depois o 1º de linha de cada time, e assim por diante.
  const sequence = useMemo(() => {
    const rows = Math.max(...teams.map((t) => g.byTeam[t].length), 0);
    const seq: Team[] = [];
    for (let r = 0; r < rows; r++) for (const t of teams) if (g.byTeam[t].length > r) seq.push(t);
    return seq;
  }, [g, teams]);

  const start = useCallback(() => {
    setElapsed(0);
    setStep(0);
    setPhase(matchup ? "teams" : "players");
  }, [matchup]);

  const finish = useCallback(() => {
    setPhase("done");
    localStorage.setItem(seenKey(board), "1");
  }, [board]);

  // Primeira visita depois do sorteio: anima (a menos que o aparelho peça menos movimento).
  useEffect(() => {
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // eslint-disable-next-line react-hooks/set-state-in-effect -- decide no navegador se anima
    if (!reduced && !localStorage.getItem(seenKey(board))) start();
  }, [board, start]);

  // Etapa 1: confronto
  useEffect(() => {
    if (phase !== "teams") return;
    const id = setInterval(() => setElapsed((e) => e + SPIN_MS), SPIN_MS);
    const done = setTimeout(() => setPhase("players"), TEAMS_PHASE_MS);
    return () => {
      clearInterval(id);
      clearTimeout(done);
    };
  }, [phase]);

  // Etapa 2: leva a tela até os times quando os jogadores começam a cair.
  useEffect(() => {
    if (phase === "players") gridRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }, [phase]);

  // Etapa 2: jogadores
  useEffect(() => {
    if (phase !== "players") return;
    if (step >= sequence.length) {
      const t = setTimeout(finish, 400);
      return () => clearTimeout(t);
    }
    const t = setTimeout(() => setStep((s) => s + 1), PLAYER_STEP_MS);
    return () => clearTimeout(t);
  }, [phase, step, sequence.length, finish]);

  const visibleByTeam = useMemo(() => {
    const counts = Object.fromEntries(TEAMS.map((t) => [t, 0])) as Record<Team, number>;
    for (const t of sequence.slice(0, step)) counts[t]++;
    return counts;
  }, [sequence, step]);

  const animating = phase !== "done";

  return (
    <>
      {matchup && <MatchupCard matchup={matchup} spinning={phase === "teams"} elapsed={elapsed} />}

      {gkMode === "fixed" && g.fixedGks.length > 0 && (
        <Card className="mb-3">
          <SectionTitle aside={<span className="text-xs text-muted">um em cada gol</span>}>🧤 Goleiros fixos</SectionTitle>
          <p className="text-[15px] font-semibold">{g.fixedGks.map((e) => e.name).join(" e ")}</p>
          <p className="mt-1 text-xs text-muted">Não são de nenhum time: ficam no gol o tempo todo.</p>
        </Card>
      )}

      <div className="mb-4 flex justify-center">
        {animating ? (
          <Button variant="ghost" size="sm" onClick={finish}>
            Pular animação ⏭
          </Button>
        ) : (
          <Button variant="ghost" size="sm" onClick={start}>
            🎲 Rever sorteio
          </Button>
        )}
      </div>

      {phase === "teams" ? (
        <p className="mb-4 text-center font-brush text-2xl text-lime" aria-live="polite">
          Sorteando o confronto…
        </p>
      ) : (
        <div ref={gridRef} className="mb-4 grid scroll-mt-4 grid-cols-1 gap-3 sm:grid-cols-2" aria-live="polite">
          {teams.map((t, i) => (
            <TeamCard
              key={t}
              team={t}
              members={g.byTeam[t] as Entry[]}
              index={i}
              visible={phase === "players" ? visibleByTeam[t] : undefined}
              gkMode={gkMode}
            />
          ))}
        </div>
      )}
    </>
  );
}

function MatchupCard({
  matchup,
  spinning,
  elapsed,
}: {
  matchup: Matchup;
  spinning: boolean;
  elapsed: number;
}) {
  const slots = [...matchup.first, ...matchup.queue];
  // Enquanto gira, cada vaga mostra um time "passando"; para no resultado no seu tempo.
  const shown = slots.map((t, i) => (spinning && elapsed < STOP_AT[i] ? TEAMS[(Math.floor(elapsed / SPIN_MS) + i) % 4] : t));
  const settled = slots.map((_, i) => !spinning || elapsed >= STOP_AT[i]);

  return (
    <Card className="mb-3 border-lime/40">
      <SectionTitle aside={<span className="text-xs text-muted">quem ganha fica</span>}>Confronto</SectionTitle>
      <p className="mb-2 text-xs text-muted">1º jogo</p>
      <div className="flex items-center justify-center gap-3">
        <TeamPill team={shown[0]} settled={settled[0]} big />
        <span className="font-brush text-2xl text-muted">×</span>
        <TeamPill team={shown[1]} settled={settled[1]} big />
      </div>
      {slots.length > 2 && (
        <>
          <p className="mt-4 mb-2 text-xs text-muted">Próximos a entrar</p>
          <div className="flex items-center justify-center gap-3">
            {slots.slice(2).map((t, i) => (
              <span key={t} className="inline-flex items-center gap-2">
                <span className={cx("text-sm text-muted", i > 0 && "ml-2")}>{i + 1}º</span>
                <TeamPill team={shown[i + 2]} settled={settled[i + 2]} />
              </span>
            ))}
          </div>
        </>
      )}
    </Card>
  );
}

function TeamPill({ team, settled, big }: { team: Team; settled: boolean; big?: boolean }) {
  const meta = TEAM_META[team];
  return (
    <span
      className={cx(
        "inline-flex items-center justify-center rounded-full font-brush transition-transform duration-150",
        big ? "h-12 min-w-32 px-5 text-2xl" : "h-9 min-w-24 px-4 text-lg",
        settled ? "scale-100" : "scale-95 opacity-80",
      )}
      style={{
        background: meta.bg,
        color: meta.fg,
        boxShadow: team === "preto" ? "inset 0 0 0 2px var(--chalk)" : settled ? `0 0 18px ${meta.ring}55` : undefined,
      }}
    >
      {meta.label}
    </span>
  );
}
