import fs from "node:fs";
import path from "node:path";

function loadDotEnv(filePath) {
  if (!fs.existsSync(filePath)) return {};
  const out = {};
  for (const line of fs.readFileSync(filePath, "utf8").split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const eq = trimmed.indexOf("=");
    if (eq < 0) continue;
    out[trimmed.slice(0, eq).trim()] = trimmed
      .slice(eq + 1)
      .trim()
      .replace(/^["']|["']$/g, "");
  }
  return out;
}

const env = { ...loadDotEnv(path.resolve(".env")), ...process.env };
const url = (env.SUPABASE_PROJECT_URL || env.SUPABASE_URL || "").replace(/\/+$/, "");
const key = env.SUPABASE_PROJECT_API_KEY || env.SUPABASE_SERVICE_ROLE_KEY || "";

if (!url || !key) {
  console.error("Missing SUPABASE_PROJECT_URL or SUPABASE_PROJECT_API_KEY");
  process.exit(1);
}

const headers = {
  apikey: key,
  Authorization: `Bearer ${key}`,
  "Content-Type": "application/json",
};

const OPENING_TAKES = [
  {
    id: "opening_weapons",
    card_key: "weapons",
    text: "For 2 million years our weapons barely changed. One summer changed everything.",
    author_name: "Gaspard Dessy",
    author_handle: "GaspardBelgium",
    stance: "worried",
    data_checked: true,
    likes: 0,
    status: "published",
    hold_reason: null,
    featured_in_carousel: true,
  },
  {
    id: "opening_information",
    card_key: "information",
    text: "Population grew steadily, then stored knowledge went vertical. Scarcity moved from facts to attention.",
    author_name: "Gaspard Dessy",
    author_handle: "GaspardBelgium",
    stance: "optimistic",
    data_checked: false,
    likes: 0,
    status: "published",
    hold_reason: null,
    featured_in_carousel: true,
  },
  {
    id: "opening_reach",
    card_key: "reach",
    text: "For 2 million years our reach was a thrown stone. Now a human-made probe is 25 billion km out in interstellar space.",
    author_name: "Gaspard Dessy",
    author_handle: "GaspardBelgium",
    stance: "optimistic",
    data_checked: true,
    likes: 0,
    status: "published",
    hold_reason: null,
    featured_in_carousel: true,
  },
  {
    id: "opening_energy",
    card_key: "energy",
    text: "Your hour of work buys 80 million× more light than a stone-age campfire. Few charts show rising living standards this clearly.",
    author_name: "Gaspard Dessy",
    author_handle: "GaspardBelgium",
    stance: "optimistic",
    data_checked: true,
    likes: 0,
    status: "published",
    hold_reason: null,
    featured_in_carousel: true,
  },
  {
    id: "opening_great_acceleration",
    card_key: "great_acceleration",
    text: "Almost every material gain we take for granted arrived in the last 0.01% of human history.",
    author_name: "Gaspard Dessy",
    author_handle: "GaspardBelgium",
    stance: "contrarian",
    data_checked: true,
    likes: 0,
    status: "published",
    hold_reason: null,
    featured_in_carousel: false,
  },
  {
    id: "opening_livestock_people",
    card_key: "livestock_people",
    text: "Four farm animals for every human on Earth — the quietest revolution in how we reshape the biosphere.",
    author_name: "Gaspard Dessy",
    author_handle: "GaspardBelgium",
    stance: "worried",
    data_checked: false,
    likes: 0,
    status: "published",
    hold_reason: null,
    featured_in_carousel: false,
  },
  {
    id: "opening_speed",
    card_key: "speed",
    text: "We spent almost all of history at walking pace, then jumped 8,000× in a single century.",
    author_name: "Gaspard Dessy",
    author_handle: "GaspardBelgium",
    stance: "optimistic",
    data_checked: true,
    likes: 0,
    status: "published",
    hold_reason: null,
    featured_in_carousel: false,
  },
  {
    id: "opening_compute",
    card_key: "compute",
    text: "A dollar buys about 10²² times more computing than in 1890. No human tool has ever compounded this fast.",
    author_name: "Gaspard Dessy",
    author_handle: "GaspardBelgium",
    stance: "optimistic",
    data_checked: true,
    likes: 0,
    status: "published",
    hold_reason: null,
    featured_in_carousel: true,
  },
];

// 1. Clean up leftover QA test takes
const delRes = await fetch(
  `${url}/rest/v1/takes?author_name=ilike.*QA*`,
  { method: "DELETE", headers }
);
console.log("QA take cleanup HTTP:", delRes.status);

// 2. Idempotently upsert all 8 opening takes
const upsertRes = await fetch(`${url}/rest/v1/takes?on_conflict=id`, {
  method: "POST",
  headers: { ...headers, Prefer: "resolution=merge-duplicates,return=representation" },
  body: JSON.stringify(OPENING_TAKES),
});
if (!upsertRes.ok) {
  console.error("Failed to seed opening takes:", upsertRes.status, await upsertRes.text());
  process.exit(1);
}
const seeded = await upsertRes.json();
console.log(`Seeded ${seeded.length} opening takes successfully.`);

// 3. Upsert verified builtin compute_per_dollar trend
const CURRENT_YEAR = new Date().getFullYear();
const ybp = (yr) => Math.max(1, Number((CURRENT_YEAR - yr).toFixed(2)));
const computeRow = {
  id: "compute_per_dollar",
  name: "Compute per Dollar (FLOPS/$)",
  unit: "FLOPS per 2024 USD",
  short_unit: "FLOPS/$",
  description:
    "Floating-point operations per second purchasable per inflation-adjusted US dollar (Nordhaus & Epoch AI)",
  color: "#38BDF8",
  marker: "circle",
  is_custom: false,
  default_active: false,
  status: "approved",
  sources: [
    {
      title: "Nordhaus (2007) — Two Centuries of Productivity Growth in Computing",
      url: "https://www.nber.org/papers/w8359",
    },
    {
      title: "Epoch AI — Trends in GPU Price-Performance",
      url: "https://epoch.ai/blog/trends-in-gpu-price-performance",
    },
  ],
  points: [
    { yearsBeforePresent: ybp(1890), timeLabel: "1890", era: "Mechanical Era", milestone: "Hollerith Tabulator", value: 1e-12, note: "Early electromechanical punch-card machines used for the US Census." },
    { yearsBeforePresent: ybp(1944), timeLabel: "1944", era: "Electromechanical", milestone: "Harvard Mark I", value: 1e-8, note: "Early programmable automatic digital calculator." },
    { yearsBeforePresent: ybp(1946), timeLabel: "1946", era: "Vacuum Tubes", milestone: "ENIAC", value: 1e-4, note: "First general-purpose electronic digital computer." },
    { yearsBeforePresent: ybp(1964), timeLabel: "1964", era: "Mainframes", milestone: "CDC 6600", value: 0.37, note: "First commercial silicon-transistor supercomputer." },
    { yearsBeforePresent: ybp(1976), timeLabel: "1976", era: "Supercomputing", milestone: "Cray-1", value: 20, note: "Vector supercomputing breakthrough." },
    { yearsBeforePresent: ybp(1991), timeLabel: "1991", era: "Microprocessor Era", milestone: "Intel 80486DX", value: 2000, note: "Integrated floating-point math coprocessor on consumer chips." },
    { yearsBeforePresent: ybp(2000), timeLabel: "2000", era: "PC Revolution", milestone: "Pentium 4", value: 1e6, note: "Mainstream consumer computing reaches megaflops per dollar." },
    { yearsBeforePresent: ybp(2008), timeLabel: "2008", era: "GPU Era", milestone: "NVIDIA GTX 280", value: 3e8, note: "Massively parallel general-purpose GPU computing arrives." },
    { yearsBeforePresent: ybp(2017), timeLabel: "2017", era: "Deep Learning Era", milestone: "NVIDIA GTX 1080 Ti", value: 1.5e10, note: "Consumer GPUs fuel the modern deep-learning wave." },
    { yearsBeforePresent: 1, timeLabel: "Present", era: "AI Scaling Era", milestone: "NVIDIA RTX 4090 / AI Clusters", value: 8e10, note: "Roughly 10²²–10²³× more compute per dollar than 1890." },
  ],
};
const trendRes = await fetch(`${url}/rest/v1/trends?on_conflict=id`, {
  method: "POST",
  headers: { ...headers, Prefer: "resolution=merge-duplicates" },
  body: JSON.stringify(computeRow),
});
console.log("Compute trend upsert HTTP:", trendRes.status);
