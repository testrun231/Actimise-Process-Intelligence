import { createContext, useContext, useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";

export interface BrandSettings {
  brandName: string;
  brandLogoUrl: string | null;
  brandPrimaryColour: string;
  brandAccentColour: string;
  brandPortalWelcomeMessage: string | null;
  brandHideActimiseName: boolean;
}

const DEFAULT_BRAND: BrandSettings = {
  brandName: "Actimise",
  brandLogoUrl: null,
  brandPrimaryColour: "#1c3967",
  brandAccentColour: "#ffd427",
  brandPortalWelcomeMessage: null,
  brandHideActimiseName: false,
};

const BrandContext = createContext<BrandSettings>(DEFAULT_BRAND);

export function useBrand() {
  return useContext(BrandContext);
}

function hexToHsl(hex: string): string {
  const r = parseInt(hex.slice(1, 3), 16) / 255;
  const g = parseInt(hex.slice(3, 5), 16) / 255;
  const b = parseInt(hex.slice(5, 7), 16) / 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  let h = 0, s = 0;
  const l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case r: h = ((g - b) / d + (g < b ? 6 : 0)) / 6; break;
      case g: h = ((b - r) / d + 2) / 6; break;
      case b: h = ((r - g) / d + 4) / 6; break;
    }
  }
  return `${Math.round(h * 360)} ${Math.round(s * 100)}% ${Math.round(l * 100)}%`;
}

export function BrandProvider({ children }: { children: React.ReactNode }) {
  const [brand, setBrand] = useState<BrandSettings>(DEFAULT_BRAND);

  useEffect(() => {
    apiFetch<BrandSettings>("/settings/brand", null)
      .then(data => {
        setBrand(data);
        // Apply CSS custom properties for primary/accent colours
        if (data.brandPrimaryColour) {
          const hsl = hexToHsl(data.brandPrimaryColour);
          document.documentElement.style.setProperty("--brand-primary", data.brandPrimaryColour);
          document.documentElement.style.setProperty("--brand-primary-hsl", hsl);
        }
        if (data.brandAccentColour) {
          document.documentElement.style.setProperty("--brand-accent", data.brandAccentColour);
        }
      })
      .catch(() => {});
  }, []);

  return (
    <BrandContext.Provider value={brand}>
      {children}
    </BrandContext.Provider>
  );
}
