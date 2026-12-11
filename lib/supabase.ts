import { createClient, SupabaseClient } from "@supabase/supabase-js";

// Só a chave pública vai para o navegador. Toda a segurança está nas funções do banco
// (as tabelas ficam fechadas por RLS; ver supabase/migrations).
const url = process.env.NEXT_PUBLIC_SUPABASE_URL!;
const key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!;

let client: SupabaseClient | null = null;
export function supabase() {
  if (!client) client = createClient(url, key, { auth: { persistSession: typeof window !== "undefined" } });
  return client;
}

export const SESSION_EXPIRED_EVENT = "pelada-sul:sessao-expirada";
export const SESSION_EXPIRED_MSG = "Sua sessão de admin expirou. Entre de novo.";

/**
 * A chamada chegou ao banco sem login válido (a sessão sumiu ou venceu): o Postgres nega a
 * função de admin para visitantes. Não confundir com as nossas mensagens de regra.
 */
const isLostSession = (msg: string) => /permission denied for function admin_|JWT expired|invalid JWT|JWSError/i.test(msg);

/** Chama uma função do banco e devolve o resultado ou lança um Error com mensagem amigável. */
export async function rpc<T = unknown>(fn: string, args: Record<string, unknown> = {}): Promise<T> {
  const { data, error } = await supabase().rpc(fn, args);
  if (error) {
    if (isLostSession(error.message)) {
      if (typeof window !== "undefined") window.dispatchEvent(new Event(SESSION_EXPIRED_EVENT));
      throw new Error(SESSION_EXPIRED_MSG);
    }
    throw new Error(friendly(error.message));
  }
  return data as T;
}

function friendly(msg: string) {
  if (/Failed to fetch|NetworkError/i.test(msg)) return "Sem conexão. Tente de novo.";
  return msg;
}
