"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { rpc, supabase } from "@/lib/supabase";

const ITEMS = [
  { href: "/", label: "Lista", icon: "📝" },
  { href: "/times", label: "Times", icon: "⚽" },
  { href: "/vitorias", label: "Vitórias", icon: "🏆" },
  { href: "/historico", label: "Histórico", icon: "🗓️" },
];
const ADMIN_ITEM = { href: "/admin", label: "Admin", icon: "🔒" };
const ADMIN_FLAG = "pelada-sul:admin";

/** A aba Admin só aparece para quem está logado e está na lista de admins. */
function useIsAdmin() {
  const [isAdmin, setIsAdmin] = useState(false);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- lembra o último estado para não piscar
    setIsAdmin(localStorage.getItem(ADMIN_FLAG) === "1");
    const sb = supabase();
    const check = async (loggedIn: boolean) => {
      let ok = false;
      if (loggedIn) {
        try {
          ok = await rpc<boolean>("is_admin");
        } catch {
          ok = false;
        }
      }
      setIsAdmin(ok);
      if (ok) localStorage.setItem(ADMIN_FLAG, "1");
      else localStorage.removeItem(ADMIN_FLAG);
    };
    sb.auth.getSession().then(({ data }) => check(!!data.session));
    const { data } = sb.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_IN" || event === "SIGNED_OUT") check(!!session);
    });
    return () => data.subscription.unsubscribe();
  }, []);
  return isAdmin;
}

export function Nav() {
  const path = usePathname();
  const isAdmin = useIsAdmin();
  const items = isAdmin ? [...ITEMS, ADMIN_ITEM] : ITEMS;
  return (
    <nav
      aria-label="Navegação principal"
      className="fixed inset-x-0 bottom-0 z-20 border-t border-line bg-bg/90 pb-[env(safe-area-inset-bottom)] backdrop-blur"
    >
      <ul className="mx-auto flex max-w-xl">
        {items.map((it) => {
          const active = it.href === "/" ? path === "/" : path.startsWith(it.href);
          return (
            <li key={it.href} className="flex-1">
              <Link
                href={it.href}
                aria-current={active ? "page" : undefined}
                className={`flex h-16 flex-col items-center justify-center gap-0.5 text-[11px] font-semibold ${active ? "text-lime" : "text-muted hover:text-chalk"}`}
              >
                <span className="text-lg" aria-hidden>{it.icon}</span>
                {it.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}
