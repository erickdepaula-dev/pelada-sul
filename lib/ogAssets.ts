import { readFile } from "node:fs/promises";
import path from "node:path";

// Fontes e logo para as imagens geradas no servidor (next/og), com a identidade SUL.

const fontCache = new Map<string, ArrayBuffer>();
async function googleFont(family: string, weight: number) {
  const key = `${family}:${weight}`;
  if (fontCache.has(key)) return fontCache.get(key)!;
  // Sem user-agent de navegador, o Google Fonts devolve TTF (formato aceito pelo Satori).
  const css = await (await fetch(`https://fonts.googleapis.com/css2?family=${family.replace(/ /g, "+")}:wght@${weight}`)).text();
  const url = css.match(/src: url\((.+?)\)/)?.[1];
  if (!url) throw new Error(`Fonte não encontrada: ${family}`);
  const data = await (await fetch(url)).arrayBuffer();
  fontCache.set(key, data);
  return data;
}

export async function brandFonts() {
  const [marker, inter, interBold, cinzel] = await Promise.all([
    googleFont("Permanent Marker", 400),
    googleFont("Inter", 500),
    googleFont("Inter", 700),
    googleFont("Cinzel", 700),
  ]);
  return [
    { name: "Permanent Marker", data: marker, weight: 400 as const, style: "normal" as const },
    { name: "Inter", data: inter, weight: 500 as const, style: "normal" as const },
    { name: "Inter", data: interBold, weight: 700 as const, style: "normal" as const },
    { name: "Cinzel", data: cinzel, weight: 700 as const, style: "normal" as const },
  ];
}

export async function logoDataUrl() {
  const logo = await readFile(path.join(process.cwd(), "public/logo-sul.jpg"));
  return `data:image/jpeg;base64,${logo.toString("base64")}`;
}
