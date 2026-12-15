import { ImageResponse } from "next/og";
import { connection } from "next/server";
import { fmtDateTime } from "@/lib/format";
import { brandFonts, logoDataUrl } from "@/lib/ogAssets";
import { rpc } from "@/lib/supabase";
import { Board, groupBoard, missingIn, TEAM_META, teamsOf } from "@/lib/types";

// Imagem 1080×1350 (formato retrato do WhatsApp/Instagram) com os times sorteados.

export async function GET() {
  await connection(); // sempre gera na hora, com a lista atual
  const [board, fonts, logoSrc] = await Promise.all([
    rpc<Board>("get_board", { p_tokens: [] }),
    brandFonts(),
    logoDataUrl(),
  ]);
  const g = groupBoard(board.entries);
  const mode = board.round.matchup?.gk_mode;

  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", flexDirection: "column", background: "#0a0a0a", color: "#f2f2ee", padding: 56, fontFamily: "Inter" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 28 }}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={logoSrc} width={150} height={150} style={{ borderRadius: 999, objectFit: "cover" }} alt="" />
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ display: "flex", fontFamily: "Permanent Marker", fontSize: 76, lineHeight: 1 }}>
              <span style={{ color: "#5dbb2f" }}>Pelada</span>
              <span style={{ marginLeft: 18 }}>SUL</span>
            </div>
            <div style={{ fontFamily: "Cinzel", fontSize: 26, letterSpacing: 5, color: "#a9d08e", marginTop: 12, textTransform: "uppercase" }}>
              {fmtDateTime(board.round.game_at)}
            </div>
          </div>
        </div>

        {mode === "fixed" && g.fixedGks.length > 0 && (
          <div style={{ display: "flex", fontSize: 30, fontWeight: 700, marginTop: 32 }}>
            🧤 Goleiros fixos: {g.fixedGks.map((e) => e.name).join(" e ")}
          </div>
        )}
        <div style={{ display: "flex", flexWrap: "wrap", gap: 24, marginTop: mode === "fixed" ? 24 : 40, flex: 1 }}>
          {teamsOf(board.round, g.byTeam).map((t) => {
            const meta = TEAM_META[t];
            const bg = { preto: "#111111", azul: "#2f6fed", verde: "#2e9e44", amarelo: "#f2c230" }[t];
            const fg = t === "amarelo" ? "#111" : "#fff";
            const ring = t === "preto" ? "#f2f2ee" : bg;
            const members = g.byTeam[t];
            const gk = members.find((m) => m.position === "gk");
            const missing = mode ? missingIn(members, mode) : 0;
            return (
              <div key={t} style={{ width: 472, display: "flex", flexDirection: "column", border: `4px solid ${ring}`, borderRadius: 22, overflow: "hidden", background: "#141414" }}>
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", background: bg, color: fg, padding: "14px 22px" }}>
                  <span style={{ fontFamily: "Permanent Marker", fontSize: 44 }}>{meta.label}</span>
                </div>
                <div style={{ display: "flex", flexDirection: "column", padding: "12px 22px", fontSize: 30, gap: 6 }}>
                  {mode !== "fixed" && (
                    <div style={{ display: "flex", fontWeight: 700, color: gk ? "#f2f2ee" : "#f5a524" }}>
                      {gk ? `🧤 ${gk.name}` : mode === "teams" ? "🧤 vem de quem perder" : "🧤 revezamento"}
                    </div>
                  )}
                  {members.filter((m) => m.position === "field").map((m) => (
                    <div key={m.id} style={{ display: "flex" }}>{m.name}</div>
                  ))}
                  {missing > 0 && (
                    <div style={{ display: "flex", fontSize: 24, color: "#f5a524" }}>faltam {missing}, completa com quem perder</div>
                  )}
                </div>
              </div>
            );
          })}
        </div>

        <div style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: 14, marginTop: 16 }}>
          {g.waitlist.length > 0 && (
            <span style={{ fontSize: 26, color: "#a3a3a0" }}>Espera: {g.waitlist.map((w) => w.name).join(", ")}</span>
          )}
          <span style={{ fontFamily: "Cinzel", fontSize: 24, letterSpacing: 6, color: "#a9d08e" }}>LUGAR DE GRAÇAS. FAMÍLIA DE FÉ.</span>
        </div>
      </div>
    ),
    {
      width: 1080,
      height: 1350,
      fonts,
      headers: { "Cache-Control": "no-store" },
    },
  );
}
