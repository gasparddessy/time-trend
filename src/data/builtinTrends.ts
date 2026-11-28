import type { MarkerShape, TimeWindowOption, Trend } from "../types/trend";

export const STORAGE_KEY = "logscale_custom_trends_v1";
export const BUILTIN_OVERRIDES_KEY = "logscale_builtin_overrides_v1";
export const MAX_YBP = 2_000_000;
export const LOG_MAX_YBP = Math.log10(MAX_YBP);

const CURRENT_YEAR = new Date().getFullYear();

/** Convert a modern calendar year (e.g. 1945, 1945.6) to years before present (>= 1). */
export function yearsSinceYear(calendarYear: number): number {
  return Math.max(1, Number((CURRENT_YEAR - calendarYear).toFixed(2)));
}

export const TIME_WINDOWS: readonly TimeWindowOption[] = [
  { id: "full", label: "2M ya → Present", shortLabel: "2M ya", maxYbp: MAX_YBP },
  { id: "holocene", label: "10k ya → Present", shortLabel: "10k ya", maxYbp: 10_000 },
  { id: "modern", label: "1800 → Present", shortLabel: "1800+", maxYbp: yearsSinceYear(1800) },
  { id: "century", label: "1900 → Present", shortLabel: "1900+", maxYbp: yearsSinceYear(1900) },
];

export function getTimeWindow(id: string): TimeWindowOption {
  return TIME_WINDOWS.find((w) => w.id === id) ?? TIME_WINDOWS[0];
}

export const COLOR_PALETTE: readonly string[] = [
  "#e11d48", // Rose
  "#0891b2", // Cyan
  "#ea580c", // Orange
  "#4f46e5", // Indigo
  "#0d9488", // Teal
  "#c026d3", // Fuchsia
  "#65a30d", // Lime
  "#be123c", // Crimson
];

export const MARKER_SHAPES: readonly MarkerShape[] = [
  "circle",
  "diamond",
  "triangle",
  "square",
];

export const STARTER_PROMPTS: ReadonlyArray<{ label: string; prompt: string }> = [
  { label: "+ Computing Power (FLOPS)", prompt: "Add Computing Power (FLOPS)" },
  { label: "+ Energy per Capita (Watts)", prompt: "Add Energy Consumption per Capita (Watts)" },
  { label: "+ Tallest Structure (m)", prompt: "Add Tallest Human Structure (Meters)" },
  { label: "+ Info Transmission (bps)", prompt: "Add Information Transmission Speed (bps)" },
];

export const BUILTIN_TRENDS: readonly Trend[] = [
  {
    id: "weapon_power",
    name: "Weapon Power",
    unit: "Joules",
    shortUnit: "J",
    description: "Peak single-use kinetic, chemical, or nuclear energy release",
    color: "#2563eb",
    marker: "circle",
    isCustom: false,
    active: true,
    points: [
      { yearsBeforePresent: 2000000, timeLabel: "2M ya", era: "Early Homo", milestone: "Hand-axe / Club", value: 100, note: "Muscle-limited percussors; early hominins remain regular prey." },
      { yearsBeforePresent: 1000000, timeLabel: "1M ya", era: "Homo erectus", milestone: "Acheulean Hand-axe", value: 120, note: "Improved stone geometry and early fire use." },
      { yearsBeforePresent: 300000, timeLabel: "300k ya", era: "Early H. sapiens", milestone: "Thrown Wooden Spear", value: 150, note: "First reliable standoff lethality; fire-defended camps." },
      { yearsBeforePresent: 40000, timeLabel: "40k ya", era: "Upper Paleolithic", milestone: "Bow & Arrow", value: 100, note: "Elastic energy trades raw impact Joules for long-range precision." },
      { yearsBeforePresent: 7000, timeLabel: "7k ya", era: "Neolithic", milestone: "Neolithic Bow", value: 120, note: "Fortified agricultural settlements drive predators away." },
      { yearsBeforePresent: 3000, timeLabel: "3k ya", era: "Bronze / Iron Age", milestone: "Composite Bow / Iron", value: 250, note: "Laminated limbs and metallurgy increase penetration." },
      { yearsBeforePresent: 300, timeLabel: "300 ya", era: "Early Modern", milestone: "Black Powder Musket", value: 2500, note: "Chemical propellant replaces muscle power." },
      { yearsBeforePresent: 100, timeLabel: "100 ya", era: "Industrial Era", milestone: "Modern Rifled Firearm", value: 3500, note: "Smokeless powder and supersonic projectiles." },
      { yearsBeforePresent: yearsSinceYear(1945.2), timeLabel: "Mar 1945", era: "WWII Conventional", milestone: "Grand Slam Bomb", value: 2.76e10, note: "Physical ceiling of conventional chemical high explosives." },
      { yearsBeforePresent: yearsSinceYear(1945.6), timeLabel: "Aug 1945", era: "Atomic Age", milestone: "Fat Man Atomic Bomb", value: 8.8e13, note: "Nuclear fission shatters chemical bond limits (+3.5 OoM overnight)." },
      { yearsBeforePresent: yearsSinceYear(1961), timeLabel: "1961", era: "Thermonuclear Peak", milestone: "Tsar Bomba (50 Mt)", value: 2.1e17, note: "Peak single-device thermonuclear fusion yield ever tested." },
      { yearsBeforePresent: 1, timeLabel: "Present", era: "Modern Era", milestone: "Strategic Nuclear Ceiling", value: 2.1e17, note: "Single-weapon energy exceeds biological survival bounds." },
    ],
  },
  {
    id: "global_population",
    name: "Global Population",
    unit: "People",
    shortUnit: "people",
    description: "Estimated total global human population across eras",
    color: "#16a34a",
    marker: "diamond",
    isCustom: false,
    active: true,
    points: [
      { yearsBeforePresent: 2000000, timeLabel: "2M ya", era: "Early Homo", milestone: "Small Foraging Bands", value: 100000, note: "Scattered African populations under heavy predation." },
      { yearsBeforePresent: 1000000, timeLabel: "1M ya", era: "Homo erectus", milestone: "Out-of-Africa Dispersal", value: 500000, note: "Range expands across Eurasia." },
      { yearsBeforePresent: 300000, timeLabel: "300k ya", era: "Early H. sapiens", milestone: "Fire-Defended Bands", value: 500000, note: "Nighttime survival secured; brain volume peaks." },
      { yearsBeforePresent: 40000, timeLabel: "40k ya", era: "Upper Paleolithic", milestone: "Global Hunter-Gatherers", value: 1500000, note: "Human density surpasses large carnivore carrying capacity." },
      { yearsBeforePresent: 7000, timeLabel: "7k ya", era: "Neolithic", milestone: "Agricultural Villages", value: 15000000, note: "Farming unlocks 10× population density surge." },
      { yearsBeforePresent: 3000, timeLabel: "3k ya", era: "Bronze / Iron Age", milestone: "Early Empires & Cities", value: 75000000, note: "Organized agriculture and urban trade networks." },
      { yearsBeforePresent: 300, timeLabel: "300 ya", era: "Early Modern", milestone: "Pre-Industrial Expansion", value: 600000000, note: "Global maritime trade and Columbian crop exchange." },
      { yearsBeforePresent: 100, timeLabel: "100 ya", era: "Industrial Era", milestone: "2 Billion Milestone", value: 2000000000, note: "Haber-Bosch fertilizer and sanitation accelerate growth." },
      { yearsBeforePresent: yearsSinceYear(1945.2), timeLabel: "Mar 1945", era: "WWII Era", milestone: "Mid-20th Century", value: 2350000000, note: "Antibiotics begin transforming global life expectancy." },
      { yearsBeforePresent: yearsSinceYear(1945.6), timeLabel: "Aug 1945", era: "Atomic Age", milestone: "Post-War Baby Boom", value: 2350000000, note: "Rapid global demographic expansion begins." },
      { yearsBeforePresent: yearsSinceYear(1961), timeLabel: "1961", era: "Space Age", milestone: "3 Billion Milestone", value: 3070000000, note: "Green Revolution boosts global food supply." },
      { yearsBeforePresent: 1, timeLabel: "Present", era: "Modern Era", milestone: "8.2 Billion Humans", value: 8200000000, note: "+4.9 orders of magnitude above 2M ya baseline." },
    ],
  },
  {
    id: "travel_speed",
    name: "Max Human Travel Speed",
    unit: "km/h",
    shortUnit: "km/h",
    description: "Fastest sustained speed achieved by a living human",
    color: "#9333ea",
    marker: "triangle",
    isCustom: false,
    active: false,
    points: [
      { yearsBeforePresent: 2000000, timeLabel: "2M ya", era: "Early Homo", milestone: "Bipedal Walking", value: 5, note: "Endurance walking across African savannas." },
      { yearsBeforePresent: 40000, timeLabel: "40k ya", era: "Upper Paleolithic", milestone: "Sprinting / Early Raft", value: 15, note: "Human foot speed and coastal watercraft." },
      { yearsBeforePresent: 5500, timeLabel: "5.5k ya", era: "Eneolithic", milestone: "Domesticated Horse", value: 45, note: "First biological speed multiplier; held the record for ~5,300 years." },
      { yearsBeforePresent: yearsSinceYear(1825), timeLabel: "1825", era: "Industrial Rev.", milestone: "Early Steam Locomotive", value: 48, note: "Mechanical propulsion surpasses horse galloping speed." },
      { yearsBeforePresent: yearsSinceYear(1926), timeLabel: "1926", era: "Interwar Era", milestone: "Propeller Aircraft / Race Car", value: 200, note: "Internal combustion engines unlock sustained high-speed flight." },
      { yearsBeforePresent: yearsSinceYear(1961), timeLabel: "1961", era: "Space Age", milestone: "Vostok 1 Orbital Spacecraft", value: 28000, note: "Yuri Gagarin reaches orbital velocity." },
      { yearsBeforePresent: yearsSinceYear(1969), timeLabel: "1969", era: "Apollo Era", milestone: "Apollo 10 Return Speed", value: 39897, note: "Fastest speed ever traveled by humans during lunar reentry." },
      { yearsBeforePresent: 1, timeLabel: "Present", era: "Modern Era", milestone: "Crewed Spacecraft Ceiling", value: 39897, note: "Apollo 10 record remains unbroken (+3.9 OoM vs. walking)." },
    ],
  },
  {
    id: "weapon_range",
    name: "Weapon Lethal Range",
    unit: "Meters",
    shortUnit: "m",
    description: "Maximum effective standoff distance of human weaponry",
    color: "#d97706",
    marker: "square",
    isCustom: false,
    active: false,
    points: [
      { yearsBeforePresent: 2000000, timeLabel: "2M ya", era: "Early Homo", milestone: "Hand-axe / Club", value: 2, note: "Close-quarters melee reach." },
      { yearsBeforePresent: 300000, timeLabel: "300k ya", era: "Early H. sapiens", milestone: "Thrown Spear", value: 10, note: "First reliable distance hunting outside predator claw range." },
      { yearsBeforePresent: 40000, timeLabel: "40k ya", era: "Upper Paleolithic", milestone: "Bow & Arrow", value: 40, note: "Accurate standoff hunting against fast prey." },
      { yearsBeforePresent: 3000, timeLabel: "3k ya", era: "Bronze / Iron Age", milestone: "Composite Bow", value: 125, note: "High draw weight extends battlefield range." },
      { yearsBeforePresent: 300, timeLabel: "300 ya", era: "Early Modern", milestone: "Smoothbore Musket", value: 100, note: "Slightly shorter accurate range than composite bows, higher kinetic impact." },
      { yearsBeforePresent: 100, timeLabel: "100 ya", era: "Industrial Era", milestone: "Rifled Firearm", value: 1000, note: "Rifled barrels and spitzer bullets push lethal range to 1 km." },
      { yearsBeforePresent: yearsSinceYear(1945), timeLabel: "1945", era: "WWII Rocketry", milestone: "V-2 Ballistic Rocket", value: 300000, note: "First long-range guided ballistic missile (300 km)." },
      { yearsBeforePresent: yearsSinceYear(1961), timeLabel: "1961", era: "Cold War", milestone: "Early ICBM", value: 12000000, note: "Intercontinental reach across hemispheres (12,000 km)." },
      { yearsBeforePresent: 1, timeLabel: "Present", era: "Modern Era", milestone: "Global ICBM Range", value: 16000000, note: "Planetary-scale delivery (~16,000 km; +6.9 OoM vs. melee)." },
    ],
  },
];

export function cloneBuiltinTrends(): Trend[] {
  return BUILTIN_TRENDS.map((t) => ({
    ...t,
    points: t.points.map((pt) => ({ ...pt })),
  }));
}
