import { useEffect } from "react";

const BASE = "VCT Instinct";

export function usePageTitle(title) {
  useEffect(() => {
    document.title = title ? `${title} · ${BASE}` : `${BASE} — Clutch or Choke?`;
  }, [title]);
}
