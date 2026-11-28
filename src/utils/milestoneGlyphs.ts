export type MilestoneGlyphId =
  | "spear"
  | "bow"
  | "musket"
  | "bomb"
  | "atom"
  | "rocket"
  | "horse"
  | "wheat"
  | "book"
  | "bulb"
  | "chip"
  | "flame";

/**
 * Maps built-in milestone labels to crisp minimal line glyphs for charts & Share Cards.
 */
export function inferMilestoneGlyph(milestone: string): MilestoneGlyphId | null {
  const m = (milestone || "").toLowerCase();
  if (/tsar|atomic|fat man|nuclear|fission/.test(m)) return "atom";
  if (/grand slam|wwii|bomb/.test(m)) return "bomb";
  if (/apollo|voyager|vostok|pioneer|luna|rocket|space|icbm|v-2/.test(m))
    return "rocket";
  if (/musket|firearm|rifle/.test(m)) return "musket";
  if (/bow|arrow/.test(m)) return "bow";
  if (/spear|hand-axe|club/.test(m)) return "spear";
  if (/horse/.test(m)) return "horse";
  if (/agricult|farm|neolithic|sheep|livestock/.test(m)) return "wheat";
  if (/gutenberg|printing|scroll|cuneiform|alexandria|librar/.test(m))
    return "book";
  if (/bulb|led|lamp|candle|light|fluorescent|kerosene/.test(m)) return "bulb";
  if (/fire|campfire/.test(m)) return "flame";
  if (/digital|cloud|zettabyte|internet|drive|ai|computer/.test(m))
    return "chip";
  return null;
}

/**
 * Draws a crisp minimal line glyph on Canvas 2D centered at (cx, cy) with size `s`.
 */
export function drawMilestoneGlyphCanvas(
  ctx: CanvasRenderingContext2D,
  glyph: MilestoneGlyphId,
  cx: number,
  cy: number,
  s: number,
  color: string
) {
  const r = s / 2;
  ctx.save();
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = Math.max(1.3, s * 0.12);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  switch (glyph) {
    case "atom": {
      ctx.beginPath();
      ctx.arc(cx, cy, r * 0.22, 0, Math.PI * 2);
      ctx.fill();
      for (const ang of [0, Math.PI / 3, -Math.PI / 3]) {
        ctx.save();
        ctx.translate(cx, cy);
        ctx.rotate(ang);
        ctx.beginPath();
        ctx.ellipse(0, 0, r * 0.9, r * 0.36, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.restore();
      }
      break;
    }
    case "bomb": {
      ctx.beginPath();
      ctx.arc(cx - r * 0.1, cy + r * 0.12, r * 0.56, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx + r * 0.3, cy - r * 0.3);
      ctx.lineTo(cx + r * 0.72, cy - r * 0.72);
      ctx.stroke();
      break;
    }
    case "rocket": {
      ctx.beginPath();
      ctx.moveTo(cx, cy - r * 0.85);
      ctx.lineTo(cx + r * 0.42, cy + r * 0.35);
      ctx.lineTo(cx, cy + r * 0.15);
      ctx.lineTo(cx - r * 0.42, cy + r * 0.35);
      ctx.closePath();
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx, cy + r * 0.42);
      ctx.lineTo(cx, cy + r * 0.82);
      ctx.stroke();
      break;
    }
    case "spear": {
      ctx.beginPath();
      ctx.moveTo(cx - r * 0.75, cy + r * 0.75);
      ctx.lineTo(cx + r * 0.72, cy - r * 0.72);
      ctx.moveTo(cx + r * 0.25, cy - r * 0.72);
      ctx.lineTo(cx + r * 0.72, cy - r * 0.72);
      ctx.lineTo(cx + r * 0.72, cy - r * 0.25);
      ctx.stroke();
      break;
    }
    case "bow": {
      ctx.beginPath();
      ctx.arc(cx - r * 0.2, cy, r * 0.72, -Math.PI * 0.42, Math.PI * 0.42);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx - r * 0.65, cy);
      ctx.lineTo(cx + r * 0.8, cy);
      ctx.stroke();
      break;
    }
    case "musket": {
      ctx.beginPath();
      ctx.moveTo(cx - r * 0.8, cy + r * 0.35);
      ctx.lineTo(cx - r * 0.2, cy);
      ctx.lineTo(cx + r * 0.8, cy - r * 0.25);
      ctx.stroke();
      break;
    }
    case "horse": {
      ctx.beginPath();
      ctx.moveTo(cx - r * 0.65, cy + r * 0.55);
      ctx.lineTo(cx - r * 0.5, cy - r * 0.1);
      ctx.lineTo(cx + r * 0.2, cy - r * 0.1);
      ctx.lineTo(cx + r * 0.55, cy - r * 0.65);
      ctx.lineTo(cx + r * 0.78, cy - r * 0.4);
      ctx.moveTo(cx + r * 0.2, cy - r * 0.1);
      ctx.lineTo(cx + r * 0.45, cy + r * 0.55);
      ctx.stroke();
      break;
    }
    case "wheat": {
      ctx.beginPath();
      ctx.moveTo(cx, cy + r * 0.8);
      ctx.lineTo(cx, cy - r * 0.75);
      ctx.moveTo(cx, cy + r * 0.2);
      ctx.lineTo(cx - r * 0.5, cy - r * 0.2);
      ctx.moveTo(cx, cy + r * 0.2);
      ctx.lineTo(cx + r * 0.5, cy - r * 0.2);
      ctx.moveTo(cx, cy - r * 0.25);
      ctx.lineTo(cx - r * 0.42, cy - r * 0.6);
      ctx.moveTo(cx, cy - r * 0.25);
      ctx.lineTo(cx + r * 0.42, cy - r * 0.6);
      ctx.stroke();
      break;
    }
    case "bulb": {
      ctx.beginPath();
      ctx.arc(cx, cy - r * 0.18, r * 0.5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(cx - r * 0.28, cy + r * 0.55);
      ctx.lineTo(cx + r * 0.28, cy + r * 0.55);
      ctx.moveTo(cx - r * 0.2, cy + r * 0.82);
      ctx.lineTo(cx + r * 0.2, cy + r * 0.82);
      ctx.stroke();
      break;
    }
    case "flame": {
      ctx.beginPath();
      ctx.moveTo(cx, cy - r * 0.82);
      ctx.quadraticCurveTo(cx + r * 0.75, cy, cx, cy + r * 0.8);
      ctx.quadraticCurveTo(cx - r * 0.75, cy, cx, cy - r * 0.82);
      ctx.stroke();
      break;
    }
    case "book": {
      ctx.beginPath();
      ctx.rect(cx - r * 0.68, cy - r * 0.55, r * 1.36, r * 1.1);
      ctx.moveTo(cx, cy - r * 0.55);
      ctx.lineTo(cx, cy + r * 0.55);
      ctx.stroke();
      break;
    }
    case "chip": {
      ctx.beginPath();
      ctx.rect(cx - r * 0.48, cy - r * 0.48, r * 0.96, r * 0.96);
      ctx.moveTo(cx - r * 0.82, cy);
      ctx.lineTo(cx - r * 0.48, cy);
      ctx.moveTo(cx + r * 0.48, cy);
      ctx.lineTo(cx + r * 0.82, cy);
      ctx.moveTo(cx, cy - r * 0.82);
      ctx.lineTo(cx, cy - r * 0.48);
      ctx.moveTo(cx, cy + r * 0.48);
      ctx.lineTo(cx, cy + r * 0.82);
      ctx.stroke();
      break;
    }
  }
  ctx.restore();
}
