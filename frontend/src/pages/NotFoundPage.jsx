import { Link } from "react-router-dom";
import { ArrowLeft, Play } from "lucide-react";
import { usePageTitle } from "../lib/usePageTitle";

export default function NotFoundPage() {
  usePageTitle("Page Not Found");
  return (
    <div className="relative overflow-hidden">
      <div className="absolute inset-0 grid-bg opacity-50" />
      <div className="site-container relative flex min-h-[60vh] flex-col items-center justify-center py-20 text-center">
        <p className="font-mono text-[10px] uppercase tracking-[0.3em] text-choke">Signal not found</p>
        <p className="mt-4 font-display text-[clamp(100px,20vw,220px)] leading-none text-chalk">
          404
        </p>
        <h1 className="mt-2 font-display text-3xl uppercase text-chalk">Wrong site, wrong read</h1>
        <p className="mt-3 max-w-md text-sm leading-relaxed text-mute">
          That page isn't part of this run. The clips are back in the library.
        </p>
        <div className="mt-7 flex flex-wrap justify-center gap-2">
          <Link to="/" className="btn-outline">
            <ArrowLeft className="h-3.5 w-3.5" /> Home
          </Link>
          <Link to="/play/clutch-or-choke" className="btn-primary">
            <Play className="h-3.5 w-3.5 fill-current" /> Play now
          </Link>
        </div>
      </div>
    </div>
  );
}
