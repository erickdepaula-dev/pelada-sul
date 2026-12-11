"use client";
import { useCallback, useEffect, useState } from "react";
import { Alert, Card, Chip, SectionTitle } from "@/components/ui";
import { maskPhone } from "@/lib/format";
import { rpc } from "@/lib/supabase";
import { useAction } from "./useAction";

interface PlayerRow {
  id: string;
  name: string;
  whatsapp: string;
  is_monthly: boolean;
  games: number;
  absences: number;
}

export function PlayersTab({ monthlyEnabled }: { monthlyEnabled: boolean }) {
  const [players, setPlayers] = useState<PlayerRow[] | null>(null);
  const [q, setQ] = useState("");
  const load = useCallback(async () => setPlayers(await rpc<PlayerRow[]>("admin_players")), []);
  const { error, run } = useAction(load);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- carga inicial
    load();
  }, [load]);

  const list = (players ?? []).filter((p) => p.name.toLowerCase().includes(q.toLowerCase()));

  return (
    <>
      {!monthlyEnabled && (
        <div className="mb-4">
          <Alert tone="warning">Mensalistas estão desligados. Você já pode marcar quem é mensalista; a prioridade só vale quando ligar em Config.</Alert>
        </div>
      )}
      <input className="input mb-4" placeholder="Buscar jogador" value={q} onChange={(e) => setQ(e.target.value)} aria-label="Buscar jogador" />
      {error && <div className="mb-3"><Alert tone="danger">{error}</Alert></div>}
      <Card>
        <SectionTitle aside={<span className="text-xs text-muted">{players?.length ?? 0}</span>}>Jogadores</SectionTitle>
        <ul className="divide-y divide-line">
          {list.map((p) => (
            <li key={p.id} className="flex items-center gap-3 py-2.5">
              <div className="min-w-0 flex-1">
                <p className="truncate font-medium">{p.name}</p>
                <p className="text-xs text-muted">
                  {p.whatsapp.startsWith("sem-whatsapp") ? "sem WhatsApp" : maskPhone(p.whatsapp)} · {p.games} jogos
                  {p.absences > 0 && <> · <span className="text-warning">{p.absences} falta(s)</span></>}
                </p>
              </div>
              <label className="flex items-center gap-2 text-sm">
                {p.is_monthly && <Chip tone="lime">Mensal</Chip>}
                <input
                  type="checkbox"
                  className="size-5 accent-[var(--lime)]"
                  checked={p.is_monthly}
                  onChange={(e) => run("m", "admin_set_monthly", { p_player: p.id, p_monthly: e.target.checked })}
                  aria-label={`${p.name} é mensalista`}
                />
              </label>
            </li>
          ))}
        </ul>
      </Card>
    </>
  );
}
