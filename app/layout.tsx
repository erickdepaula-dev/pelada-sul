import type { Metadata, Viewport } from "next";
import { Cinzel, Inter, Permanent_Marker } from "next/font/google";
import { Nav } from "@/components/Nav";
import "./globals.css";

const inter = Inter({ variable: "--font-inter", subsets: ["latin"] });
const marker = Permanent_Marker({ variable: "--font-marker", weight: "400", subsets: ["latin"] });
const cinzel = Cinzel({ variable: "--font-cinzel", weight: ["600", "700"], subsets: ["latin"] });

export const metadata: Metadata = {
  title: "Pelada SUL",
  description: "Inscrição e sorteio dos times da pelada da Igreja Batista Vidas no Colinas.",
  icons: { icon: "/logo-sul.jpg", apple: "/logo-sul.jpg" },
};

export const viewport: Viewport = { themeColor: "#0a0a0a", width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="pt-BR" className={`${inter.variable} ${marker.variable} ${cinzel.variable} h-full antialiased`}>
      <body className="min-h-full font-sans">
        <div className="mx-auto flex min-h-dvh w-full max-w-xl flex-col px-4 pb-28">
          {children}
        </div>
        <Nav />
      </body>
    </html>
  );
}
