"use client";
import { Alert, Button, Card, Chip, cx, SectionTitle, TeamDot } from "@/components/ui";
import { fmtMoney } from "@/lib/format";
import { AdminBoard, Entry, Payment } from "@/lib/types";
import { useAction } from "./useAction";

const PAYMENT_UI: Record<Payment, { label: string; tone: "warning" | "neutral" | "lime" }> = {
  pending: { label: "Pendente", tone: "warning" },
  claimed: { label: "Avisou que pagou", tone: "neutral" },
  confirmed: { label: "Pago", tone: "lime" },
  exempt: { label: "Mensalista", tone: "lime" },
};

/** Na quadra: presença com toque rápido e confirmação de pagamento. */
export function CourtTab({ board, refresh }: { board: AdminBoard; refresh: () => Promise<void> }) {
  // Quem avisou que pagou aparece primeiro, para o admin conferir e confirmar.
  const confirmed = board.entries
    .filter((e) => e.slot === "confirmed")
    .sort((a, b) => Number(b.payment === "claimed") - Number(a.payment === "claimed") || a.name.localeCompare(b.name));
  const present = confirmed.filter((e) => e.attended === true).length;
  const paid = confirmed.filter((e) => e.payment === "confirmed" || e.payment === "exempt").length;
  const claimed = confirmed.filter((e) => e.payment === "claimed");
  const price = board.settings.daily_price_cents;

  return (
    <>
      <Card className="mb-4">
        <div className="grid grid-cols-3 text-center">
          <Stat label="Presentes" value={`${present}/${confirmed.length}`} />
          <Stat label="Pagos" value={`${paid}/${confirmed.length}`} />
          <Stat label="Arrecadado" value={price ? fmtMoney(confirmed.filter((e) => e.payment === "confirmed").length * price) : "—"} />
        </div>
      </Card>
      {claimed.length > 0 && (
        <div className="mb-4"><Alert tone="warning">
          {claimed.length === 1
            ? "1 pessoa avisou que pagou. Confira o Pix e toque em “Confirmar pagamento” (está no topo da lista)."
            : `${claimed.length} pessoas avisaram que pagaram. Confira o Pix e toque em “Confirmar pagamento” (estão no topo da lista).`}
        </Alert></div>
      )}
      <Card>
        <SectionTitle>Confirmados</SectionTitle>
        <ul className="divide-y divide-line">
          {confirmed.map((e) => <CourtRow key={e.id} e={e} refresh={refresh} />)}
        </ul>
      </Card>
    </>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-xl font-bold tabular-nums">{value}</p>
      <p className="text-xs text-muted">{label}</p>
    </div>
  );
}

function CourtRow({ e, refresh }: { e: Entry; refresh: () => Promise<void> }) {
  const { busy, error, run } = useAction(refresh);
  const payment = e.payment ?? "pending";
  const setPayment = (p: Payment) => run("pay", "admin_set_payment", { p_signup: e.id, p_payment: p });
  return (
    <li className={cx("py-3", payment === "claimed" && "-mx-4 bg-warning/[0.06] px-4")}>
      <div className="flex items-center gap-2">
        {e.team && <TeamDot team={e.team} />}
        <span className="flex-1 truncate font-medium">{e.name}</span>
        <Chip tone={PAYMENT_UI[payment].tone}>{PAYMENT_UI[payment].label}</Chip>
      </div>

      {payment === "pending" || payment === "claimed" ? (
        <Button
          size="sm"
          variant={payment === "claimed" ? "primary" : "secondary"}
          className="mt-2 w-full"
          loading={busy === "pay"}
          onClick={() => setPayment("confirmed")}
        >
          ✓ Confirmar pagamento
        </Button>
      ) : payment === "confirmed" ? (
        <button
          className="mt-1 text-xs text-muted underline underline-offset-2 hover:text-chalk"
          disabled={busy === "pay"}
          onClick={() => confirm(`Desfazer o pagamento de ${e.name}?`) && setPayment("pending")}
        >
          desfazer pagamento
        </button>
      ) : null}

      <div className="mt-2 grid grid-cols-2 gap-2" role="group" aria-label={`Presença de ${e.name}`}>
        <Button size="sm" variant="secondary" aria-pressed={e.attended === true}
          className={cx(e.attended === true && "border-lime bg-lime/15 text-lime")}
          onClick={() => run("att", "admin_set_attended", { p_signup: e.id, p_attended: true })}>
          ✓ Veio
        </Button>
        <Button size="sm" variant="secondary" aria-pressed={e.attended === false}
          className={cx(e.attended === false && "border-danger bg-danger/10 text-danger")}
          onClick={() => run("att", "admin_set_attended", { p_signup: e.id, p_attended: false })}>
          ✗ Faltou
        </Button>
      </div>
      {error && <div className="mt-2"><Alert tone="danger">{error}</Alert></div>}
    </li>
  );
}
