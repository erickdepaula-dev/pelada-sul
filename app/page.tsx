"use client";
import Link from "next/link";
import { MyEntry } from "@/components/MyEntry";
import { PlayerList } from "@/components/PlayerList";
import { SignupForm } from "@/components/SignupForm";
import { Alert, Brand, Button, Card, SlotMeter } from "@/components/ui";
import { fmtDateTime, fmtDateTitle, fmtRelative } from "@/lib/format";
import { groupBoard, LIMITS } from "@/lib/types";
import { useBoard, useNow } from "@/lib/useBoard";

export default function Home() {
  const { board, error, refresh } = useBoard();
  const now = useNow();

  if (!board) {
    return (
      <>
        <Brand subtitle="Lugar de graças. Família de fé." />
        {error ? <Alert tone="danger">{error}</Alert> : <BoardSkeleton />}
      </>
    );
  }

  const { round, entries, settings } = board;
  const g = groupBoard(entries);
  const mine = entries.find((e) => e.mine);
  const open = round.status === "open";

  return (
    <>
      <Brand subtitle="Lugar de graças. Família de fé." />

      <Card className="mb-4">
        <p className="label-serif text-[11px] text-sage">Próximo jogo</p>
        <p className="mt-1 text-xl font-bold">{fmtDateTitle(round.game_at)}</p>
        {settings.location && <p className="text-sm text-muted">📍 {settings.location}</p>}

        <div className="mt-3">
          <StatusLine status={round.status} deadline={round.deadline_at} draw={round.draw_at} now={now} />
        </div>

        <div className="mt-4 flex gap-4">
          <SlotMeter label="Goleiros" used={g.gks.length} total={LIMITS.gk} />
          <SlotMeter label="Linha" used={g.field.length} total={LIMITS.field} />
          <SlotMeter label="Espera" used={Math.min(g.waitlist.length, LIMITS.waitlist)} total={LIMITS.waitlist} />
        </div>
      </Card>

      {round.status === "cancelled" && (
        <Alert tone="danger">Pelada cancelada nesta semana{round.note ? `: ${round.note}` : "."}</Alert>
      )}

      {mine && <MyEntry entry={mine} settings={settings} roundStatus={round.status} onChange={refresh} />}

      {open && !mine && <SignupForm onDone={refresh} />}

      {round.status === "drawn" && (
        <Link href="/times" className="mb-4 block">
          <Button size="lg" className="w-full">⚽ Ver os times sorteados</Button>
        </Link>
      )}

      <PlayerList title={`Goleiros · ${g.gks.length}/${LIMITS.gk}`} entries={g.gks} />
      <PlayerList title={`Linha · ${g.field.length}/${LIMITS.field}`} entries={g.field} numbered />
      <PlayerList title={`Lista de espera · ${g.waitlist.length}/${LIMITS.waitlist}`} entries={g.waitlist} waitlist emptyText="Ninguém na espera." />
    </>
  );
}

function StatusLine({ status, deadline, draw, now }: { status: string; deadline: string; draw: string; now: number }) {
  if (status === "open")
    return (
      <Alert tone="lime">
        Inscrições abertas · fecham em <strong>{fmtRelative(deadline, now)}</strong> ({fmtDateTime(deadline)})
      </Alert>
    );
  if (status === "closed")
    return (
      <Alert tone="warning">
        Inscrições encerradas · sorteio {new Date(draw).getTime() > now ? `em ${fmtRelative(draw, now)}` : "aguardando o admin"}
      </Alert>
    );
  if (status === "drawn") return <Alert tone="lime">Times sorteados! Bom jogo 🙌</Alert>;
  return null;
}

function BoardSkeleton() {
  return (
    <div className="space-y-4" aria-busy>
      {[140, 220, 300].map((h) => (
        <div key={h} className="animate-pulse rounded-[var(--radius-card)] bg-surface" style={{ height: h }} />
      ))}
    </div>
  );
}
