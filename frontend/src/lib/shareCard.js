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
  const correct = results.correct_predictions || 0;
  const total = results.total_rounds || 10;
  const accuracy = results.accuracy || 0;
  const score = results.total_score || 0;
  const rating = results.rating || "Spectator";
  const player = results.player?.display_name || "Guest";

  ctx.fillStyle = "#060708";
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  const glow = ctx.createRadialGradient(1050, 80, 10, 1050, 80, 560);
  glow.addColorStop(0, "rgba(55,243,161,0.16)");
  glow.addColorStop(1, "rgba(55,243,161,0)");
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  const redGlow = ctx.createRadialGradient(80, 600, 10, 80, 600, 480);
  redGlow.addColorStop(0, "rgba(255,64,87,0.11)");
  redGlow.addColorStop(1, "rgba(255,64,87,0)");
  ctx.fillStyle = redGlow;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);

  ctx.strokeStyle = "rgba(255,255,255,0.055)";
  ctx.lineWidth = 1;
  for (let x = 0; x < WIDTH; x += 48) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, HEIGHT);
    ctx.stroke();
  }
  for (let y = 0; y < HEIGHT; y += 48) {
    ctx.beginPath();
    ctx.moveTo(0, y);
    ctx.lineTo(WIDTH, y);
    ctx.stroke();
  }

  ctx.strokeStyle = "rgba(55,243,161,0.45)";
  ctx.lineWidth = 2;
  ctx.strokeRect(28, 28, WIDTH - 56, HEIGHT - 56);

  ctx.fillStyle = "#37f3a1";
  ctx.fillRect(28, 28, 8, 86);

  ctx.fillStyle = "#f3f5f0";
  ctx.font = "700 26px Manrope, sans-serif";
  ctx.fillText("CLUTCH OR CHOKE?", 58, 70);
  ctx.fillStyle = "#8c959b";
  ctx.font = "500 13px 'JetBrains Mono', monospace";
  ctx.fillText("VCT INSTINCT  /  FINAL REPORT", 58, 96);

  ctx.textAlign = "right";
  ctx.fillStyle = "#8c959b";
  ctx.font = "500 12px 'JetBrains Mono', monospace";
  ctx.fillText(new Date().toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" }).toUpperCase(), WIDTH - 58, 70);
  ctx.fillStyle = "#37f3a1";
  ctx.font = "700 12px 'JetBrains Mono', monospace";
  ctx.fillText(mode.title?.toUpperCase() || "CLUTCH OR CHOKE?", WIDTH - 58, 96);
  ctx.textAlign = "left";

  ctx.fillStyle = "#8c959b";
  ctx.font = "500 13px 'JetBrains Mono', monospace";
  ctx.fillText("FINAL SCORE", 62, 180);

  ctx.fillStyle = "#f3f5f0";
  ctx.font = "400 150px Anton, Impact, sans-serif";
  ctx.fillText(String(score), 54, 312);

  ctx.fillStyle = "#37f3a1";
  ctx.font = "500 14px 'JetBrains Mono', monospace";
  ctx.fillText("POINTS", 62, 344);

  ctx.fillStyle = "rgba(55,243,161,0.16)";
  ctx.fillRect(62, 368, 560, 2);
  ctx.fillStyle = "#37f3a1";
  ctx.fillRect(62, 368, Math.max(8, 560 * (correct / Math.max(1, total))), 2);

  ctx.fillStyle = "#f3f5f0";
  ctx.font = "400 44px Anton, Impact, sans-serif";
  ctx.fillText(rating.toUpperCase(), 62, 430);

  ctx.fillStyle = "#8c959b";
  ctx.font = "500 12px 'JetBrains Mono', monospace";
  ctx.fillText(`${player.toUpperCase()}  ·  ${correct} OF ${total} CALLS CORRECT  ·  ${accuracy}% ACCURACY`, 62, 462);

  const stats = [
    { label: "CORRECT", value: `${correct}/${total}`, color: "#37f3a1" },
    { label: "ACCURACY", value: `${accuracy}%`, color: "#ffd84d" },
    { label: "BEST STREAK", value: String(results.best_streak || 0), color: "#69d9ff" },
    { label: "PERFECT BONUS", value: results.score_breakdown?.perfect_bonus ? `+${results.score_breakdown.perfect_bonus}` : "+0", color: "#ff4057" },
  ];

  const startX = 700;
  const boxW = 205;
  const gap = 14;
  stats.forEach((stat, index) => {
    const x = startX + (index % 2) * (boxW + gap);
    const y = 170 + Math.floor(index / 2) * 130;
    ctx.fillStyle = "rgba(255,255,255,0.028)";
    roundRect(ctx, x, y, boxW, 112, 4);
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.10)";
    ctx.lineWidth = 1;
    roundRect(ctx, x, y, boxW, 112, 4);
    ctx.stroke();
    ctx.fillStyle = "rgba(255,255,255,0.38)";
    ctx.font = "500 11px 'JetBrains Mono', monospace";
    ctx.fillText(stat.label, x + 18, y + 30);
    ctx.fillStyle = stat.color;
    ctx.font = "400 43px Anton, Impact, sans-serif";
    ctx.fillText(stat.value, x + 18, y + 82);
  });

  ctx.fillStyle = "rgba(255,255,255,0.035)";
  roundRect(ctx, 700, 430, boxW * 2 + gap, 105, 4);
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.09)";
  roundRect(ctx, 700, 430, boxW * 2 + gap, 105, 4);
  ctx.stroke();
  ctx.fillStyle = "#8c959b";
  ctx.font = "500 11px 'JetBrains Mono', monospace";
  ctx.fillText("CALL", 720, 462);
  ctx.fillStyle = "#f3f5f0";
  ctx.font = "500 20px Manrope, sans-serif";
  ctx.fillText(rating, 720, 500);

  ctx.fillStyle = "#ff4057";
  ctx.fillRect(0, HEIGHT - 18, WIDTH / 2, 18);
  ctx.fillStyle = "#37f3a1";
  ctx.fillRect(WIDTH / 2, HEIGHT - 18, WIDTH / 2, 18);

  ctx.fillStyle = "rgba(255,255,255,0.30)";
  ctx.font = "500 10px 'JetBrains Mono', monospace";
  ctx.fillText("UNOFFICIAL FAN PROJECT  /  DEMO FOOTAGE", 62, HEIGHT - 38);
  ctx.textAlign = "right";
  ctx.fillText(window.location.host.toUpperCase(), WIDTH - 62, HEIGHT - 38);

  return new Promise((resolve) => canvas.toBlob(resolve, "image/png"));
}

export async function downloadResultCard(results) {
  const blob = await createResultCard(results);
  if (!blob) return false;
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = `clutch-or-choke-${results.total_score || 0}-points.png`;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return true;
}

export function resultShareText(results) {
  const total = results.total_rounds || 10;
  return `I called ${results.correct_predictions}/${total} correctly in CLUTCH OR CHOKE? — ${results.total_score} points, rated "${results.rating}". Think you know how the round ends?`;
}
