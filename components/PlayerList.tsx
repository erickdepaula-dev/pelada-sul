import { Entry } from "@/lib/types";
import { Card, Chip, cx, PositionChip, SectionTitle } from "./ui";

export function PlayerList({
  title,
  entries,
  numbered,
  waitlist,
  showPayment = true,
  emptyText = "Ninguém ainda.",
}: {
  title: string;
  entries: Entry[];
  numbered?: boolean;
  waitlist?: boolean;
  showPayment?: boolean;
  emptyText?: string;
}) {
  return (
    <Card className="mb-4">
      <SectionTitle>{title}</SectionTitle>
      {entries.length === 0 ? (
        <p className="text-sm text-muted">{emptyText}</p>
      ) : (
        <ol className="divide-y divide-line">
          {entries.map((e, i) => (
            <li key={e.id} className={cx("flex items-center gap-3 py-2", e.mine && "text-lime")}>
              <span className="w-5 text-right text-xs text-muted tabular-nums">
                {waitlist ? `${e.wait_pos}º` : numbered ? i + 1 : "•"}
              </span>
              <span className="flex-1 truncate font-medium">
                {e.name}
                {e.mine && <span className="ml-1 text-xs">(você)</span>}
              </span>
              {e.is_monthly ? (
                <Chip tone="lime">Mensal</Chip>
              ) : (
                showPayment && e.slot === "confirmed" && (e.paid ? <Chip tone="lime">Pago</Chip> : <Chip tone="warning">Pendente</Chip>)
              )}
              {waitlist && <PositionChip position={e.position} />}
              {e.slot === "overflow" && <Chip tone="danger">fora</Chip>}
            </li>
          ))}
        </ol>
      )}
    </Card>
  );
}
