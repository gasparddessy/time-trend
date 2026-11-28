import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";

const CHROME = "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const OUT_DIR = path.resolve("public/og");
fs.mkdirSync(OUT_DIR, { recursive: true });

const PRESETS = [
  {
    id: "speed",
    hookLine1: "For almost all of history we moved at walking pace.",
    hookLine2: "Today, 8,000× faster.",
    sub: "From 5 km/h walking to Apollo 10's 39,897 km/h return speed.",
    curves: [
      {
        label: "Max Human Speed ×8,000",
        color: "#A78BFA",
        d: "M 60 232 L 260 218 L 470 198 L 620 194 L 720 156 L 835 56 L 910 38 L 1030 38",
        badgeX: 785,
        badgeY: 54,
      },
    ],
    xLabels: ["2M ya", "40k ya", "5.5k ya", "1825", "1969", "Present"],
    highlightLabel: "1969",
  },
  {
    id: "livestock_people",
    hookLine1: "There are now 4 farm animals",
    hookLine2: "for every human on Earth.",
    sub: "36 billion domesticated farm animals vs. 8.2 billion people today.",
    curves: [
      {
        label: "Farm Animals (36B)",
        color: "#2DD4BF",
        d: "M 60 232 L 240 182 L 450 132 L 660 100 L 820 72 L 1030 34",
        badgeX: 795,
        badgeY: 48,
      },
      {
        label: "Global Population (8.2B)",
        color: "#34D399",
        d: "M 60 198 L 240 176 L 450 152 L 660 128 L 820 112 L 1030 88",
        badgeX: 795,
        badgeY: 112,
      },
    ],
    xLabels: ["10k ya", "3k ya", "1800", "1900", "1961", "Present"],
    highlightLabel: "1961",
  },
  {
    id: "weapons",
    hookLine1: "Weapons got 25× stronger in 2 million years.",
    hookLine2: "Then 3,000× in one summer.",
    sub: "1945: from the biggest conventional bomb to the atomic bomb in five months.",
    curves: [
      {
        label: "Weapon Power ×10¹⁵",
        color: "#38BDF8",
        d: "M 60 232 L 210 228 L 400 222 L 560 208 L 638 198 L 664 96 L 690 36 L 1030 34",
        badgeX: 810,
        badgeY: 48,
      },
      {
        label: "Global Population ×82k",
        color: "#34D399",
        d: "M 60 228 L 195 220 L 375 208 L 520 190 L 620 176 L 680 170 L 1030 156",
        badgeX: 810,
        badgeY: 174,
      },
    ],
    xLabels: ["2M ya", "100k ya", "10k ya", "1k ya", "1945", "Present"],
    highlightLabel: "1945",
  },
  {
    id: "reach",
    hookLine1: "From a 2-metre throw",
    hookLine2: "to 25 billion km away.",
    sub: "From surface vantage points to Voyager 1 in interstellar space.",
    curves: [
      {
        label: "Farthest Object ×10¹³",
        color: "#22D3EE",
        d: "M 60 232 L 320 218 L 560 196 L 690 158 L 775 94 L 885 52 L 1030 32",
        badgeX: 795,
        badgeY: 48,
      },
    ],
    xLabels: ["2M ya", "4.5k ya", "1783", "1944", "1974", "Present"],
    highlightLabel: "1974",
  },
  {
    id: "energy",
    hookLine1: "Your hour of work buys",
    hookLine2: "80 million× more light.",
    sub: "Artificial light became 80 million× cheaper per hour of labour since 40,000 years ago.",
    curves: [
      {
        label: "Light per Labor Hour ×80M",
        color: "#FACC15",
        d: "M 60 232 L 260 224 L 460 198 L 620 156 L 740 108 L 880 62 L 1030 32",
        badgeX: 775,
        badgeY: 46,
      },
      {
        label: "Primary Power ×2M",
        color: "#FBBF24",
        d: "M 60 234 L 260 218 L 460 196 L 620 176 L 740 162 L 880 142 L 1030 130",
        badgeX: 775,
        badgeY: 148,
      },
    ],
    xLabels: ["2M ya", "40k ya", "10k ya", "1800", "1950", "Present"],
    highlightLabel: "1950",
  },
  {
    id: "great_acceleration",
    hookLine1: "Almost everything here happened",
    hookLine2: "in the last 0.01% of history.",
    sub: "Since 1800, world GDP grew 145× while livestock reached 36 billion.",
    curves: [
      {
        label: "Global GDP ×145",
        color: "#FB7185",
        d: "M 60 218 L 240 196 L 480 162 L 690 112 L 880 62 L 1030 34",
        badgeX: 820,
        badgeY: 48,
      },
      {
        label: "Livestock (36B)",
        color: "#2DD4BF",
        d: "M 60 224 L 240 208 L 480 182 L 690 142 L 880 104 L 1030 78",
        badgeX: 820,
        badgeY: 96,
      },
      {
        label: "Primary Power (20 TW)",
        color: "#FBBF24",
        d: "M 60 230 L 240 218 L 480 196 L 690 168 L 880 144 L 1030 132",
        badgeX: 820,
        badgeY: 150,
      },
    ],
    xLabels: ["1800", "1850", "1900", "1950", "2000", "Present"],
    highlightLabel: "1950",
  },
  {
    id: "information",
    hookLine1: "Population grew. Knowledge exploded.",
    hookLine2: "",
    sub: "Stored information grew 21 orders of magnitude, far outpacing people.",
    curves: [
      {
        label: "Stored Info ×10²¹",
        color: "#818CF8",
        d: "M 60 234 L 220 205 L 430 164 L 620 120 L 760 72 L 900 46 L 1030 28",
        badgeX: 795,
        badgeY: 50,
      },
      {
        label: "Population ×82k",
        color: "#34D399",
        d: "M 60 232 L 220 222 L 430 206 L 620 190 L 760 182 L 900 176 L 1030 170",
        badgeX: 795,
        badgeY: 184,
      },
    ],
    xLabels: ["10k ya", "3k ya", "1k ya", "1455", "1986", "Present"],
    highlightLabel: "1986",
  },
];

function esc(s) {
  return s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

for (const preset of PRESETS) {
  const twoLines = Boolean(preset.hookLine2);
  const subY = twoLines ? 232 : 196;
  const chartY = twoLines ? 256 : 230;
  const xPositions = [60, 240, 420, 600, 790, 1030];

  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630" fill="none">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1200" y2="630" gradientUnits="userSpaceOnUse">
      <stop offset="0%" stop-color="#070C18" />
      <stop offset="55%" stop-color="#0B1326" />
      <stop offset="100%" stop-color="#0E172E" />
    </linearGradient>
    <linearGradient id="cliff" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0%" stop-color="#FB7185" stop-opacity="0.18" />
      <stop offset="100%" stop-color="#FB7185" stop-opacity="0.03" />
    </linearGradient>
    <filter id="glow" x="-20%" y="-20%" width="140%" height="140%">
      <feGaussianBlur stdDeviation="5" result="blur" />
      <feMerge><feMergeNode in="blur" /><feMergeNode in="SourceGraphic" /></feMerge>
    </filter>
  </defs>
  <rect width="1200" height="630" fill="url(#bg)" />
  <rect x="28" y="24" width="1144" height="582" rx="28" fill="#0F172A" stroke="#1E293B" stroke-width="2" />

  <g transform="translate(68, 56)">
    <rect width="42" height="42" rx="11" fill="#070C18" stroke="#334155" stroke-width="1.5" />
    <path d="M10 32H32M10 32V10" stroke="#475569" stroke-width="2" stroke-linecap="round" />
    <path d="M13 28C19 28 24 26 27 21C29.5 17 31 13 32 10" stroke="#38BDF8" stroke-width="3" stroke-linecap="round" />
    <circle cx="32" cy="10" r="3.2" fill="#38BDF8" />
    <text x="56" y="21" fill="#F8FAFC" font-family="Inter, -apple-system, sans-serif" font-size="21" font-weight="700">Humanity Curve</text>
    <text x="56" y="40" fill="#94A3B8" font-family="Inter, -apple-system, sans-serif" font-size="13.5" font-weight="500">hucurve.com · by @GaspardBelgium</text>
  </g>

  <text x="68" y="152" fill="#F8FAFC" font-family="Inter, -apple-system, sans-serif" font-size="38" font-weight="700" letter-spacing="-0.025em">${esc(preset.hookLine1)}</text>
  ${twoLines ? `<text x="68" y="196" fill="#F8FAFC" font-family="Inter, -apple-system, sans-serif" font-size="38" font-weight="700" letter-spacing="-0.025em">${esc(preset.hookLine2)}</text>` : ""}
  <text x="68" y="${subY}" fill="#94A3B8" font-family="Inter, -apple-system, sans-serif" font-size="20" font-weight="500">${esc(preset.sub)}</text>

  <g transform="translate(68, ${chartY})">
    <line x1="60" y1="30" x2="1030" y2="30" stroke="#1E293B" stroke-width="1.2" />
    <line x1="60" y1="100" x2="1030" y2="100" stroke="#1E293B" stroke-width="1.2" />
    <line x1="60" y1="170" x2="1030" y2="170" stroke="#1E293B" stroke-width="1.2" />
    <line x1="60" y1="240" x2="1030" y2="240" stroke="#334155" stroke-width="1.4" />
    <rect x="650" y="20" width="380" height="222" rx="10" fill="url(#cliff)" />
    <line x1="650" y1="20" x2="650" y2="242" stroke="#FB7185" stroke-width="1.6" stroke-dasharray="6,5" opacity="0.75" />
    <text x="840" y="12" text-anchor="middle" fill="#FB7185" font-family="Inter, -apple-system, sans-serif" font-size="13" font-weight="600">Last 100 Years</text>

    ${preset.curves
      .map(
        (c) => `
      <path d="${c.d}" stroke="${c.color}" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round" filter="url(#glow)" />
      <g transform="translate(${c.badgeX}, ${c.badgeY})">
        <rect width="235" height="32" rx="10" fill="#070C18" fill-opacity="0.92" stroke="${c.color}" stroke-width="1.5" />
        <circle cx="16" cy="16" r="4.5" fill="${c.color}" />
        <text x="28" y="21" fill="#F8FAFC" font-family="Inter, -apple-system, sans-serif" font-size="13" font-weight="600">${esc(c.label)}</text>
      </g>`
      )
      .join("")}

    ${preset.xLabels
      .map(
        (lbl, i) => `
      <text x="${xPositions[i]}" y="272" text-anchor="${i === 0 ? "start" : i === 5 ? "end" : "middle"}" fill="${i === 5 ? "#F8FAFC" : lbl === preset.highlightLabel ? "#FB7185" : "#64748B"}" font-family="JetBrains Mono, ui-monospace, monospace" font-size="13" font-weight="${i === 5 || lbl === preset.highlightLabel ? "600" : "400"}">${esc(lbl)}</text>`
      )
      .join("")}
  </g>
</svg>`;

  const svgPath = path.join(OUT_DIR, `${preset.id}.svg`);
  const pngPath = path.join(OUT_DIR, `${preset.id}.png`);
  fs.writeFileSync(svgPath, svg);
  execFileSync(
    CHROME,
    [
      "--headless=new",
      "--disable-gpu",
      "--user-data-dir=/tmp/chrome-og-presets",
      "--window-size=1200,630",
      "--hide-scrollbars",
      `--screenshot=${pngPath}`,
      `file://${svgPath}`,
    ],
    { stdio: "ignore" }
  );
  fs.unlinkSync(svgPath);
  console.log(`Generated ${pngPath}`);
}
