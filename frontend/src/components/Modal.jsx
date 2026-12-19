import { useEffect } from "react";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import { cn } from "../lib/utils";

export function Modal({ open, onClose, title, subtitle, children, footer, width = "max-w-2xl" }) {
  useEffect(() => {
    if (!open) return undefined;
    const onKey = (event) => {
      if (event.key === "Escape") onClose?.();
    };
    document.addEventListener("keydown", onKey);
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = previous;
    };
  }, [open, onClose]);

  if (!open) return null;

  return createPortal(
    <div className="modal-backdrop" role="presentation" onMouseDown={(e) => e.target === e.currentTarget && onClose?.()}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={cn("w-full overflow-hidden rounded-2xl border border-line bg-ink-850 shadow-card", width)}
      >
        <div className="sticky top-0 z-10 flex items-start justify-between gap-4 border-b border-line/80 bg-ink-850/95 px-5 py-4 backdrop-blur">
          <div>
            <p className="eyebrow">Control room</p>
            <h2 className="mt-1 font-display text-2xl uppercase text-chalk">{title}</h2>
            {subtitle ? <p className="mt-1 text-xs text-mute">{subtitle}</p> : null}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 items-center justify-center rounded-lg text-mute transition-colors hover:bg-white/5 hover:text-chalk"
            aria-label="Close dialog"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
        <div className="px-5 py-5">{children}</div>
        {footer ? (
          <div className="sticky bottom-0 flex flex-wrap justify-end gap-2 border-t border-line/80 bg-ink-850/95 px-5 py-4 backdrop-blur">
            {footer}
          </div>
        ) : null}
      </div>
    </div>,
    document.body,
  );
}
