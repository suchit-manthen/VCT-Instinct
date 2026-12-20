import { Link } from "react-router-dom";
import { ArrowLeft, Play } from "lucide-react";
import { useStartRun } from "../lib/useStartRun";
import { usePageTitle } from "../lib/usePageTitle";

export default function NotFoundPage() {
  usePageTitle("Page Not Found");
  const startRun = useStartRun();

  return (
    <div className="bg-ink-900">
      <div className="site-container flex min-h-[60vh] flex-col items-center justify-center py-20 text-center">
        <p className="font-display text-[clamp(96px,18vw,190px)] leading-none tabular-nums text-chalk">
          404
        </p>
        <h1 className="mt-2 font-display text-3xl uppercase text-chalk">Wrong site, wrong read</h1>
        <p className="mt-3 max-w-md text-sm leading-relaxed text-mute">
          That page isn't part of this run. Jump back home or launch a fresh 5-round run.
        </p>
        <div className="mt-7 flex flex-wrap justify-center gap-3">
          <Link to="/" className="btn-outline">
            <ArrowLeft className="h-4 w-4" aria-hidden="true" /> Home
          </Link>
          <button
            type="button"
            onClick={() => startRun.mutate({})}
            disabled={startRun.isPending}
            className="btn-primary"
          >
            <Play className="h-4 w-4 fill-current" aria-hidden="true" /> Play now
          </button>
        </div>
      </div>
    </div>
  );
}
