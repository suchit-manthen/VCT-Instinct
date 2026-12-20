const WIDTH = 1200;
const HEIGHT = 630;

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

export async function createResultCard(results) {
  if (document.fonts?.ready) {
    try {
      await document.fonts.ready;
    } catch {
      /* fall back to system fonts */
    }
  }
  const canvas = document.createElement("canvas");
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const ctx = canvas.getContext("2d");

  const mode = results.mode || {};
  const rounds = results.rounds || [];
  const correct = results.correct_predictions || 0;
  const total = results.total_rounds || rounds.length || 5;
  const accuracy = Math.round(results.accuracy || 0);
  const score = results.total_score || 0;
  const rating = results.rating || "Spectator";
  const player = results.player?.display_name || "Guest";

  // Broadcast Desk canvas (#0F1923) + Stage Void header/footer bars (#0B131B)
  ctx.fillStyle = "#0F1923";
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  ctx.fillStyle = "#0B131B";
  ctx.fillRect(0, 0, WIDTH, 92);
  ctx.fillRect(0, HEIGHT - 58, WIDTH, 58);

  // Crisp hairline dividers
  ctx.fillStyle = "#2A3B4C";
  ctx.fillRect(0, 92, WIDTH, 1);
  ctx.fillRect(0, HEIGHT - 58, WIDTH, 1);

  // Top crimson bar accent
  ctx.fillStyle = "#FF4655";
  ctx.fillRect(0, 0, WIDTH, 4);

  // Brand lockup (left header)
  ctx.fillStyle = "#FF4655";
  ctx.font = "400 28px Anton, Impact, sans-serif";
  ctx.fillText("VCT", 56, 56);
  ctx.fillStyle = "#ECE8E1";
  ctx.fillText("INSTINCT", 104, 56);
  ctx.fillStyle = "#9BA8B5";
  ctx.font = "600 14px Manrope, sans-serif";
  const modeLabel =
    results.session_type === "daily"
      ? `Daily Challenge · ${mode.title || "Clutch or Choke?"}`
      : mode.title || "Clutch or Choke?";
  ctx.fillText(`·  ${modeLabel}`, 226, 55);

  // Date & player (right header)
  ctx.textAlign = "right";
  ctx.fillStyle = "#ECE8E1";
  ctx.font = "700 15px Manrope, sans-serif";
  ctx.fillText(player, WIDTH - 56, 46);
  ctx.fillStyle = "#9BA8B5";
  ctx.font = "600 12px Manrope, sans-serif";
  ctx.fillText(
    new Date().toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }).toUpperCase(),
    WIDTH - 56,
    68,
  );
  ctx.textAlign = "left";

  // Left hero score block
  ctx.fillStyle = "#9BA8B5";
  ctx.font = "700 13px Manrope, sans-serif";
  ctx.fillText("FINAL SCORE", 56, 152);

  ctx.fillStyle = "#ECE8E1";
  ctx.font = "400 148px Anton, Impact, sans-serif";
  ctx.fillText(String(score), 50, 290);

  ctx.fillStyle = "#FF4655";
  ctx.font = "700 15px Manrope, sans-serif";
  ctx.fillText("POINTS", 56, 322);

  // Rating title
  ctx.fillStyle = "#ECE8E1";
  ctx.font = "400 44px Anton, Impact, sans-serif";
  ctx.fillText(rating.toUpperCase(), 56, 392);

  ctx.fillStyle = "#9BA8B5";
  ctx.font = "600 16px Manrope, sans-serif";
  ctx.fillText(`${correct} of ${total} rounds called  ·  ${accuracy}% accuracy`, 56, 424);

  // 5-round spoiler-free Hit/Miss grid (bottom-left)
  ctx.fillStyle = "#9BA8B5";
  ctx.font = "700 12px Manrope, sans-serif";
  ctx.fillText("ROUND-BY-ROUND CALLS", 56, 470);

  const count = Math.max(1, Math.min(total, rounds.length || total));
  const tileGap = 10;
  const maxStripW = 540;
  const tileW = Math.min(96, Math.floor((maxStripW - tileGap * (count - 1)) / count));
  for (let i = 0; i < count; i += 1) {
    const r = rounds[i];
    const hit = r ? Boolean(r.prediction?.is_correct) : i < correct;
    const x = 56 + i * (tileW + tileGap);
    const y = 486;
    ctx.fillStyle = hit ? "rgba(16, 217, 160, 0.16)" : "rgba(255, 70, 85, 0.16)";
    roundRect(ctx, x, y, tileW, 52, 4);
    ctx.fill();
    ctx.strokeStyle = hit ? "#10D9A0" : "#FF4655";
    ctx.lineWidth = 1.5;
    roundRect(ctx, x, y, tileW, 52, 4);
    ctx.stroke();

    ctx.fillStyle = hit ? "#10D9A0" : "#FF4655";
    ctx.font = "700 15px 'JetBrains Mono', monospace";
    ctx.textAlign = "center";
    ctx.fillText(`R${i + 1}`, x + tileW / 2, y + 23);
    ctx.font = "700 12px Manrope, sans-serif";
    ctx.fillText(hit ? "HIT" : "MISS", x + tileW / 2, y + 42);
  }
  ctx.textAlign = "left";

  // Right 2x2 stat grid + Clutch vs Choke split card
  const clutchRounds = rounds.filter(
    (r) => (r.reveal?.correct_answer || r.prediction?.correct_answer) === "positive",
  );
  const chokeRounds = rounds.filter(
    (r) => (r.reveal?.correct_answer || r.prediction?.correct_answer) === "negative",
  );
  const clutchHits = clutchRounds.filter((r) => r.prediction?.is_correct).length;
  const chokeHits = chokeRounds.filter((r) => r.prediction?.is_correct).length;

  const stats = [
    { label: "CORRECT", value: `${correct}/${total}`, color: "#10D9A0" },
    { label: "ACCURACY", value: `${accuracy}%`, color: "#F2C94C" },
    { label: "BEST STREAK", value: String(results.best_streak || 0), color: "#ECE8E1" },
    {
      label: "PERFECT BONUS",
      value: results.score_breakdown?.perfect_bonus ? `+${results.score_breakdown.perfect_bonus}` : "+0",
      color: "#FF4655",
    },
  ];

  const startX = 670;
  const boxW = 228;
  const gap = 16;
  stats.forEach((stat, index) => {
    const x = startX + (index % 2) * (boxW + gap);
    const y = 148 + Math.floor(index / 2) * 128;
    ctx.fillStyle = "#152230";
    roundRect(ctx, x, y, boxW, 112, 4);
    ctx.fill();
    ctx.strokeStyle = "#2A3B4C";
    ctx.lineWidth = 1;
    roundRect(ctx, x, y, boxW, 112, 4);
    ctx.stroke();
    ctx.fillStyle = "#9BA8B5";
    ctx.font = "700 12px Manrope, sans-serif";
    ctx.fillText(stat.label, x + 20, y + 32);
    ctx.fillStyle = stat.color;
    ctx.font = "400 44px Anton, Impact, sans-serif";
    ctx.fillText(stat.value, x + 20, y + 86);
  });

  // Clutch vs Choke breakdown box
  const splitY = 408;
  const splitW = boxW * 2 + gap;
  ctx.fillStyle = "#152230";
  roundRect(ctx, startX, splitY, splitW, 130, 4);
  ctx.fill();
  ctx.strokeStyle = "#2A3B4C";
  ctx.lineWidth = 1;
  roundRect(ctx, startX, splitY, splitW, 130, 4);
  ctx.stroke();

  ctx.fillStyle = "#9BA8B5";
  ctx.font = "700 12px Manrope, sans-serif";
  ctx.fillText("OUTCOME READS", startX + 20, splitY + 32);

  // Clutch row
  ctx.fillStyle = "#10D9A0";
  ctx.font = "700 15px Manrope, sans-serif";
  ctx.fillText("CLUTCH ROUNDS", startX + 20, splitY + 72);
  ctx.fillStyle = "#ECE8E1";
  ctx.font = "700 20px 'JetBrains Mono', monospace";
  ctx.textAlign = "right";
  ctx.fillText(
    clutchRounds.length ? `${clutchHits}/${clutchRounds.length}` : "—",
    startX + splitW - 20,
    splitY + 72,
  );

  // Choke row
  ctx.textAlign = "left";
  ctx.fillStyle = "#FF4655";
  ctx.font = "700 15px Manrope, sans-serif";
  ctx.fillText("CHOKE ROUNDS", startX + 20, splitY + 108);
  ctx.fillStyle = "#ECE8E1";
  ctx.font = "700 20px 'JetBrains Mono', monospace";
  ctx.textAlign = "right";
  ctx.fillText(
    chokeRounds.length ? `${chokeHits}/${chokeRounds.length}` : "—",
    startX + splitW - 20,
    splitY + 108,
  );
  ctx.textAlign = "left";

  // Footer strip (authentic fan disclaimer + site URL)
  ctx.fillStyle = "#9BA8B5";
  ctx.font = "500 13px Manrope, sans-serif";
  ctx.fillText("VCT Instinct · Real VCT 1v2–1v5 rounds", 56, HEIGHT - 23);
  ctx.textAlign = "right";
  ctx.fillStyle = "#ECE8E1";
  ctx.font = "600 13px 'JetBrains Mono', monospace";
  ctx.fillText(window.location.host, WIDTH - 56, HEIGHT - 23);
  ctx.textAlign = "left";

  return new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
}

export async function downloadResultCard(results) {
  const blob = await createResultCard(results);
  if (!blob) return false;
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `vct-instinct-${results.total_score || 0}-points.png`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
}

export function resultShareText(results) {
  const rounds = results.rounds || [];
  const total = results.total_rounds || rounds.length || 5;
  const grid = rounds.length
    ? rounds.map((r) => (r.prediction?.is_correct ? "🟩" : "🟥")).join("")
    : `${"🟩".repeat(results.correct_predictions || 0)}${"🟥".repeat(
        Math.max(0, total - (results.correct_predictions || 0)),
      )}`;
  const url = typeof window !== "undefined" ? window.location.origin : "";
  const title =
    results.session_type === "daily"
      ? "VCT Instinct — Daily Challenge"
      : "VCT Instinct — Clutch or Choke?";
  return `${title}\n${grid}  ${results.correct_predictions}/${total} (${results.total_score} pts · ${results.rating})\n${url}`.trim();
}
