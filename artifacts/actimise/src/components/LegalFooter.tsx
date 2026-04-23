import { useLocation } from "wouter";

interface LegalFooterProps {
  variant?: "dark" | "light";
}

export function LegalFooter({ variant = "light" }: LegalFooterProps) {
  const [, setLocation] = useLocation();
  const year = new Date().getFullYear();

  const linkClass =
    variant === "dark"
      ? "text-white/30 hover:text-white/60 transition-colors"
      : "text-muted-foreground/70 hover:text-muted-foreground transition-colors";

  const textClass =
    variant === "dark" ? "text-white/20" : "text-muted-foreground/50";

  const sepClass =
    variant === "dark" ? "text-white/15" : "text-muted-foreground/30";

  return (
    <footer className="w-full border-t border-border/40 mt-auto">
      <div className="max-w-7xl mx-auto px-5 py-3 flex flex-wrap items-center justify-between gap-x-6 gap-y-1">
        <p className={`text-[11px] ${textClass}`}>
          &copy; {year} Actimise Ltd. All rights reserved. Registered in England &amp; Wales.
        </p>
        <nav className={`flex items-center gap-1 text-[11px] ${textClass}`}>
          <button onClick={() => setLocation("/legal/privacy")} className={`${linkClass} text-[11px]`}>
            Privacy Policy
          </button>
          <span className={sepClass}>&middot;</span>
          <button onClick={() => setLocation("/legal/terms")} className={`${linkClass} text-[11px]`}>
            Terms of Service
          </button>
          <span className={sepClass}>&middot;</span>
          <button onClick={() => setLocation("/legal/cookies")} className={`${linkClass} text-[11px]`}>
            Cookie Policy
          </button>
        </nav>
      </div>
    </footer>
  );
}
