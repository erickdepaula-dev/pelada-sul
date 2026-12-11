"use client";
import { useState } from "react";
import { rpc, SESSION_EXPIRED_EVENT, SESSION_EXPIRED_MSG, supabase } from "@/lib/supabase";

/** Executa uma função do banco, mostra carregando/erro e recarrega o painel. */
export function useAction(refresh: () => Promise<void> | void) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function run<T>(key: string, fn: string, args: Record<string, unknown> = {}): Promise<T | undefined> {
    setBusy(key);
    setError(null);
    try {
      // Sem sessão neste navegador, a ação iria como visitante: volta direto para o login.
      const { data } = await supabase().auth.getSession();
      if (!data.session) {
        window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT));
        throw new Error(SESSION_EXPIRED_MSG);
      }
      const res = await rpc<T>(fn, args);
      await refresh();
      return res;
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }
  return { busy, error, setError, run };
}
