"use client";
// Identidade leve do aparelho: guarda o nome/WhatsApp para a próxima semana e os
// tokens secretos que provam "esta inscrição é minha" (só o hash vai para o banco).

const TOKENS = "pelada-sul:tokens";
const PROFILE = "pelada-sul:perfil";

export interface Profile {
  name: string;
  whatsapp: string;
  position: "gk" | "field";
}

export function newToken() {
  const b = new Uint8Array(24);
  crypto.getRandomValues(b);
  return Array.from(b, (x) => x.toString(16).padStart(2, "0")).join("");
}

export function getTokens(): Record<string, string> {
  try {
    return JSON.parse(localStorage.getItem(TOKENS) || "{}");
  } catch {
    return {};
  }
}

export function saveToken(signupId: string, token: string) {
  const all = getTokens();
  all[signupId] = token;
  // mantém só os 20 mais recentes
  const trimmed = Object.fromEntries(Object.entries(all).slice(-20));
  localStorage.setItem(TOKENS, JSON.stringify(trimmed));
}

export function getProfile(): Profile | null {
  try {
    return JSON.parse(localStorage.getItem(PROFILE) || "null");
  } catch {
    return null;
  }
}

export function saveProfile(p: Profile) {
  localStorage.setItem(PROFILE, JSON.stringify(p));
}
