import Image from "next/image";
import { ButtonHTMLAttributes, ReactNode } from "react";
import { Entry, GkMode, missingIn, Team, TEAM_META } from "@/lib/types";

const cx = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(" ");

// ─────────────── Button ───────────────
type Variant = "primary" | "secondary" | "ghost" | "danger";
const variants: Record<Variant, string> = {
  primary: "bg-lime text-black hover:bg-lime-hover font-bold",
  secondary: "border border-chalk/30 text-chalk hover:border-chalk/60 hover:bg-white/5 font-semibold",
  ghost: "text-muted hover:text-chalk hover:bg-white/5",
  danger: "border border-danger/50 text-danger hover:bg-danger/10 font-semibold",
};

export function Button({
  variant = "primary",
  size = "md",
  loading,
  className,
  children,
  disabled,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant; size?: "sm" | "md" | "lg"; loading?: boolean }) {
  return (
    <button
      {...rest}
      disabled={disabled || loading}
      aria-busy={loading || undefined}
      className={cx(
        "inline-flex items-center justify-center gap-2 rounded-[var(--radius-input)] transition-colors duration-150 disabled:cursor-not-allowed disabled:opacity-50",
        size === "sm" && "h-9 px-3 text-sm",
        size === "md" && "h-11 px-4 text-[15px]",
        size === "lg" && "h-13 px-5 text-base",
        variants[variant],
        className,
      )}
    >
      {loading && <Spinner />}
      {children}
    </button>
  );
}

export function Spinner() {
  return <span className="size-4 animate-spin rounded-full border-2 border-current border-t-transparent" aria-hidden />;
}

// ─────────────── Card ───────────────
export function Card({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <section className={cx("rounded-[var(--radius-card)] border border-line bg-surface/90 p-4", className)}>
      {children}
    </section>
  );
}

export function SectionTitle({ children, aside }: { children: ReactNode; aside?: ReactNode }) {
  return (
    <div className="mb-3 flex items-baseline justify-between gap-2">
      <h2 className="label-serif text-xs text-sage">{children}</h2>
      {aside}
    </div>
  );
}

// ─────────────── Header ───────────────
export function Brand({ subtitle }: { subtitle?: string }) {
  return (
    <header className="flex flex-col items-center pt-6 pb-4 text-center">
      <Image
        src="/logo-sul.jpg"
        alt="SUL — Igreja Batista Vidas no Colinas"
        width={112}
        height={112}
        priority
        className="size-28 rounded-full object-cover shadow-[0_0_40px_rgb(93_187_47/0.25)]"
      />
      <h1 className="mt-3 font-brush text-4xl leading-none tracking-wide">
        <span className="text-lime">Pelada</span> SUL
      </h1>
      {subtitle && <p className="label-serif mt-2 text-[11px] text-sage">{subtitle}</p>}
    </header>
  );
}

// ─────────────── Chips ───────────────
export function Chip({ children, tone = "neutral", className }: { children: ReactNode; tone?: "neutral" | "lime" | "warning" | "danger"; className?: string }) {
  const tones = {
    neutral: "bg-white/8 text-muted",
    lime: "bg-lime/15 text-lime",
    warning: "bg-warning/15 text-warning",
    danger: "bg-danger/15 text-danger",
  };
  return (
    <span className={cx("inline-flex h-6 items-center gap-1 rounded-full px-2 text-xs font-semibold whitespace-nowrap", tones[tone], className)}>
      {children}
    </span>
  );
}

export function PositionChip({ position }: { position: Entry["position"] }) {
  return position === "gk" ? <Chip tone="lime">🧤 Goleiro</Chip> : <Chip>⚽ Linha</Chip>;
}

export function TeamDot({ team, className }: { team: Team; className?: string }) {
  return (
    <span
      className={cx("inline-block size-3 rounded-full", className)}
      style={{ background: TEAM_META[team].bg, boxShadow: team === "preto" ? "0 0 0 1.5px var(--chalk)" : undefined }}
      aria-hidden
    />
  );
}

// ─────────────── SlotMeter ───────────────
export function SlotMeter({ label, used, total }: { label: string; used: number; total: number }) {
  const full = used >= total;
  const almost = !full && used >= total * 0.8;
  const color = full ? "bg-danger" : almost ? "bg-warning" : "bg-lime";
  const segments = Math.min(total, 24);
  const filled = Math.round((Math.min(used, total) / total) * segments);
  return (
    <div className="flex-1" role="group" aria-label={`${label}: ${used} de ${total}`}>
      <div className="mb-1.5 flex items-baseline justify-between">
        <span className="text-xs text-muted">{label}</span>
        <span className={cx("text-sm font-bold tabular-nums", full ? "text-danger" : "text-chalk")} aria-live="polite">
          {used}/{total}
        </span>
      </div>
      <div className="flex gap-[2px]">
        {Array.from({ length: segments }, (_, i) => (
          <span key={i} className={cx("h-1.5 flex-1 rounded-full", i < filled ? color : "bg-white/10")} />
        ))}
      </div>
    </div>
  );
}

// ─────────────── Alert ───────────────
export function Alert({ tone = "warning", children }: { tone?: "warning" | "danger" | "lime"; children: ReactNode }) {
  const tones = {
    warning: "border-warning/40 bg-warning/10 text-warning",
    danger: "border-danger/40 bg-danger/10 text-danger",
    lime: "border-lime/40 bg-lime/10 text-lime",
  };
  return <div role="status" className={cx("rounded-[var(--radius-input)] border px-3 py-2.5 text-sm", tones[tone])}>{children}</div>;
}

// ─────────────── TeamCard ───────────────
export function TeamCard({
  team,
  members,
  index = 0,
  highlightMine = true,
  visible,
  gkMode,
  lent = [],
}: {
  team: Team;
  members: Entry[];
  index?: number;
  highlightMine?: boolean;
  /** Durante a revelação: quantos jogadores (goleiro primeiro) já apareceram. */
  visible?: number;
  /** Como ficam os goleiros neste sorteio (sem valor: sorteios antigos, goleiro por time ou revezamento). */
  gkMode?: GkMode;
  /** Jogadores de outro time que estão completando este (só no jogo em andamento). */
  lent?: Entry[];
}) {
  const meta = TEAM_META[team];
  const ownGk = members.find((m) => m.position === "gk");
  const gk = ownGk ?? lent.find((m) => m.position === "gk");
  const field = members.filter((m) => m.position === "field");
  const lentField = lent.filter((m) => m.position === "field");
  const shown = visible ?? members.length;
  const gkShown = !ownGk || shown >= 1;
  const fieldShown = Math.max(0, shown - (ownGk ? 1 : 0));
  const missing = gkMode ? missingIn([...members, ...lent], gkMode) : 0;
  return (
    <article
      className="drop-in overflow-hidden rounded-[var(--radius-card)] border-2 bg-surface"
      style={{ borderColor: meta.ring, animationDelay: `${index * 120}ms` }}
      aria-label={`Time ${meta.label}`}
    >
      <header className="flex items-center justify-between px-3 py-2" style={{ background: meta.bg, color: meta.fg }}>
        <h3 className="font-brush text-2xl leading-none">{meta.label}</h3>
        <span className="text-xs font-semibold opacity-80">{members.filter((m) => !m.absent).length + lent.length} jogadores</span>
      </header>
      <ul className="divide-y divide-line text-[15px]">
        {gkMode !== "fixed" && (
          <li className="flex items-center gap-2 bg-white/[0.03] px-3 py-2">
            <span aria-hidden>🧤</span>
            {!gkShown ? (
              <Pending />
            ) : gk ? (
              <span key={gk.id} className={cx("drop-in font-semibold", highlightMine && gk.mine && "text-lime")}>
                {gk.name}
                {gk.team && gk.team !== team && <LentTag team={gk.team} />}
                {gk.absent && <AbsentTag />}
              </span>
            ) : gkMode === "teams" ? (
              <span className="text-warning italic">Sem goleiro — vem de quem perder</span>
            ) : (
              <span className="text-warning italic">Sem goleiro — revezamento</span>
            )}
          </li>
        )}
        {field.map((m, i) =>
          i < fieldShown ? (
            <li key={m.id} className={cx("drop-in px-3 py-1.5", highlightMine && m.mine && "font-semibold text-lime")}>
              {m.name}
              {m.absent && <AbsentTag />}
            </li>
          ) : (
            <li key={`p${i}`} className="px-3 py-1.5" aria-hidden>
              <Pending />
            </li>
          ),
        )}
        {lentField.map((m) => (
          <li key={m.id} className={cx("drop-in px-3 py-1.5", highlightMine && m.mine && "font-semibold text-lime")}>
            {m.name}
            {m.team && <LentTag team={m.team} />}
          </li>
        ))}
        {missing > 0 && shown >= members.length && (
          <li className="px-3 py-1.5 text-sm text-warning italic">
            Falta{missing > 1 ? "m" : ""} {missing} — completa com quem perder
          </li>
        )}
      </ul>
    </article>
  );
}

/** Sorteio com presença: o jogador ainda não chegou na quadra. */
function AbsentTag() {
  return <span className="ml-2 text-xs font-normal text-warning">ainda não chegou</span>;
}

/** Marca um jogador que está emprestado de outro time. */
function LentTag({ team }: { team: Team }) {
  return (
    <span className="ml-2 inline-flex items-center gap-1 text-xs font-normal text-muted">
      <TeamDot team={team} /> do {TEAM_META[team].label}
    </span>
  );
}

/** Linha reservada enquanto o nome ainda não foi revelado. */
function Pending() {
  return <span className="inline-block h-3.5 w-24 animate-pulse rounded bg-white/10 align-middle" />;
}

export { cx };
