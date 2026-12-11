import { ImageResponse } from "next/og";
import { connection } from "next/server";
import { fmtMoney, fmtTime } from "@/lib/format";
import { brandFonts, logoDataUrl } from "@/lib/ogAssets";
import { rpc } from "@/lib/supabase";
import { Board } from "@/lib/types";

// Imagem 1080×1350 "Como entrar na pelada" para mandar no grupo do WhatsApp.
// Prazo, sorteio, valor e Pix vêm das configurações, então a imagem acompanha as mudanças.

const LIME = "#5dbb2f";
const SAGE = "#a9d08e";
const MUTED = "#a3a3a0";

const weekday = (iso: string) =>
  new Intl.DateTimeFormat("pt-BR", { timeZone: "America/Sao_Paulo", weekday: "long" }).format(new Date(iso));

export async function GET(request: Request) {
  await connection();
  const site = new URL(request.url).host; // o endereço de quem gerou a imagem, sem URL fixa no código
  const [board, fonts, logoSrc] = await Promise.all([rpc<Board>("get_board", { p_tokens: [] }), brandFonts(), logoDataUrl()]);
  const { round, settings } = board;
  const deadline = `${weekday(round.deadline_at)} às ${fmtTime(round.deadline_at)}`;
  const draw = `${weekday(round.draw_at)} às ${fmtTime(round.draw_at)}`;
  const pix = [settings.daily_price_cents ? fmtMoney(settings.daily_price_cents) : null, settings.pix_key || null]
    .filter(Boolean)
    .join(" · ");

  const steps: { title: string; text: string }[] = [
    { title: "Abra o link", text: site },
    { title: "Coloque seu nome", text: "Nome, WhatsApp e posição (goleiro ou linha). Toque em “Tô dentro!”" },
    { title: "Pague a diária", text: `Pix${pix ? ` ${pix}` : ""}. Depois toque em “Já paguei” — o admin confirma.` },
    { title: "Veja seu time", text: `Sorteio ${draw}, na aba Times, com o confronto do 1º jogo.` },
  ];

  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", background: "#0a0a0a", color: "#f2f2ee", padding: "56px 64px", fontFamily: "Inter" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 28 }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={logoSrc} width={140} height={140} style={{ borderRadius: 999, objectFit: "cover" }} alt="" />
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ display: "flex", fontFamily: "Permanent Marker", fontSize: 72, lineHeight: 1 }}>
              <span style={{ color: LIME }}>Pelada</span>
              <span style={{ marginLeft: 18 }}>SUL</span>
            </div>
            <div style={{ fontFamily: "Cinzel", fontSize: 28, letterSpacing: 6, color: SAGE, marginTop: 14 }}>COMO ENTRAR NA LISTA</div>
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 26, marginTop: 52, flex: 1 }}>
          {steps.map((s, i) => (
            <div key={s.title} style={{ display: "flex", alignItems: "center", gap: 28, background: "#141414", border: "2px solid #2a2a2a", borderRadius: 24, padding: "24px 28px" }}>
              <div style={{ display: "flex", alignItems: "center", justifyContent: "center", width: 84, height: 84, borderRadius: 999, background: LIME, color: "#0a0a0a", fontFamily: "Permanent Marker", fontSize: 52, flexShrink: 0 }}>
                {i + 1}
              </div>
              <div style={{ display: "flex", flexDirection: "column", gap: 6, flex: 1 }}>
                <span style={{ fontFamily: "Permanent Marker", fontSize: 40 }}>{s.title}</span>
                <span style={{ fontSize: i === 0 ? 38 : 30, color: i === 0 ? LIME : MUTED, fontWeight: i === 0 ? 700 : 500, lineHeight: 1.3 }}>{s.text}</span>
              </div>
            </div>
          ))}
        </div>

        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 10, marginTop: 28 }}>
          <div style={{ display: "flex", fontSize: 30, fontWeight: 700, color: "#f5a524" }}>⏰ Inscrições até {deadline}</div>
          <div style={{ display: "flex", fontSize: 26, color: MUTED }}>Não vai poder ir? Toque em “Não vou poder ir” e libere a vaga.</div>
          <div style={{ display: "flex", fontFamily: "Cinzel", fontSize: 22, letterSpacing: 6, color: SAGE, marginTop: 10 }}>LUGAR DE GRAÇAS. FAMÍLIA DE FÉ.</div>
        </div>
      </div>
    ),
    { width: 1080, height: 1350, fonts, headers: { "Cache-Control": "no-store" } },
  );
}
