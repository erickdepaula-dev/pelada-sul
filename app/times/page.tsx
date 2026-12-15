"use client";
import { useState } from "react";
import { PlayerList } from "@/components/PlayerList";
import { DrawReveal } from "@/components/DrawReveal";
import { LiveGame } from "@/components/LiveGame";
import { Alert, Brand, Button, Card } from "@/components/ui";
import { fmtDateTime, fmtDateTitle } from "@/lib/format";
import { Board, groupBoard, missingIn, TEAM_META, teamsOf } from "@/lib/types";
import { useBoard } from "@/lib/useBoard";

export default function TimesPage() {
  const { board, error, refresh } = useBoard();

  if (!board) return (<><Brand subtitle="Times da semana" />{error && <Alert tone="danger">{error}</Alert>}</>);

  const drawn = board.round.status === "drawn" || board.entries.some((e) => e.team);
  const g = groupBoard(board.entries);

  return (
    <>
      <Brand subtitle="Times da semana" />
      <p className="mb-4 text-center text-sm text-muted">{fmtDateTitle(board.round.game_at)}</p>

      {!drawn ? (
        <Card className="text-center">
          <p className="font-brush text-2xl">Ainda não sorteado</p>
          <p className="mt-2 text-sm text-muted">
            O sorteio acontece {fmtDateTime(board.round.draw_at)}. Volte aqui depois!
          </p>
        </Card>
      ) : (
        <>
          <LiveGame board={board} refresh={refresh} />
          <DrawReveal board={board} />
          <ShareButtons board={board} />
          <PlayerList title="Lista de espera" entries={g.waitlist} waitlist emptyText="Ninguém na espera." />
        </>
      )}
    </>
  );
}

function teamsAsText(board: Board) {
  const g = groupBoard(board.entries);
  const lines = [`⚽ *Pelada SUL — ${fmtDateTime(board.round.game_at)}*`, ""];
  const mode = board.round.matchup?.gk_mode;
  if (mode === "fixed" && g.fixedGks.length) lines.push(`🧤 *Goleiros fixos:* ${g.fixedGks.map((e) => e.name).join(" e ")}`, "");
  for (const t of teamsOf(board.round, g.byTeam)) {
    lines.push(`*${TEAM_META[t].label.toUpperCase()}*`);
    for (const m of g.byTeam[t]) lines.push(`${m.position === "gk" ? "🧤" : "•"} ${m.name}`);
    const missing = mode ? missingIn(g.byTeam[t], mode) : 0;
    if (missing) lines.push(`_faltam ${missing} — completa com quem perder_`);
    lines.push("");
  }
  const m = board.round.matchup;
  if (m) lines.push(`*1º jogo:* ${m.first.map((t) => TEAM_META[t].label).join(" × ")}` +
    (m.queue.length ? ` · depois: ${m.queue.map((t) => TEAM_META[t].label).join(", ")}` : ""), "");
  if (g.waitlist.length) lines.push(`*Espera:* ${g.waitlist.map((w) => w.name).join(", ")}`);
  return lines.join("\n").trim();
}

function ShareButtons({ board }: { board: Board }) {
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  async function shareImage() {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch(`/api/share?t=${Date.now()}`);
      if (!res.ok) throw new Error("Não consegui gerar a imagem.");
      const blob = await res.blob();
      const file = new File([blob], "times-pelada-sul.png", { type: "image/png" });
      if (navigator.canShare?.({ files: [file] })) {
        await navigator.share({ files: [file], text: "Times da Pelada SUL ⚽" });
      } else {
        const a = document.createElement("a");
        a.href = URL.createObjectURL(blob);
        a.download = file.name;
        a.click();
        setMsg("Imagem baixada. É só enviar no grupo!");
      }
    } catch (e) {
      if ((e as Error).name !== "AbortError") setMsg((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mb-4 space-y-2">
      <div className="grid grid-cols-2 gap-2">
        <Button onClick={shareImage} loading={busy}>📸 Enviar imagem</Button>
        <a
          href={`https://wa.me/?text=${encodeURIComponent(teamsAsText(board))}`}
          target="_blank"
          rel="noreferrer"
          className="inline-flex h-11 items-center justify-center rounded-[var(--radius-input)] border border-chalk/30 font-semibold hover:bg-white/5"
        >
          💬 Enviar texto
        </a>
      </div>
      {msg && <Alert tone="lime">{msg}</Alert>}
    </div>
  );
}
