import { useCallback, useState } from "react";

export function useDarkMode() {
  const [isDark, setIsDark] = useState(
    () => typeof document !== "undefined" && document.documentElement.classList.contains("dark")
  );

  const toggle = useCallback(() => {
    setIsDark(prev => {
      const next = !prev;
      const root = document.documentElement;
      if (next) root.classList.add("dark");
      else root.classList.remove("dark");
      try { localStorage.setItem("actimise_theme", next ? "dark" : "light"); } catch {}
      return next;
    });
  }, []);

  return { isDark, toggle };
}
