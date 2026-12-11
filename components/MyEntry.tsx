"use client";
import { useState } from "react";
import { getTokens } from "@/lib/device";
import { fmtMoney } from "@/lib/format";
import { rpc } from "@/lib/supabase";
import { Entry, PublicSettings, RoundStatus, TEAM_META } from "@/lib/types";
import { Alert, Button, Card, Chip, PositionChip, SectionTitle, TeamDot } from "./ui";

const PAYMENT_LABEL = {
  pending: { text: "Pagamento pendente", tone: "warning" as const },
  claimed: { text: "Pendente · aguardando o admin confirmar", tone: "warning" as const },
  confirmed: { text: "Pago ✓", tone: "lime" as const },
  exempt: { text: "Mensalista", tone: "lime" as const },
};

export function MyEntry({
  entry,
  settings,
  roundStatus,
  onChange,
}: {
  entry: Entry;
  settings: PublicSettings;
  roundStatus: RoundStatus;
  onChange: () => void;
}) {
  const [busy, setBusy] = useState<"cancel" | "pay" | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const token = getTokens()[entry.id];

  async function act(kind: "cancel" | "pay") {
    setBusy(kind);
    setError(null);
    try {
      await rpc(kind === "cancel" ? "cancel_signup" : "claim_payment", { p_signup: entry.id, p_token: token });
      setConfirming(false);
      onChange();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  const status =
    entry.slot === "confirmed"
      ? { text: "Você está confirmado", tone: "lime" as const }
      : { text: `Você é o ${entry.wait_pos}º da espera`, tone: "warning" as const };
  const payment = entry.payment ? PAYMENT_LABEL[entry.payment] : null;
  const canPay = settings.pix_key && entry.payment === "pending" && entry.slot === "confirmed";
  const ended = roundStatus === "played" || roundStatus === "cancelled";

  return (
    <Card className="mb-4 border-lime/40">
      <SectionTitle aside={<PositionChip position={entry.position} />}>Minha inscrição</SectionTitle>
      <p className="text-lg font-bold">{entry.name}</p>
      <div className="mt-2 flex flex-wrap gap-2">
        <Chip tone={status.tone}>{status.text}</Chip>
        {entry.team && (
          <Chip tone="neutral">
            <TeamDot team={entry.team} /> Time {TEAM_META[entry.team].label}
          </Chip>
        )}
        {payment && entry.slot === "confirmed" && <Chip tone={payment.tone}>{payment.text}</Chip>}
      </div>

      {entry.slot !== "confirmed" && (
        <p className="mt-3 text-sm text-muted">Se alguém da sua posição desistir, você sobe automaticamente.</p>
      )}

      {canPay && (
        <div className="mt-4 rounded-[var(--radius-input)] border border-line bg-elevated p-3">
          <p className="text-sm text-muted">
            Diária{settings.daily_price_cents ? ` de ${fmtMoney(settings.daily_price_cents)}` : ""} via Pix
            {settings.pix_name ? ` para ${settings.pix_name}` : ""}:
          </p>
          <div className="mt-2 flex items-center gap-2">
            <code className="flex-1 truncate rounded bg-black/40 px-2 py-2 text-sm">{settings.pix_key}</code>
            <Button
              size="sm"
              variant="secondary"
              onClick={async () => {
                await navigator.clipboard.writeText(settings.pix_key);
                setCopied(true);
                setTimeout(() => setCopied(false), 2000);
              }}
            >
              {copied ? "Copiado!" : "Copiar"}
            </Button>
          </div>
          <Button className="mt-3 w-full" variant="secondary" loading={busy === "pay"} onClick={() => act("pay")}>
            Já paguei
          </Button>
        </div>
      )}

      {entry.payment === "claimed" && entry.slot === "confirmed" && (
        <p className="mt-3 text-sm text-muted">
          Você avisou que pagou. Quando o admin confirmar, aparece <strong className="text-lime">Pago</strong> na lista para todos.
        </p>
      )}

      {error && <div className="mt-3"><Alert tone="danger">{error}</Alert></div>}

      {!ended && token && (
        <div className="mt-4">
          {confirming ? (
            <div className="flex gap-2">
              <Button variant="danger" className="flex-1" loading={busy === "cancel"} onClick={() => act("cancel")}>
                Sim, desistir
              </Button>
              <Button variant="ghost" onClick={() => setConfirming(false)}>
                Voltar
              </Button>
            </div>
          ) : (
            <Button variant="ghost" size="sm" onClick={() => setConfirming(true)}>
              Não vou poder ir
            </Button>
          )}
        </div>
      )}
    </Card>
  );
}
