import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, ExternalLink, Trash2, X } from "lucide-react";
import { api } from "../../lib/api";
import { useToast } from "../../providers/ToastProvider";
import { EmptyState, ErrorState, LoadingState } from "../../components/States";
import { cn, formatDate } from "../../lib/utils";

const STATUS_TABS = [
  { key: "pending", label: "Pending" },
  { key: "approved", label: "Approved" },
  { key: "added", label: "Added" },
  { key: "rejected", label: "Rejected" },
  { key: "", label: "All" },
];

export function SubmissionsPanel() {
  const { push } = useToast();
  const queryClient = useQueryClient();
  const [statusFilter, setStatusFilter] = useState("pending");

  const query = useQuery({
    queryKey: ["admin-submissions", statusFilter],
    queryFn: () =>
      api(`/api/admin/submissions/${statusFilter ? `?status=${statusFilter}` : ""}`),
  });

  const updateStatus = useMutation({
    mutationFn: ({ id, status }) =>
      api(`/api/admin/submissions/${id}/`, {
        method: "PATCH",
        body: { status },
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-submissions"] });
      push({ title: "Suggestion updated", tone: "success" });
    },
    onError: (err) => push({ title: "Update failed", description: err.message, tone: "error" }),
  });

  const remove = useMutation({
    mutationFn: (id) => api(`/api/admin/submissions/${id}/`, { method: "DELETE" }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["admin-submissions"] });
      push({ title: "Suggestion deleted", tone: "success" });
    },
    onError: (err) => push({ title: "Delete failed", description: err.message, tone: "error" }),
  });

  const rows = query.data || [];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="display text-2xl text-chalk">Community suggestions</h2>
          <p className="mt-1 text-xs text-mute">
            Review rounds submitted by players. Nothing enters the game until you trim and publish it.
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {STATUS_TABS.map((tab) => (
            <button
              key={tab.key || "all"}
              type="button"
              onClick={() => setStatusFilter(tab.key)}
              className={cn(
                "min-h-[34px] rounded-[3px] border px-3 text-xs font-bold transition-colors",
                statusFilter === tab.key
                  ? "border-brand/60 bg-brand/15 text-chalk"
                  : "border-line text-mute hover:text-chalk",
              )}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {query.isLoading ? (
        <LoadingState label="Loading suggestions" />
      ) : query.isError ? (
        <ErrorState message={query.error.message} onRetry={() => query.refetch()} />
      ) : rows.length === 0 ? (
        <EmptyState
          title="No suggestions here"
          message="Player-submitted VCT rounds for this status will show up here."
        />
      ) : (
        <div className="divide-y divide-line overflow-hidden rounded-[4px] border border-line bg-ink-850">
          {rows.map((item) => (
            <div key={item.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-start sm:justify-between">
              <div className="min-w-0 flex-1 space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={cn(
                      "rounded-[3px] border px-2 py-0.5 text-xs font-bold",
                      item.outcome === "positive"
                        ? "border-clutch/40 bg-clutch/10 text-clutch"
                        : "border-brand/40 bg-brand/10 text-brand",
                    )}
                  >
                    {item.outcome === "positive" ? "Clutch" : "Choke"}
                  </span>
                  <span className="text-sm font-bold text-chalk">
                    {item.player}
                    {item.scenario ? ` ${item.scenario}` : ""} · {item.match_label}
                  </span>
                  <span className="text-xs text-mute">
                    {item.event}
                    {item.map_name ? ` · ${item.map_name}` : ""}
                    {item.round_number ? ` R${item.round_number}` : ""}
                  </span>
                </div>
                {item.notes ? <p className="text-xs text-mute">{item.notes}</p> : null}
                <div className="flex flex-wrap items-center gap-3 pt-1 text-xs text-mute">
                  <span>{formatDate(item.created_at, { year: "numeric" })}</span>
                  {item.submitted_by_username ? (
                    <span>by @{item.submitted_by_username}</span>
                  ) : (
                    <span>by guest</span>
                  )}
                  {item.clip_url ? (
                    <a
                      href={item.clip_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-semibold text-chalk underline decoration-line underline-offset-4 hover:decoration-brand"
                    >
                      Open link <ExternalLink className="h-3 w-3" aria-hidden="true" />
                    </a>
                  ) : null}
                </div>
              </div>

              <div className="flex shrink-0 flex-wrap items-center gap-1.5">
                {item.status !== "approved" && item.status !== "added" ? (
                  <button
                    type="button"
                    onClick={() => updateStatus.mutate({ id: item.id, status: "approved" })}
                    className="btn-outline btn-sm"
                  >
                    <Check className="h-3.5 w-3.5" aria-hidden="true" /> Approve
                  </button>
                ) : null}
                {item.status !== "added" ? (
                  <button
                    type="button"
                    onClick={() => updateStatus.mutate({ id: item.id, status: "added" })}
                    className="btn-outline btn-sm border-clutch/40 text-clutch"
                  >
                    Mark added
                  </button>
                ) : null}
                {item.status !== "rejected" ? (
                  <button
                    type="button"
                    onClick={() => updateStatus.mutate({ id: item.id, status: "rejected" })}
                    className="btn-ghost btn-sm"
                    aria-label="Reject suggestion"
                  >
                    <X className="h-3.5 w-3.5" aria-hidden="true" />
                  </button>
                ) : null}
                <button
                  type="button"
                  onClick={() => remove.mutate(item.id)}
                  className="btn-ghost btn-sm text-brand"
                  aria-label="Delete suggestion"
                >
                  <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
