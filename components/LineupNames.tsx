import { Entry, Lineup, TEAM_META } from "@/lib/types";
import { TeamDot } from "./ui";

/** Os jogadores de uma formação, marcando quem jogou emprestado de outro time. */
export function LineupNames({ lineup, byId }: { lineup: Lineup; byId: Map<string, Entry> }) {
  // Goleiro, depois os do time, depois os emprestados; cada grupo em ordem alfabética.
  const rank = (e?: Entry) => (!e ? 3 : e.position === "gk" ? 0 : e.team === lineup.team ? 1 : 2);
  const people = lineup.ids
    .map((id) => byId.get(id))
    .sort((a, b) => rank(a) - rank(b) || (a?.name ?? "").localeCompare(b?.name ?? ""));
  return (
    <ul className="space-y-1 text-[15px]">
      {people.map((e, i) =>
        e ? (
          <li key={e.id}>
            {e.position === "gk" && "🧤 "}
            {e.name}
            {e.team && e.team !== lineup.team && (
              <span className="ml-2 inline-flex items-center gap-1 text-xs text-muted">
                <TeamDot team={e.team} /> emprestado do {TEAM_META[e.team].label}
              </span>
            )}
          </li>
        ) : (
          <li key={i} className="text-muted italic">(saiu da lista)</li>
        ),
      )}
    </ul>
  );
}
