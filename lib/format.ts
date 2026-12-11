const TZ = "America/Sao_Paulo";

export function fmtDateTime(iso: string, withWeekday = true) {
  const d = new Date(iso);
  const date = new Intl.DateTimeFormat("pt-BR", {
    timeZone: TZ,
    weekday: withWeekday ? "long" : undefined,
    day: "2-digit",
    month: "2-digit",
  }).format(d);
  return `${date} às ${fmtTime(iso)}`;
}

/** Igual a fmtDateTime, com inicial maiúscula (para títulos). */
export function fmtDateTitle(iso: string) {
  const t = fmtDateTime(iso);
  return t.charAt(0).toUpperCase() + t.slice(1);
}

export function fmtTime(iso: string) {
  const [h, m] = new Intl.DateTimeFormat("pt-BR", { timeZone: TZ, hour: "2-digit", minute: "2-digit", hourCycle: "h23" })
    .format(new Date(iso))
    .split(":");
  return m === "00" ? `${h}h` : `${h}h${m}`;
}

export function fmtDay(iso: string) {
  return new Intl.DateTimeFormat("pt-BR", { timeZone: TZ, day: "2-digit", month: "2-digit" }).format(new Date(iso));
}

export function fmtRelative(iso: string, now = Date.now()) {
  const ms = new Date(iso).getTime() - now;
  if (ms <= 0) return "agora";
  const min = Math.floor(ms / 60000);
  const d = Math.floor(min / 1440);
  const h = Math.floor((min % 1440) / 60);
  const m = min % 60;
  if (d > 0) return `${d}d ${h}h`;
  if (h > 0) return `${h}h ${m}min`;
  return `${m}min`;
}

export function fmtMoney(cents: number) {
  return (cents / 100).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
}

/** Máscara (61) 99999-8888 enquanto digita. */
export function maskPhone(v: string) {
  const d = v.replace(/\D/g, "").replace(/^55(?=\d{10,11}$)/, "").slice(0, 11);
  if (d.length <= 2) return d.length ? `(${d}` : "";
  if (d.length <= 6) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length <= 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
}

export function waLink(whatsapp: string, text: string) {
  return `https://wa.me/${whatsapp}?text=${encodeURIComponent(text)}`;
}

export const WEEKDAYS = ["Domingo", "Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado"];
