"use client";
import { useCallback, useEffect, useState } from "react";
import { getTokens } from "./device";
import { rpc } from "./supabase";
import { Board } from "./types";

/** Quadro da rodada atual, atualizado a cada 20s e quando a aba volta ao foco. */
export function useBoard() {
  const [board, setBoard] = useState<Board | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      setBoard(await rpc<Board>("get_board", { p_tokens: Object.values(getTokens()) }));
      setError(null);
    } catch (e) {
      setError((e as Error).message);
    }
  }, []);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- carga inicial do servidor
    refresh();
    const id = setInterval(refresh, 20_000);
    const onFocus = () => document.visibilityState === "visible" && refresh();
    document.addEventListener("visibilitychange", onFocus);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", onFocus);
    };
  }, [refresh]);

  return { board, error, refresh };
}

/** Relógio que re-renderiza a cada 30s (contagem regressiva). */
export function useNow(intervalMs = 30_000) {
  const [now, setNow] = useState(0); // definido no navegador (não no pré-render)
  useEffect(() => {
    const tick = () => setNow(Date.now());
    tick();
    const id = setInterval(tick, intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
  return now;
}
