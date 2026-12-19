import { useQuery } from "@tanstack/react-query";
import {
  Activity,
  BarChart3,
  CircleGauge,
  Crosshair,
  Film,
  Gamepad2,
  Swords,
  Target,
  TrendingUp,
  Users,
} from "lucide-react";
import { api } from "../../lib/api";
import { cn, formatDateTime, formatNumber } from "../../lib/utils";
import { ErrorState, LoadingState } from "../../components/States";

function Kpi({ label, value, sub, icon: Icon, tone = "text-clutch" }) {
  return (
    <div className="border border-line bg-ink-850/70 p-4">
      <div className="flex items-center justify-between">
        <p className="font-mono text-[8px] uppercase tracking-[0.14em] text-mute">{label}</p>
        <Icon className={cn("h-3.5 w-3.5", tone)} />
      </div>
      <p className="mt-3 font-display text-3xl leading-none text-chalk">{value}</p>
      {sub ? <p className="mt-1.5 font-mono text-[8px] uppercase tracking-[0.11em] text-mute">{sub}</p> : null}
    </div>
  );
}

export function AnalyticsPanel() {
  const analyticsQuery = useQuery({
    queryKey: ["admin", "analytics"],
    queryFn: () => api("/api/admin/analytics/"),
    staleTime: 20_000,
  });

  if (analyticsQuery.isLoading) return <LoadingState label="Crunching league data" />;
  if (analyticsQuery.isError) {
    return <ErrorState message={analyticsQuery.error.message} onRetry={() => analyticsQuery.refetch()} />;
  }

  const data = analyticsQuery.data;
  const overview = data.overview;
  const activity = data.daily_activity || [];
  const maxPredictions = Math.max(1, ...activity.map((day) => day.predictions));
  const split = data.prediction_split || {};

  return (
    <div className="space-y-6">
      <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        <Kpi label="Games played" value={formatNumber(overview.total_games_played)} sub={`${overview.total_sessions_started} started`} icon={Gamepad2} />
        <Kpi label="Predictions" value={formatNumber(overview.total_predictions)} sub="server-scored calls" icon={Crosshair} tone="text-signal" />
        <Kpi label="Average accuracy" value={`${overview.average_accuracy}%`} sub="across all calls" icon={Target} />
        <Kpi label="Active players" value={formatNumber(overview.active_players)} sub={`${overview.guest_sessions} guest sessions`} icon={Users} tone="text-cyan-300" />
        <Kpi label="Completion rate" value={`${overview.completion_rate}%`} sub="started to finished" icon={CircleGauge} tone="text-signal" />
        <Kpi label="Average score" value={formatNumber(overview.average_score)} sub="per completed run" icon={TrendingUp} />
        <Kpi label="Published clips" value={formatNumber(overview.published_clips)} sub={`${overview.draft_clips} drafts`} icon={Film} tone="text-cyan-300" />
        <Kpi label="Prediction split" value={`${split.positive_percent ?? 0}% C`} sub={`${split.negative_percent ?? 0}% choke calls`} icon={Swords} tone="text-choke" />
      </div>

      <div className="grid gap-4 lg:grid-cols-[1.25fr_0.75fr]">
        <div className="border border-line bg-ink-850/70">
          <div className="flex items-center justify-between border-b border-line/60 px-4 py-3">
            <span className="flex items-center gap-2 font-mono text-[9px] font-bold uppercase tracking-[0.14em] text-chalk">
              <Activity className="h-3.5 w-3.5 text-clutch" /> Seven-day engagement
            </span>
            <span className="font-mono text-[8px] uppercase tracking-[0.12em] text-mute">Predictions / day</span>
          </div>
          <div className="p-4">
            <div className="flex h-44 items-end gap-2">
              {activity.map((day) => (
                <div key={day.date} className="group flex flex-1 flex-col items-center gap-2">
                  <div className="flex h-36 w-full items-end">
                    <div
                      className="w-full bg-gradient-to-t from-clutch/20 to-clutch/70 transition-all group-hover:to-clutch"
                      style={{ height: `${Math.max(3, (day.predictions / maxPredictions) * 100)}%` }}
                      title={`${day.predictions} predictions`}
                    />
                  </div>
                  <span className="font-mono text-[7px] uppercase tracking-[0.08em] text-mute">
                    {new Date(day.date).toLocaleDateString("en-US", { weekday: "short" })}
                  </span>
                  <span className="font-mono text-[7px] text-mute/50">{day.predictions}</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="border border-line bg-ink-850/70 p-4">
          <div className="flex items-center justify-between">
            <p className="font-mono text-[9px] font-bold uppercase tracking-[0.14em] text-chalk">Community calls</p>
            <BarChart3 className="h-4 w-4 text-signal" />
          </div>
          <div className="mt-6 flex items-center justify-between font-mono text-[9px] uppercase tracking-[0.1em]">
            <span className="text-clutch">Clutch · {split.positive_percent ?? 0}%</span>
            <span className="text-choke">Choke · {split.negative_percent ?? 0}%</span>
          </div>
          <div className="mt-2 flex h-3 overflow-hidden bg-line">
            <div className="bg-clutch" style={{ width: `${split.positive_percent ?? 0}%` }} />
            <div className="bg-choke" style={{ width: `${split.negative_percent ?? 0}%` }} />
          </div>
          <div className="mt-6 space-y-3 border-t border-line/60 pt-4">
            <div className="flex justify-between">
              <span className="font-mono text-[8px] uppercase tracking-[0.11em] text-mute">Clutch calls</span>
              <span className="font-display text-lg text-chalk">{formatNumber(split.positive ?? 0)}</span>
            </div>
            <div className="flex justify-between">
              <span className="font-mono text-[8px] uppercase tracking-[0.11em] text-mute">Choke calls</span>
              <span className="font-display text-lg text-chalk">{formatNumber(split.negative ?? 0)}</span>
            </div>
          </div>
        </div>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <div className="border border-line bg-ink-850/70">
          <div className="border-b border-line/60 px-4 py-3 font-mono text-[9px] font-bold uppercase tracking-[0.14em] text-chalk">
            Mode performance
          </div>
          <div className="divide-y divide-line/40">
            {data.modes.map((mode) => (
              <div key={mode.slug} className="flex items-center gap-3 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <p className="truncate text-xs font-semibold text-chalk">{mode.title}</p>
                  <p className="mt-0.5 font-mono text-[7px] uppercase tracking-[0.1em] text-mute">
                    {mode.sessions} sessions · {mode.clips} clips · {mode.is_coming_soon ? "coming soon" : "live"}
                  </p>
                </div>
                <div className="text-right">
                  <p className="font-display text-lg text-chalk">{mode.accuracy}%</p>
                  <p className="font-mono text-[7px] uppercase tracking-[0.1em] text-mute">accuracy</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="border border-line bg-ink-850/70">
          <div className="border-b border-line/60 px-4 py-3 font-mono text-[9px] font-bold uppercase tracking-[0.14em] text-chalk">
            Hardest clips
          </div>
          <div className="divide-y divide-line/40">
            {data.hardest_clips.length ? (
              data.hardest_clips.map((clip) => (
                <div key={clip.id} className="px-4 py-3">
                  <div className="flex items-center justify-between gap-3">
                    <p className="truncate text-xs font-semibold text-chalk">{clip.title}</p>
                    <span className="shrink-0 font-display text-lg text-choke">{clip.accuracy}%</span>
                  </div>
                  <div className="mt-2 h-1 bg-line">
                    <div
                      className="h-full bg-gradient-to-r from-choke to-signal"
                      style={{ width: `${clip.accuracy}%` }}
                    />
                  </div>
                  <p className="mt-1 font-mono text-[7px] uppercase tracking-[0.1em] text-mute">
                    {clip.mode} · {clip.predictions} predictions
                  </p>
                </div>
              ))
            ) : (
              <p className="px-4 py-8 text-center text-xs text-mute">No prediction data yet.</p>
            )}
          </div>
        </div>
      </div>

      <div className="border border-line bg-ink-850/70">
        <div className="border-b border-line/60 px-4 py-3 font-mono text-[9px] font-bold uppercase tracking-[0.14em] text-chalk">
          Recent predictions
        </div>
        <div className="divide-y divide-line/40">
          {data.recent_predictions.map((prediction) => (
            <div key={prediction.id} className="flex flex-wrap items-center gap-3 px-4 py-2.5">
              <span className="font-mono text-[8px] uppercase tracking-[0.1em] text-mute">{prediction.player}</span>
              <span className="min-w-0 flex-1 truncate text-xs text-chalk">{prediction.clip}</span>
              <span
                className={cn(
                  "chip",
                  prediction.is_correct ? "border-clutch/30 text-clutch" : "border-choke/30 text-choke",
                )}
              >
                {prediction.selected_answer} · {prediction.is_correct ? "hit" : "miss"}
              </span>
              <span className="w-14 text-right font-display text-base text-chalk">+{prediction.points}</span>
              <span className="hidden font-mono text-[7px] uppercase tracking-[0.08em] text-mute sm:block">
                {formatDateTime(prediction.submitted_at)}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
