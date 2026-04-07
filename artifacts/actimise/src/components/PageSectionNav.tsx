import { useEffect, useState } from "react";
import { cn } from "@/lib/utils";

interface Section {
  id: string;
  label: string;
  icon?: React.ReactNode;
}

interface PageSectionNavProps {
  sections: Section[];
}

export function PageSectionNav({ sections }: PageSectionNavProps) {
  const [active, setActive] = useState<string>("");

  useEffect(() => {
    const els = sections.map(s => document.getElementById(s.id)).filter(Boolean) as HTMLElement[];
    if (els.length === 0) return;

    const obs = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          if (e.isIntersecting) { setActive(e.target.id); break; }
        }
      },
      { rootMargin: "-30% 0px -60% 0px", threshold: 0 }
    );
    els.forEach(el => obs.observe(el));
    return () => obs.disconnect();
  }, [sections]);

  const scrollTo = (id: string) => {
    const el = document.getElementById(id);
    if (el) {
      el.scrollIntoView({ behavior: "smooth", block: "start" });
      setActive(id);
    }
  };

  if (sections.length === 0) return null;

  return (
    <nav className="flex items-center gap-1 flex-wrap text-xs py-2 px-3 bg-muted/40 rounded-lg border border-border/60 mb-4">
      <span className="text-muted-foreground font-medium mr-1 shrink-0">Jump to:</span>
      {sections.map((s) => (
        <button
          key={s.id}
          onClick={() => scrollTo(s.id)}
          className={cn(
            "flex items-center gap-1 px-2.5 py-1 rounded-md transition-colors whitespace-nowrap",
            active === s.id
              ? "bg-primary text-primary-foreground font-medium"
              : "text-muted-foreground hover:text-foreground hover:bg-muted"
          )}
        >
          {s.icon && <span className="opacity-70">{s.icon}</span>}
          {s.label}
        </button>
      ))}
    </nav>
  );
}
