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
  state?: GameState;
  games?: { n: number; winner: Team; loser: Team; entering: Team; lent: Partial<Record<Team, string[]>>; at: string }[];
}

/** Times que entraram no sorteio, na ordem do confronto. */
export function teamsOf(round: Round, byTeam: Record<Team, Entry[]>): Team[] {
  const m = round.matchup;
  return m ? [...m.first, ...m.queue] : TEAMS.filter((t) => byTeam[t].length > 0);
}

/** Quantos faltam para o time ficar completo (6 de linha + goleiro, quando o goleiro é do time). */
export function missingIn(members: Entry[], mode: GkMode | undefined) {
  const field = members.filter((m) => m.position === "field").length;
  const gk = members.some((m) => m.position === "gk");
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
