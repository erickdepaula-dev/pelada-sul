"use client";
import { FormEvent, useEffect, useState } from "react";
import { getProfile, newToken, saveProfile, saveToken } from "@/lib/device";
import { maskPhone } from "@/lib/format";
import { rpc } from "@/lib/supabase";
import { Position } from "@/lib/types";
import { Alert, Button, Card, cx, SectionTitle } from "./ui";

export function SignupForm({ onDone }: { onDone: () => void }) {
  const [name, setName] = useState("");
  const [phone, setPhone] = useState("");
  const [position, setPosition] = useState<Position>("field");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const p = getProfile();
    if (p) {
      // eslint-disable-next-line react-hooks/set-state-in-effect -- preenche com o perfil salvo no aparelho
      setName(p.name);
      setPhone(maskPhone(p.whatsapp));
      setPosition(p.position);
    }
  }, []);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (name.trim().length < 2) return setError("Coloque seu nome.");
    const digits = phone.replace(/\D/g, "");
    if (digits.length < 10) return setError("WhatsApp com DDD, por favor.");
    setLoading(true);
    try {
      const token = newToken();
      const res = await rpc<{ id: string }>("signup", {
        p_name: name,
        p_whatsapp: digits,
        p_position: position,
        p_token: token,
      });
      saveToken(res.id, token);
      saveProfile({ name: name.trim(), whatsapp: digits, position });
      onDone();
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <Card className="mb-4 border-lime/40">
      <SectionTitle>Coloque seu nome</SectionTitle>
      <form onSubmit={submit} className="space-y-3" noValidate>
        <Field label="Nome" htmlFor="name">
          <input
            id="name"
            autoComplete="name"
            value={name}
            maxLength={40}
            onChange={(e) => setName(e.target.value)}
            className="input"
            placeholder="Como te chamam na pelada"
          />
        </Field>
        <Field label="WhatsApp" htmlFor="phone" hint="Não aparece para ninguém. Serve para o admin falar com você.">
          <input
            id="phone"
            type="tel"
            inputMode="tel"
            autoComplete="tel-national"
            value={phone}
            onChange={(e) => setPhone(maskPhone(e.target.value))}
            className="input"
            placeholder="(61) 99999-8888"
          />
        </Field>
        <fieldset>
          <legend className="mb-1.5 text-sm text-muted">Posição</legend>
          <div className="grid grid-cols-2 gap-2" role="radiogroup">
            {(["field", "gk"] as const).map((p) => (
              <button
                key={p}
                type="button"
                role="radio"
                aria-checked={position === p}
                onClick={() => setPosition(p)}
                className={cx(
                  "h-12 rounded-[var(--radius-input)] border text-[15px] font-semibold transition-colors",
                  position === p ? "border-lime bg-lime/15 text-lime" : "border-line bg-elevated text-muted hover:text-chalk",
                )}
              >
                {p === "gk" ? "🧤 Goleiro" : "⚽ Linha"}
              </button>
            ))}
          </div>
        </fieldset>
        {error && <Alert tone="danger">{error}</Alert>}
        <Button type="submit" size="lg" className="w-full" loading={loading}>
          Tô dentro!
        </Button>
      </form>
    </Card>
  );
}

export function Field({ label, htmlFor, hint, children }: { label: string; htmlFor: string; hint?: string; children: React.ReactNode }) {
  return (
    <div>
      <label htmlFor={htmlFor} className="mb-1.5 block text-sm text-muted">
        {label}
      </label>
      {children}
      {hint && <p className="mt-1 text-xs text-muted/80">{hint}</p>}
    </div>
  );
}
