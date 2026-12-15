export const TEAMS = ["preto", "azul", "verde", "amarelo"] as const;
export type Team = (typeof TEAMS)[number];
export type Position = "gk" | "field";
export type Slot = "confirmed" | "waitlist" | "overflow";
export type Payment = "pending" | "claimed" | "confirmed" | "exempt";
export type RoundStatus = "open" | "closed" | "drawn" | "played" | "cancelled";

export const LIMITS = { gk: 4, field: 24, waitlist: 6 } as const;
/** Jogadores de linha num time completo. */
export const TEAM_FIELD = 6;

export const TEAM_META: Record<Team, { label: string; bg: string; fg: string; ring: string }> = {
  preto: { label: "Preto", bg: "var(--team-preto)", fg: "var(--chalk)", ring: "var(--chalk)" },
  azul: { label: "Azul", bg: "var(--team-azul)", fg: "#fff", ring: "var(--team-azul)" },
  verde: { label: "Verde", bg: "var(--team-verde)", fg: "#fff", ring: "var(--team-verde)" },
  amarelo: { label: "Amarelo", bg: "var(--team-amarelo)", fg: "#111", ring: "var(--team-amarelo)" },
};

export interface Entry {
  id: string;
  name: string;
  position: Position;
  team: Team | null;
  /** Goleiro fixo (com 2 goleiros: um em cada gol, sem time). */
  fixed_gk?: boolean;
  /** Sorteio com presença: ainda não foi marcado presente na quadra (não conta para o time). */
  absent?: boolean;
  slot: Slot;
  wait_pos: number | null;
  is_monthly: boolean;
  mine: boolean;
  paid: boolean; // confirmado pelo admin (visível para todos)
  created_at: string;
  payment?: Payment;
  // só admin
  attended?: boolean | null;
  whatsapp?: string;
  player_id?: string;
  added_by_admin?: string | null;
}

export interface Round {
  id: string;
  game_at: string;
  deadline_at: string;
  draw_at: string;
  status: RoundStatus;
  rotation_ok: boolean;
  drawn_at: string | null;
  note: string;
  /** Confronto "quem ganha fica": 1º jogo, ordem da fila e o andamento dos jogos. */
  matchup?: Matchup | null;
}

/** teams: goleiro em cada time · fixed: 2 goleiros fixos, um em cada gol · rotation: revezamento. */
export type GkMode = "teams" | "fixed" | "rotation";

export interface GameState {
  field: Team[];
  queue: Team[];
  /** Quem completa cada time em campo (ids de inscrição, emprestados do time que perdeu). */
  loans: Partial<Record<Team, string[]>>;
  game: number;
}

export interface Matchup {
  first: Team[];
  queue: Team[];
  gk_mode?: GkMode;
  /** O sorteio usou a presença marcada na quadra. */
  presence?: boolean;
  state?: GameState;
  games?: {
    n: number;
    winner: Team;
    loser: Team;
    entering: Team;
    lent: Partial<Record<Team, string[]>>;
    /** Jogadores do time que ganhou (a formação), em ordem de id. */
    winner_lineup?: string[];
    at: string;
  }[];
  /** Formação que ganhou nos pênaltis quando há empate no topo. */
  penalty?: string[] | null;
}

/** Uma formação (os jogadores em campo) e quantos jogos ela ganhou. */
export interface Lineup {
  key: string;
  ids: string[];
  wins: number;
  /** Cor com que ela ganhou o último jogo. */
  team: Team;
}

/**
 * Vitórias por formação: o time são os jogadores, não a cor. Mudou um jogador, é outro time.
 * Devolve o ranking, os empatados no topo e o campeão (pelos pênaltis, se o empate foi decidido).
 */
export function rankLineups(m: Matchup | null | undefined) {
  const byKey = new Map<string, Lineup>();
  for (const g of m?.games ?? []) {
    if (!g.winner_lineup?.length) continue;
    const ids = [...g.winner_lineup].sort();
    const key = ids.join(",");
    const cur = byKey.get(key) ?? { key, ids, wins: 0, team: g.winner };
    cur.wins++;
    cur.team = g.winner;
    byKey.set(key, cur);
  }
  const penaltyKey = m?.penalty ? [...m.penalty].sort().join(",") : null;
  // Mais vitórias primeiro; no empate, quem ganhou nos pênaltis vem antes.
  const ranking = [...byKey.values()].sort((a, b) => b.wins - a.wins || Number(b.key === penaltyKey) - Number(a.key === penaltyKey));
  const top = ranking.filter((l) => l.wins === ranking[0]?.wins);
  const champion = top.length === 1 ? top[0] : top.find((l) => l.key === penaltyKey) ?? null;
  return { ranking, top, champion, byPenalty: top.length > 1 && !!champion };
}

/** Times que entraram no sorteio, na ordem do confronto. */
export function teamsOf(round: Round, byTeam: Record<Team, Entry[]>): Team[] {
  const m = round.matchup;
  return m ? [...m.first, ...m.queue] : TEAMS.filter((t) => byTeam[t].length > 0);
}

/** Quantos faltam para o time ficar completo (6 de linha + goleiro, quando o goleiro é do time). */
export function missingIn(members: Entry[], mode: GkMode | undefined) {
  const playing = members.filter((m) => !m.absent);
  const field = playing.filter((m) => m.position === "field").length;
  const gk = playing.some((m) => m.position === "gk");
  return Math.max(0, TEAM_FIELD - field) + (mode === "teams" && !gk ? 1 : 0);
}

export interface PublicSettings {
  location: string;
  daily_price_cents: number;
  monthly_price_cents: number;
  pix_key: string;
  pix_name: string;
  monthly_enabled: boolean;
}

export interface Settings extends PublicSettings {
  game_weekday: number;
  game_time: string;
  deadline_weekday: number;
  deadline_time: string;
  draw_weekday: number;
  draw_time: string;
}

export interface Board {
  round: Round;
  entries: Entry[];
  settings: PublicSettings;
}

export interface AdminBoard extends Omit<Board, "settings"> {
  settings: Settings;
  admins: string[] | null;
}

export function groupBoard(entries: Entry[]) {
  const confirmed = entries.filter((e) => e.slot === "confirmed");
  return {
    gks: confirmed.filter((e) => e.position === "gk"),
    fixedGks: confirmed.filter((e) => e.fixed_gk),
    field: confirmed.filter((e) => e.position === "field"),
    waitlist: entries.filter((e) => e.slot !== "confirmed").sort((a, b) => (a.wait_pos ?? 99) - (b.wait_pos ?? 99)),
    byTeam: Object.fromEntries(
      TEAMS.map((t) => [
        t,
        confirmed
          .filter((e) => e.team === t)
          .sort((a, b) => (a.position === b.position ? a.name.localeCompare(b.name) : a.position === "gk" ? -1 : 1)),
      ]),
    ) as Record<Team, Entry[]>,
  };
}
