import { createContext, useCallback, useContext, useRef, useState } from "react";

const ToastContext = createContext(null);

export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([]);
  const timers = useRef(new Map());

  const dismiss = useCallback((id) => {
    setToasts((current) => current.filter((toast) => toast.id !== id));
    const timer = timers.current.get(id);
    if (timer) clearTimeout(timer);
    timers.current.delete(id);
  }, []);

  const push = useCallback(
    ({ title, description, tone = "default", duration = 4500 }) => {
      const id = `${Date.now()}-${Math.random().toString(16).slice(2)}`;
      setToasts((current) => [...current.slice(-2), { id, title, description, tone }]);
      const timer = setTimeout(() => dismiss(id), duration);
      timers.current.set(id, timer);
      return id;
    },
    [dismiss],
  );

  return (
    <ToastContext.Provider value={{ push, dismiss }}>
      {children}
      <div className="pointer-events-none fixed right-3 top-3 z-[120] flex w-[calc(100%-1.5rem)] max-w-sm flex-col gap-2 sm:right-5 sm:top-5">
        {toasts.map((toast) => (
          <button
            key={toast.id}
            type="button"
            onClick={() => dismiss(toast.id)}
            className={`pointer-events-auto animate-fade-up rounded-xl border bg-ink-850/95 p-4 text-left shadow-card backdrop-blur ${
              toast.tone === "success"
                ? "border-clutch/40"
                : toast.tone === "error"
                  ? "border-choke/40"
                  : "border-line"
            }`}
          >
            <div className="flex items-start gap-3">
              <span
                className={`mt-1 block h-2 w-2 shrink-0 ${
                  toast.tone === "success"
                    ? "bg-clutch"
                    : toast.tone === "error"
                      ? "bg-choke"
                      : "bg-signal"
                }`}
              />
              <div>
                <p className="font-mono text-[10px] font-bold uppercase tracking-[0.16em] text-chalk">
                  {toast.title}
                </p>
                {toast.description ? (
                  <p className="mt-1 text-xs leading-relaxed text-mute">{toast.description}</p>
                ) : null}
              </div>
            </div>
          </button>
        ))}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const context = useContext(ToastContext);
  if (!context) throw new Error("useToast must be inside ToastProvider");
  return context;
}
