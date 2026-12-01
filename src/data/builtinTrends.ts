import type { MarkerShape, TimeWindowOption, Trend } from "../types/trend";

export const STORAGE_KEY = "logscale_custom_trends_v1";
export const BUILTIN_OVERRIDES_KEY = "logscale_builtin_overrides_v1";
export const MAX_YBP = 2_000_000;
export const LOG_MAX_YBP = Math.log10(MAX_YBP);

const CURRENT_YEAR = new Date().getFullYear();
const CURRENT_MONTH = new Date().getMonth() + 1;
const PRESENT_FRAC_YEAR = CURRENT_YEAR + (CURRENT_MONTH - 1) / 12;

/** Convert a modern calendar year (e.g. 1945, 1945.6) to years before present (>= 1). */
export function yearsSinceYear(calendarYear: number): number {
  return Math.max(1, Number((CURRENT_YEAR - calendarYear).toFixed(2)));
}

/**
 * Sub-year precision converter anchored at ybp = 1.0 for the current month so
 * short AI-era curves (e.g. Feb 2025 -> Nov 2026) keep strictly ordered ybp >= 1.0
 * and work cleanly on both linear monthly axes and log axes.
 */
export function yearsBeforePresentPrecise(year: number, month: number = 12): number {
  const clampedMonth = Math.max(1, Math.min(12, month));
  const ptFrac = year + (clampedMonth - 1) / 12;
  return Math.max(1, Number((1 + Math.max(0, PRESENT_FRAC_YEAR - ptFrac)).toFixed(3)));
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
  "#38BDF8", // Luminous Cyan
  "#34D399", // Luminous Emerald
  "#FBBF24", // Solar Amber
  "#F472B6", // Rose Pink
  "#A78BFA", // Electric Violet
  "#2DD4BF", // Bright Teal
  "#FB923C", // Warm Tangerine
  "#FB7185", // Luminous Coral
];

/**
 * Maps legacy light-mode hex colors (e.g. already stored in Supabase rows)
 * onto high-contrast luminous hues verified >= 4.5:1 on Deep Time Dark (#0F172A).
 */
const LEGACY_TO_LUMINOUS: Record<string, string> = {
  "#2563eb": "#38BDF8",
  "#16a34a": "#34D399",
  "#9333ea": "#A78BFA",
  "#d97706": "#FB923C",
  "#059669": "#2DD4BF",
  "#4f46e5": "#818CF8",
  "#ea580c": "#A78BFA",
  "#ca8a04": "#FACC15",
  "#0891b2": "#22D3EE",
  "#be123c": "#FB7185",
  "#e11d48": "#FB7185",
  "#0d9488": "#2DD4BF",
  "#c026d3": "#E879F9",
  "#65a30d": "#A3E635",
};

export function resolveLuminousColor(rawColor: string): string {
  const key = (rawColor || "").trim().toLowerCase();
  return LEGACY_TO_LUMINOUS[key] ?? rawColor ?? "#38BDF8";
}

export const MARKER_SHAPES: readonly MarkerShape[] = [
  "circle",
  "diamond",
  "triangle",
  "square",
];

export const STARTER_PROMPTS: ReadonlyArray<{ label: string; prompt: string }> = [
  { label: "+ Computing Power (FLOPS)", prompt: "Add Computing Power (FLOPS)" },
  { label: "+ Battery Energy Density (Wh/kg)", prompt: "Add Battery Energy Density (Wh/kg)" },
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
    color: "#38BDF8",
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
    color: "#34D399",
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
    color: "#A78BFA",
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
    color: "#FB923C",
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
  {
    id: "livestock_population",
    name: "Global Livestock Population",
    unit: "Animals",
    shortUnit: "animals",
    description: "Total domesticated farm animals (chickens, cattle, pigs, sheep, goats)",
    color: "#2DD4BF",
    marker: "circle",
    isCustom: false,
    active: false,
    points: [
      { yearsBeforePresent: 11000, timeLabel: "11k ya", era: "Neolithic Dawn", milestone: "Early Sheep & Goat Herds", value: 10000, note: "First sustained domestication in the Fertile Crescent." },
      { yearsBeforePresent: 7000, timeLabel: "7k ya", era: "Agricultural Spread", milestone: "Cattle & Pig Domestication", value: 5000000, note: "Mixed crop-livestock farming spreads across Eurasia and Africa." },
      { yearsBeforePresent: 3000, timeLabel: "3k ya", era: "Bronze / Iron Age", milestone: "Pastoral Empires & Draft Herds", value: 150000000, note: "Oxen, horses, and sheep underpin agrarian civilizations." },
      { yearsBeforePresent: 2000, timeLabel: "1 CE", era: "Classical Antiquity", milestone: "Eurasian Agrarian Herds", value: 400000000, note: "Livestock scale alongside Roman, Han, and Indian populations." },
      { yearsBeforePresent: yearsSinceYear(1800), timeLabel: "1800", era: "Pre-Industrial", milestone: "Global Agrarian Livestock", value: 1500000000, note: "Columbian exchange populates the Americas with Old World herds." },
      { yearsBeforePresent: yearsSinceYear(1900), timeLabel: "1900", era: "Early Industrial", milestone: "Refrigerated Ranching", value: 3000000000, note: "Railroads and cold-chain shipping expand global meat production." },
      { yearsBeforePresent: yearsSinceYear(1961), timeLabel: "1961", era: "Post-War Era", milestone: "FAO Baseline & Intensive Poultry", value: 7300000000, note: "Selective breeding and feed crops trigger rapid herd growth." },
      { yearsBeforePresent: yearsSinceYear(1990), timeLabel: "1990", era: "Industrial Farming", milestone: "Global Poultry & Swine Boom", value: 15500000000, note: "Livestock population climbs to nearly 3× human population." },
      { yearsBeforePresent: 1, timeLabel: "Present", era: "Modern Era", milestone: "~36B Farm Animals (28B+ Chickens)", value: 36000000000, note: "Domesticated livestock now outnumber humans >4:1 (+6.6 OoM)." },
    ],
  },
  {
    id: "stored_information",
    name: "Global Stored Information",
    unit: "Bytes",
    shortUnit: "B",
    description: "Total human-recorded knowledge across art, print, analog, and digital media",
    color: "#818CF8",
    marker: "diamond",
    isCustom: false,
    active: false,
    points: [
      { yearsBeforePresent: 40000, timeLabel: "40k ya", era: "Upper Paleolithic", milestone: "Cave Art & Tally Bones", value: 100, note: "First durable external symbolic memory outside the human brain." },
      { yearsBeforePresent: 5000, timeLabel: "5k ya", era: "Early Writing", milestone: "Sumerian Cuneiform Archives", value: 100000, note: "Clay tablets record accounting, laws, and trade ledgers." },
      { yearsBeforePresent: 2200, timeLabel: "2.2k ya", era: "Classical Antiquity", milestone: "Library of Alexandria Era", value: 100000000, note: "Hundreds of thousands of papyrus scrolls across ancient empires." },
      { yearsBeforePresent: yearsSinceYear(1455), timeLabel: "1455", era: "Renaissance", milestone: "Gutenberg Printing Press", value: 1e10, note: "Movable type slashes the cost of copying books by orders of magnitude." },
      { yearsBeforePresent: yearsSinceYear(1900), timeLabel: "1900", era: "Print & Telegraph", milestone: "Global Libraries & Press", value: 1e13, note: "Industrial papermaking, photography, and mass literacy." },
      { yearsBeforePresent: yearsSinceYear(1986), timeLabel: "1986", era: "Analog Peak", milestone: "Magnetic Tape & Early Drives", value: 2.6e18, note: "Hilbert & López benchmark: ~2.6 exabytes globally (99% analog)." },
      { yearsBeforePresent: yearsSinceYear(2000), timeLabel: "2000", era: "Web Era", milestone: "Digital Surpasses Analog", value: 5e19, note: "Hard drives, optical media, and the internet digitize human records." },
      { yearsBeforePresent: yearsSinceYear(2010), timeLabel: "2010", era: "Cloud & Mobile", milestone: "Zettabyte Era Begins (2 ZB)", value: 2e21, note: "Smartphones, video streaming, and hyperscale data centers explode." },
      { yearsBeforePresent: 1, timeLabel: "Present", era: "AI & Cloud Era", milestone: "~180 Zettabytes Datasphere", value: 1.8e23, note: "+21.3 orders of magnitude above Paleolithic cave paintings." },
    ],
  },
  {
    id: "global_energy",
    name: "Global Primary Power",
    unit: "Watts",
    shortUnit: "W",
    description: "Total continuous power harnessed by human civilization (Kardashev trajectory)",
    color: "#A78BFA",
    marker: "triangle",
    isCustom: false,
    active: false,
    points: [
      { yearsBeforePresent: 2000000, timeLabel: "2M ya", era: "Early Homo", milestone: "Metabolic Food Energy", value: 1e7, note: "~100 W per individual across ~100k early hominins." },
      { yearsBeforePresent: 300000, timeLabel: "300k ya", era: "Early H. sapiens", milestone: "Controlled Fire & Cooking", value: 1e8, note: "Wood fires multiply per-capita energy beyond biological metabolism." },
      { yearsBeforePresent: 10000, timeLabel: "10k ya", era: "Neolithic Dawn", milestone: "Early Agricultural Biomass", value: 1e9, note: "Slash-and-burn clearing, cooking hearths, and early settlements." },
      { yearsBeforePresent: 3000, timeLabel: "3k ya", era: "Bronze / Iron Age", milestone: "Smelting & Draft Power", value: 2e10, note: "Charcoal furnaces, wind sails, waterwheels, and draft animals." },
      { yearsBeforePresent: yearsSinceYear(1800), timeLabel: "1800", era: "Early Industrial", milestone: "Coal & Steam Transition", value: 6e11, note: "Fossil carbon begins lifting civilization past biomass ceilings." },
      { yearsBeforePresent: yearsSinceYear(1900), timeLabel: "1900", era: "Second Industrial", milestone: "Coal, Oil & Early Grids", value: 1.4e12, note: "Coal surpasses traditional wood biomass worldwide." },
      { yearsBeforePresent: yearsSinceYear(1950), timeLabel: "1950", era: "Post-WWII Boom", milestone: "Petroleum & Hydro Surge", value: 2.8e12, note: "Global electrification, aviation, and motorized transport scale up." },
      { yearsBeforePresent: yearsSinceYear(2000), timeLabel: "2000", era: "Globalized Grid", milestone: "14 Terawatt Civilization", value: 1.4e13, note: "Fossil fuels, nuclear reactors, and early utility renewables." },
      { yearsBeforePresent: 1, timeLabel: "Present", era: "Modern Era", milestone: "~20 Terawatts (~0.73 Kardashev)", value: 2e13, note: "Solar & electrification accelerate (+6.3 OoM vs. early Homo)." },
    ],
  },
  {
    id: "artificial_light",
    name: "Light per Hour of Labor",
    unit: "Lumen-hours",
    shortUnit: "lm·h",
    description: "Artificial illumination purchasable with 1 hour of average human labor (Nordhaus)",
    color: "#FACC15",
    marker: "square",
    isCustom: false,
    active: false,
    points: [
      { yearsBeforePresent: 40000, timeLabel: "40k ya", era: "Upper Paleolithic", milestone: "Wood Campfire", value: 1, note: "Gathering firewood yields roughly ~1 lumen-hour per hour of work." },
      { yearsBeforePresent: 4000, timeLabel: "4k ya", era: "Bronze Age", milestone: "Sesame / Olive Oil Lamp", value: 15, note: "Babylonian oil lamps provide portable indoor illumination." },
      { yearsBeforePresent: yearsSinceYear(1800), timeLabel: "1800", era: "Pre-Industrial", milestone: "Tallow Candle", value: 186, note: "Nordhaus benchmark: artificial light remains a costly luxury." },
      { yearsBeforePresent: yearsSinceYear(1880), timeLabel: "1880", era: "Gas & Oil Era", milestone: "Kerosene Lamp", value: 4200, note: "Refined petroleum triggers a 20× collapse in lighting cost." },
      { yearsBeforePresent: yearsSinceYear(1900), timeLabel: "1900", era: "Electrification", milestone: "Incandescent Electric Bulb", value: 18000, note: "Filament bulbs and electric grids transform urban nightlife." },
      { yearsBeforePresent: yearsSinceYear(1950), timeLabel: "1950", era: "Mid-20th Century", milestone: "Fluorescent Tube Lighting", value: 600000, note: "Higher luminous efficacy + rising wages slash lighting costs." },
      { yearsBeforePresent: yearsSinceYear(1992), timeLabel: "1992", era: "Modern Efficiency", milestone: "Compact Fluorescent (CFL)", value: 8400000, note: "Nordhaus 1992 endpoint: ~45,000× cheaper than 1800 candles." },
      { yearsBeforePresent: 1, timeLabel: "Present", era: "Solid-State Era", milestone: "High-Efficiency White LED", value: 80000000, note: "Light is ~80 million× cheaper in labor terms than a campfire (+7.9 OoM)." },
    ],
  },
  {
    id: "farthest_reach",
    name: "Farthest Human-Made Object",
    unit: "km from Earth",
    shortUnit: "km",
    description: "Maximum altitude or distance from Earth reached by a human-made artifact",
    color: "#22D3EE",
    marker: "circle",
    isCustom: false,
    active: false,
    points: [
      { yearsBeforePresent: 2000000, timeLabel: "2M ya", era: "Early Homo", milestone: "Tree / Cliff Vantage (2 m)", value: 0.002, note: "Biological reach above ground surface." },
      { yearsBeforePresent: 4500, timeLabel: "4.5k ya", era: "Ancient Egypt", milestone: "Great Pyramid of Giza (146 m)", value: 0.146, note: "Tallest human-built vertical reach for ~3,800 years." },
      { yearsBeforePresent: yearsSinceYear(1783), timeLabel: "1783", era: "Enlightenment", milestone: "Montgolfier Hot Air Balloon", value: 2, note: "First sustained human flight breaks gravity's surface grip." },
      { yearsBeforePresent: yearsSinceYear(1944), timeLabel: "1944", era: "WWII Rocketry", milestone: "V-2 Crosses Kármán Line", value: 176, note: "First human-made object to enter outer space (>100 km)." },
      { yearsBeforePresent: yearsSinceYear(1959), timeLabel: "1959", era: "Space Race", milestone: "Luna 1 Passes the Moon", value: 384000, note: "First spacecraft to achieve escape velocity from Earth." },
      { yearsBeforePresent: yearsSinceYear(1974), timeLabel: "1974", era: "Outer Solar System", milestone: "Pioneer 10 Passes Jupiter", value: 1e9, note: "Humanity reaches the billion-kilometer scale." },
      { yearsBeforePresent: yearsSinceYear(1989), timeLabel: "1989", era: "Grand Tour", milestone: "Voyager 2 Passes Neptune", value: 4.5e9, note: "Completes planetary flybys of all four gas/ice giants." },
      { yearsBeforePresent: 1, timeLabel: "Present", era: "Interstellar Era", milestone: "Voyager 1 (~166 AU)", value: 2.5e10, note: "Over 25 billion km from Earth in interstellar space (+13.1 OoM)." },
    ],
  },
  {
    id: "global_gdp",
    name: "Global Economic Output (GDP)",
    unit: "2011 USD (PPP)",
    shortUnit: "$",
    description: "Estimated total world economic output in constant international dollars",
    color: "#FB7185",
    marker: "diamond",
    isCustom: false,
    active: false,
    points: [
      { yearsBeforePresent: 10000, timeLabel: "10k ya", era: "Neolithic Dawn", milestone: "Subsistence Villages", value: 1e9, note: "Small agrarian and foraging economies totaling ~$1B PPP." },
      { yearsBeforePresent: 2000, timeLabel: "1 CE", era: "Classical Antiquity", milestone: "Roman & Han Empires", value: 1.5e11, note: "Maddison estimate: early continental trade and coinage." },
      { yearsBeforePresent: yearsSinceYear(1500), timeLabel: "1500", era: "Early Modern", milestone: "Global Maritime Trade", value: 3.5e11, note: "Oceanic routes link Europe, Asia, Africa, and the Americas." },
      { yearsBeforePresent: yearsSinceYear(1820), timeLabel: "1820", era: "Industrial Rev.", milestone: "First $1T World Economy", value: 1.1e12, note: "Steam mechanization launches the economic hockey stick." },
      { yearsBeforePresent: yearsSinceYear(1900), timeLabel: "1900", era: "Second Industrial", milestone: "Rail, Steel & Electricity", value: 3.4e12, note: "Industrialization triples global output in 80 years." },
      { yearsBeforePresent: yearsSinceYear(1950), timeLabel: "1950", era: "Post-WWII", milestone: "Global Industrial Boom", value: 9.3e12, note: "Mass manufacturing and modern infrastructure expand output." },
      { yearsBeforePresent: yearsSinceYear(2000), timeLabel: "2000", era: "Globalization", milestone: "Digital & Services Economy", value: 6e13, note: "Computing, container shipping, and Asian industrialization." },
      { yearsBeforePresent: 1, timeLabel: "Present", era: "Modern Era", milestone: "~$160 Trillion World GDP", value: 1.6e14, note: "Over 100× larger than 1820 (+5.2 OoM since Neolithic dawn)." },
    ],
  },
  {
    id: "compute_per_dollar",
    name: "Compute per Dollar (FLOPS/$)",
    unit: "FLOPS per 2024 USD",
    shortUnit: "FLOPS/$",
    description: "Floating-point operations per second purchasable per inflation-adjusted US dollar (Nordhaus & Epoch AI)",
    color: "#38BDF8",
    marker: "circle",
    isCustom: false,
    active: false,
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
      { yearsBeforePresent: yearsSinceYear(1890), timeLabel: "1890", era: "Mechanical Era", milestone: "Hollerith Tabulator", value: 1e-12, note: "Early electromechanical punch-card machines used for the US Census." },
      { yearsBeforePresent: yearsSinceYear(1944), timeLabel: "1944", era: "Electromechanical", milestone: "Harvard Mark I", value: 1e-8, note: "Early programmable automatic digital calculator." },
      { yearsBeforePresent: yearsSinceYear(1946), timeLabel: "1946", era: "Vacuum Tubes", milestone: "ENIAC", value: 1e-4, note: "First general-purpose electronic digital computer." },
      { yearsBeforePresent: yearsSinceYear(1964), timeLabel: "1964", era: "Mainframes", milestone: "CDC 6600", value: 0.37, note: "First commercial silicon-transistor supercomputer." },
      { yearsBeforePresent: yearsSinceYear(1976), timeLabel: "1976", era: "Supercomputing", milestone: "Cray-1", value: 20, note: "Vector supercomputing breakthrough." },
      { yearsBeforePresent: yearsSinceYear(1991), timeLabel: "1991", era: "Microprocessor Era", milestone: "Intel 80486DX", value: 2000, note: "Integrated floating-point math coprocessor on consumer chips." },
      { yearsBeforePresent: yearsSinceYear(2000), timeLabel: "2000", era: "PC Revolution", milestone: "Pentium 4", value: 1e6, note: "Mainstream consumer computing reaches megaflops per dollar." },
      { yearsBeforePresent: yearsSinceYear(2008), timeLabel: "2008", era: "GPU Era", milestone: "NVIDIA GTX 280", value: 3e8, note: "Massively parallel general-purpose GPU computing arrives." },
      { yearsBeforePresent: yearsSinceYear(2017), timeLabel: "2017", era: "Deep Learning Era", milestone: "NVIDIA GTX 1080 Ti", value: 1.5e10, note: "Consumer GPUs fuel the modern deep-learning wave." },
      { yearsBeforePresent: 1, timeLabel: "Present", era: "AI Scaling Era", milestone: "NVIDIA RTX 4090 / AI Clusters", value: 8e10, note: "Roughly 10²²–10²³× more compute per dollar than 1890." },
    ],
  },
  {
    id: "child_mortality",
    name: "Child Mortality Before Age 15",
    unit: "% of births dying before 15",
    shortUnit: "%",
    description: "Share of children worldwide who died before reaching age 15 (Gapminder & UN IGME via OWID)",
    color: "#34D399",
    marker: "circle",
    isCustom: false,
    active: false,
    sources: [
      {
        title: "Our World in Data — Child and Infant Mortality",
        url: "https://ourworldindata.org/child-mortality",
      },
      {
        title: "UN IGME — Levels & Trends in Child Mortality",
        url: "https://childmortality.org/",
      },
    ],
    points: [
      { yearsBeforePresent: yearsSinceYear(1800), timeLabel: "1800", era: "Pre-Modern Medicine", milestone: "Pre-Sanitation Baseline", value: 43.3, note: "Nearly half of all children born worldwide died before age 15." },
      { yearsBeforePresent: yearsSinceYear(1850), timeLabel: "1850", era: "Early Sanitation", milestone: "Germ Theory Dawn", value: 41.5, note: "Child survival remained nearly flat before clean water and vaccines." },
      { yearsBeforePresent: yearsSinceYear(1900), timeLabel: "1900", era: "Public Health", milestone: "Urban Clean Water", value: 36.2, note: "Sewerage and clean water begin lowering childhood deaths." },
      { yearsBeforePresent: yearsSinceYear(1950), timeLabel: "1950", era: "Antibiotics Era", milestone: "Penicillin & Early Vaccines", value: 26.8, note: "Antibiotics and vaccination campaigns spread worldwide." },
      { yearsBeforePresent: yearsSinceYear(1970), timeLabel: "1970", era: "Global Immunization", milestone: "WHO Expanded Immunization", value: 18.6, note: "Smallpox eradication and routine childhood immunization scale globally." },
      { yearsBeforePresent: yearsSinceYear(1990), timeLabel: "1990", era: "Modern Pediatrics", milestone: "Oral Rehydration Therapy", value: 11.1, note: "Low-cost rehydration and maternal care halve child mortality again." },
      { yearsBeforePresent: yearsSinceYear(2005), timeLabel: "2005", era: "Global Health Push", milestone: "Gavi & Malaria Nets", value: 7.4, note: "Targeted vaccines and bed nets accelerate declines in sub-Saharan Africa." },
      { yearsBeforePresent: 1, timeLabel: "Present", era: "Modern Era", milestone: "95.7% Survive to Age 15", value: 4.3, note: "Down roughly 10× from 43.3% in 1800 to 4.3% today." },
    ],
  },
  {
    id: "gdp_per_capita",
    name: "Global GDP per Person",
    unit: "2011 int-$ (PPP)",
    shortUnit: "$",
    description: "Average world GDP per capita in constant international dollars (Maddison Project Database)",
    color: "#38BDF8",
    marker: "diamond",
    isCustom: false,
    active: false,
    sources: [
      {
        title: "Maddison Project Database (2023) via Our World in Data",
        url: "https://ourworldindata.org/grapher/gdp-per-capita-maddison",
      },
      {
        title: "University of Groningen — Maddison Project Database",
        url: "https://www.rug.nl/ggdc/historicaldevelopment/maddison/",
      },
    ],
    points: [
      { yearsBeforePresent: 2025, timeLabel: "1 CE", era: "Classical Antiquity", milestone: "Agrarian Subsistence", value: 700, note: "Average income hovered near subsistence for millennia." },
      { yearsBeforePresent: yearsSinceYear(1500), timeLabel: "1500", era: "Early Modern", milestone: "Maritime Trade Dawn", value: 890, note: "Small regional gains in Europe and Asia, globally still flat." },
      { yearsBeforePresent: yearsSinceYear(1820), timeLabel: "1820", era: "Industrial Dawn", milestone: "Steam Mechanization", value: 1102, note: "Maddison benchmark: $1,102 average global income per person." },
      { yearsBeforePresent: yearsSinceYear(1900), timeLabel: "1900", era: "Second Industrial", milestone: "Rail & Electrification", value: 2175, note: "Global average income doubles for the first time in history." },
      { yearsBeforePresent: yearsSinceYear(1950), timeLabel: "1950", era: "Post-WWII Boom", milestone: "Mass Industrialization", value: 3351, note: "Rapid productivity growth across Europe, Americas, and Japan." },
      { yearsBeforePresent: yearsSinceYear(1975), timeLabel: "1975", era: "Global Manufacturing", milestone: "Asian Tigers Rise", value: 6300, note: "Export-led industrialization spreads rising incomes to East Asia." },
      { yearsBeforePresent: yearsSinceYear(2000), timeLabel: "2000", era: "Globalization", milestone: "China & India Takeoff", value: 9915, note: "Hundreds of millions exit extreme poverty." },
      { yearsBeforePresent: 1, timeLabel: "Present", era: "Modern Era", milestone: "~$16,600 per Person", value: 16600, note: "Over 15× richer per person than in 1820." },
    ],
  },
  {
    id: "co2_emissions",
    name: "Global Fossil CO₂ Emissions",
    unit: "Billion tonnes CO₂/yr",
    shortUnit: "Gt/yr",
    description: "Annual global carbon dioxide emissions from fossil fuels and industry (Global Carbon Project)",
    color: "#FB7185",
    marker: "triangle",
    isCustom: false,
    active: false,
    sources: [
      {
        title: "Global Carbon Project via Our World in Data",
        url: "https://ourworldindata.org/co2-emissions",
      },
      {
        title: "Global Carbon Budget",
        url: "https://globalcarbonbudget.org/",
      },
    ],
    points: [
      { yearsBeforePresent: yearsSinceYear(1750), timeLabel: "1750", era: "Pre-Industrial", milestone: "Early British Coal", value: 0.009, note: "~9 million tonnes CO₂ per year, almost all from UK coal." },
      { yearsBeforePresent: yearsSinceYear(1800), timeLabel: "1800", era: "Steam Age", milestone: "Watt Steam Engines", value: 0.028, note: "Coal combustion triples in fifty years." },
      { yearsBeforePresent: yearsSinceYear(1850), timeLabel: "1850", era: "Railroad Era", milestone: "European Coal Boom", value: 0.197, note: "Railways and steel mills push emissions near 200 Mt/yr." },
      { yearsBeforePresent: yearsSinceYear(1900), timeLabel: "1900", era: "Industrial Scale", milestone: "2 Gt Global Threshold", value: 1.95, note: "Global fossil CO₂ climbs 10× in fifty years." },
      { yearsBeforePresent: yearsSinceYear(1950), timeLabel: "1950", era: "Post-WWII Oil", milestone: "6 Gt Motorization", value: 6.0, note: "Oil, aviation, and power grids accelerate carbon output." },
      { yearsBeforePresent: yearsSinceYear(1975), timeLabel: "1975", era: "Great Acceleration", milestone: "17 Gt Industrial Peak", value: 17.0, note: "Nearly triples in a single generation." },
      { yearsBeforePresent: yearsSinceYear(2000), timeLabel: "2000", era: "Global Grids", milestone: "25.5 Gt Worldwide", value: 25.5, note: "Rapid industrialization expands coal and gas generation." },
      { yearsBeforePresent: 1, timeLabel: "Present", era: "Modern Era", milestone: "37.4 Billion Tonnes/yr", value: 37.4, note: "Over 4,000× higher than 1750." },
    ],
  },
  {
    id: "solar_pv_price",
    name: "Solar PV Module Price",
    unit: "2023 USD per Watt",
    shortUnit: "$/W",
    description: "Inflation-adjusted global price per watt of solar photovoltaic modules (IRENA & OWID)",
    color: "#FACC15",
    marker: "square",
    isCustom: false,
    active: false,
    sources: [
      {
        title: "Our World in Data — Solar PV Module Prices",
        url: "https://ourworldindata.org/grapher/solar-pv-prices",
      },
      {
        title: "IRENA — Renewable Power Generation Costs",
        url: "https://www.irena.org/Publications",
      },
    ],
    points: [
      { yearsBeforePresent: yearsSinceYear(1976), timeLabel: "1976", era: "Space & Niche Era", milestone: "Early Silicon Modules", value: 125, note: "Over $125/W in 2023 dollars — affordable only for satellites and beacons." },
      { yearsBeforePresent: yearsSinceYear(1980), timeLabel: "1980", era: "Oil Crisis R&D", milestone: "First Utility Pilots", value: 35, note: "Swanson's Law begins driving rapid learning-curve cost drops." },
      { yearsBeforePresent: yearsSinceYear(1990), timeLabel: "1990", era: "Off-Grid Solar", milestone: "Below $10/W", value: 9.5, note: "Commercial crystalline silicon modules fall below $10 per watt." },
      { yearsBeforePresent: yearsSinceYear(2000), timeLabel: "2000", era: "Feed-In Tariffs", milestone: "German EEG Scaling", value: 6.0, note: "Early rooftop subsidies launch factory-scale manufacturing." },
      { yearsBeforePresent: yearsSinceYear(2010), timeLabel: "2010", era: "Gigafactory Wave", milestone: "Polysilicon Scale-Up", value: 2.3, note: "Massive manufacturing investment cuts module costs by >60% in a decade." },
      { yearsBeforePresent: yearsSinceYear(2015), timeLabel: "2015", era: "Grid Parity", milestone: "Below $1/W", value: 0.75, note: "Utility solar undercuts new coal and gas in sunny regions." },
      { yearsBeforePresent: yearsSinceYear(2020), timeLabel: "2020", era: "Cheapest Electricity", milestone: "IEA Lowest-Cost Power", value: 0.38, note: "Solar becomes the cheapest electricity in history in most countries." },
      { yearsBeforePresent: 1, timeLabel: "Present", era: "Terawatt Era", milestone: "~$0.26 per Watt", value: 0.26, note: "Over 99.7% cheaper (÷480) in less than one lifetime." },
    ],
  },
  {
    id: "genome_sequencing_cost",
    name: "Cost to Sequence a Human Genome",
    unit: "USD per genome",
    shortUnit: "$",
    description: "Direct cost to sequence one human-sized genome (NIH National Human Genome Research Institute)",
    color: "#A78BFA",
    marker: "circle",
    isCustom: false,
    active: false,
    sources: [
      {
        title: "NIH NHGRI — DNA Sequencing Costs Data",
        url: "https://www.genome.gov/about-genomics/fact-sheets/DNA-Sequencing-Costs-Data",
      },
      {
        title: "Our World in Data — Cost of Sequencing a Human Genome",
        url: "https://ourworldindata.org/grapher/cost-of-sequencing-a-human-genome",
      },
    ],
    points: [
      { yearsBeforePresent: yearsSinceYear(2001), timeLabel: "2001", era: "Human Genome Project", milestone: "First Draft ($95M)", value: 95263072, note: "NHGRI baseline: ~$95.3 million per human genome using Sanger sequencing." },
      { yearsBeforePresent: yearsSinceYear(2004), timeLabel: "2004", era: "Capillary Automation", milestone: "$20M per Genome", value: 20000000, note: "Automated capillary sequencers cut cost nearly 5×." },
      { yearsBeforePresent: yearsSinceYear(2007), timeLabel: "2007", era: "Pre-NGS Inflection", milestone: "$9.4M Last Sanger Year", value: 9400000, note: "Cost tracks Moore's Law until next-generation sequencing arrives." },
      { yearsBeforePresent: yearsSinceYear(2009), timeLabel: "2009", era: "Next-Gen Sequencing", milestone: "NGS Cliff ($150k)", value: 150000, note: "Massively parallel sequencing plunges costs 60× in two years." },
      { yearsBeforePresent: yearsSinceYear(2011), timeLabel: "2011", era: "Clinical Genomics", milestone: "$10,000 Genome", value: 10000, note: "Whole-genome sequencing enters medical research at scale." },
      { yearsBeforePresent: yearsSinceYear(2015), timeLabel: "2015", era: "Population Biobanks", milestone: "$1,250 Genome", value: 1250, note: "Approaches the landmark $1,000 genome threshold." },
      { yearsBeforePresent: yearsSinceYear(2020), timeLabel: "2020", era: "Routine Sequencing", milestone: "Below $700", value: 689, note: "Standard clinical and biobank sequencing under $700." },
      { yearsBeforePresent: 1, timeLabel: "Present", era: "Modern Genomics", milestone: "~$500 Genome", value: 500, note: "Nearly 200,000× cheaper than 2001." },
    ],
  },
  {
    id: "plastic_production",
    name: "Global Plastic Production",
    unit: "Million tonnes / year",
    shortUnit: "Mt/yr",
    description: "Annual worldwide polymer and plastic production (OECD Global Plastics Outlook & Geyer et al.)",
    color: "#FB923C",
    marker: "diamond",
    isCustom: false,
    active: false,
    sources: [
      {
        title: "OECD — Global Plastics Outlook",
        url: "https://www.oecd.org/en/topics/plastics.html",
      },
      {
        title: "Our World in Data — Global Plastics Production",
        url: "https://ourworldindata.org/plastic-pollution",
      },
    ],
    points: [
      { yearsBeforePresent: yearsSinceYear(1950), timeLabel: "1950", era: "Polymer Dawn", milestone: "2 Mt Post-War Plastics", value: 2.0, note: "Global plastic manufacturing begins at 2 million tonnes per year." },
      { yearsBeforePresent: yearsSinceYear(1960), timeLabel: "1960", era: "Consumer Packaging", milestone: "8 Mt Early Boom", value: 8.0, note: "Polyethylene and PVC expand into packaging and construction." },
      { yearsBeforePresent: yearsSinceYear(1970), timeLabel: "1970", era: "Disposable Era", milestone: "35 Mt Annual Output", value: 35, note: "Single-use bottles and bags replace glass and paper." },
      { yearsBeforePresent: yearsSinceYear(1980), timeLabel: "1980", era: "Global Supply Chains", milestone: "70 Mt Worldwide", value: 70, note: "Annual production doubles again in ten years." },
      { yearsBeforePresent: yearsSinceYear(1990), timeLabel: "1990", era: "Mass Synthetic Era", milestone: "120 Mt/yr", value: 120, note: "Synthetic fibers and automotive polymers accelerate demand." },
      { yearsBeforePresent: yearsSinceYear(2000), timeLabel: "2000", era: "Globalization", milestone: "213 Mt/yr", value: 213, note: "More plastic produced in the 2000s than all prior decades combined." },
      { yearsBeforePresent: yearsSinceYear(2010), timeLabel: "2010", era: "Emerging Markets", milestone: "313 Mt/yr", value: 313, note: "Rapid packaging growth across Asia and global retail." },
      { yearsBeforePresent: 1, timeLabel: "Present", era: "Modern Era", milestone: "460 Million Tonnes/yr", value: 460, note: "230× higher than 1950 (~55 kg per person per year)." },
    ],
  },
  {
    id: "malaria_death_rate",
    name: "Malaria Deaths per 100k",
    unit: "Deaths per 100,000 people/yr",
    shortUnit: "/100k",
    description: "Annual global malaria death rate per 100,000 people (Carter & Mendis 2002; WHO World Malaria Report via OWID)",
    color: "#10B981",
    marker: "circle",
    isCustom: false,
    active: false,
    sources: [
      {
        title: "Our World in Data — Malaria Mortality & Historical Decline",
        url: "https://ourworldindata.org/malaria",
      },
      {
        title: "WHO — World Malaria Report",
        url: "https://www.who.int/teams/global-malaria-programme/reports/world-malaria-report-2023",
      },
    ],
    points: [
      { yearsBeforePresent: yearsSinceYear(1900), timeLabel: "1900", era: "Endemic Worldwide", milestone: "Global Endemic Baseline", value: 194, note: "Malaria killed ~3.2M people a year (~194 per 100k), endemic across Europe, the US South, Asia, and Africa." },
      { yearsBeforePresent: yearsSinceYear(1930), timeLabel: "1930", era: "Drainage & Quinine", milestone: "Wetland Control & Quinine", value: 150, note: "Swamp drainage, window screens, and quinine begin curbing deaths." },
      { yearsBeforePresent: yearsSinceYear(1950), timeLabel: "1950", era: "Post-WWII Control", milestone: "North America & Europe Elimination", value: 80, note: "Indoor spraying and public health wipe out endemic malaria across the US and southern Europe." },
      { yearsBeforePresent: yearsSinceYear(1970), timeLabel: "1970", era: "WHO Eradication Era", milestone: "WHO Global Malaria Program", value: 32, note: "37 countries eliminate malaria; global per-capita death rate drops 6× from 1900." },
      { yearsBeforePresent: yearsSinceYear(1990), timeLabel: "1990", era: "Resistance Plateau", milestone: "Drug-Resistant Malaria", value: 16, note: "Chloroquine resistance slows progress in sub-Saharan Africa." },
      { yearsBeforePresent: yearsSinceYear(2004), timeLabel: "2004", era: "Global Fund Launch", milestone: "Bed Nets & ACT Rollout", value: 14.2, note: "Insecticide-treated nets and artemisinin combination therapies scale rapidly." },
      { yearsBeforePresent: yearsSinceYear(2015), timeLabel: "2015", era: "MDG Milestone", milestone: "Deaths Halved Since 2000", value: 8.4, note: "Rapid diagnostic tests and treated nets save millions of children." },
      { yearsBeforePresent: 1, timeLabel: "Present", era: "Vaccine Era", milestone: "First Malaria Vaccines (R21)", value: 7.4, note: "Down 26× per capita since 1900; WHO-approved RTS,S and R21 vaccines now rolling out." },
    ],
  },
  {
    id: "extreme_poverty_share",
    name: "Extreme Poverty Share",
    unit: "% of world population (<$2.15/day)",
    shortUnit: "%",
    description: "Share of the world's population living in extreme poverty under $2.15/day in 2017 PPP (Bourguignon & Morrisson; World Bank PIP via OWID)",
    color: "#0EA5E9",
    marker: "square",
    isCustom: false,
    active: false,
    sources: [
      {
        title: "Our World in Data — Extreme Poverty Historical Series",
        url: "https://ourworldindata.org/poverty",
      },
      {
        title: "World Bank — Poverty and Inequality Platform (PIP)",
        url: "https://pip.worldbank.org/",
      },
    ],
    points: [
      { yearsBeforePresent: yearsSinceYear(1820), timeLabel: "1820", era: "Pre-Industrial World", milestone: "84% in Extreme Poverty", value: 84, note: "More than four in five people worldwide lived below today's extreme poverty line." },
      { yearsBeforePresent: yearsSinceYear(1850), timeLabel: "1850", era: "Early Industry", milestone: "First Industrial Gains", value: 79, note: "Steam power and rising wages begin lifting Western Europe and North America." },
      { yearsBeforePresent: yearsSinceYear(1900), timeLabel: "1900", era: "Global Trade", milestone: "71% Worldwide", value: 71, note: "Rail, electrification, and trade slowly reduce global destitution." },
      { yearsBeforePresent: yearsSinceYear(1950), timeLabel: "1950", era: "Mid-20th Century", milestone: "55% of Humanity", value: 55, note: "Global extreme poverty nears half of the world population for the first time." },
      { yearsBeforePresent: yearsSinceYear(1970), timeLabel: "1970", era: "Green Revolution", milestone: "Below Half (47%)", value: 47, note: "High-yield crops and East Asian manufacturing push majority above extreme poverty." },
      { yearsBeforePresent: yearsSinceYear(1981), timeLabel: "1981", era: "World Bank Baseline", milestone: "43.6% PIP Benchmark", value: 43.6, note: "Start of harmonized World Bank household survey records." },
      { yearsBeforePresent: yearsSinceYear(1990), timeLabel: "1990", era: "Global Integration", milestone: "37.8% Worldwide", value: 37.8, note: "Market reforms across Asia trigger the fastest poverty drop in history." },
      { yearsBeforePresent: yearsSinceYear(2000), timeLabel: "2000", era: "Millennium Goals", milestone: "29.1% Worldwide", value: 29.1, note: "Hundreds of millions move into the global working and middle class." },
      { yearsBeforePresent: yearsSinceYear(2010), timeLabel: "2010", era: "Rapid Convergence", milestone: "16.3% Worldwide", value: 16.3, note: "Global extreme poverty rate nearly halved in a single decade." },
      { yearsBeforePresent: 1, timeLabel: "Present", era: "Modern Era", milestone: "8.5% Worldwide", value: 8.5, note: "Down 10× from 84% in 1820 — over 91% of humanity now lives above extreme poverty." },
    ],
  },
  {
    id: "famine_death_rate",
    name: "Famine Deaths per 100k",
    unit: "Deaths per 100,000 people/yr (decade avg)",
    shortUnit: "/100k",
    description: "Decade-average global famine mortality rate per 100,000 people per year (World Peace Foundation via Our World in Data)",
    color: "#14B8A6",
    marker: "triangle",
    isCustom: false,
    active: false,
    sources: [
      {
        title: "Our World in Data — Famines Historical Dataset",
        url: "https://ourworldindata.org/famines",
      },
      {
        title: "World Peace Foundation — Mass Famines Dataset (Tufts University)",
        url: "https://sites.tufts.edu/wpf/famine/",
      },
    ],
    points: [
      { yearsBeforePresent: yearsSinceYear(1875), timeLabel: "1875", era: "Late 19th Century", milestone: "Global Drought Famines", value: 50, note: "1870s El Niño droughts across Asia and Africa killed roughly 50 per 100,000 people annually." },
      { yearsBeforePresent: yearsSinceYear(1905), timeLabel: "1905", era: "Early 20th Century", milestone: "Colonial & Monsoon Famines", value: 18, note: "Railroads and grain markets begin buffering regional crop failures." },
      { yearsBeforePresent: yearsSinceYear(1935), timeLabel: "1935", era: "Interwar Upheaval", milestone: "1930s Political Famines", value: 38, note: "Collectivization and conflict drive severe mass starvation across Eurasia." },
      { yearsBeforePresent: yearsSinceYear(1960), timeLabel: "1960", era: "Great Leap Famine", milestone: "Last Mega-Famine Decade", value: 24, note: "The 1959–61 Chinese famine was the last multi-million-death famine in history." },
      { yearsBeforePresent: yearsSinceYear(1975), timeLabel: "1975", era: "Green Revolution", milestone: "Fertilizer & High-Yield Crops", value: 4.5, note: "Synthetic nitrogen, irrigation, and global food aid slash famine deaths." },
      { yearsBeforePresent: yearsSinceYear(1995), timeLabel: "1995", era: "Early Warning Era", milestone: "FEWS NET & Global Aid", value: 1.2, note: "Satellite crop monitoring and rapid food shipments prevent crop shocks from becoming famines." },
      { yearsBeforePresent: yearsSinceYear(2005), timeLabel: "2005", era: "21st Century", milestone: "Below 0.5 per 100k", value: 0.4, note: "Famines become rare and almost exclusively confined to active war zones." },
      { yearsBeforePresent: 1, timeLabel: "Present", era: "Modern Era", milestone: "~0.2 per 100k", value: 0.2, note: "Over 200× fewer famine deaths per capita than in the 1870s." },
    ],
  },
  {
    id: "adult_illiteracy_rate",
    name: "Global Adult Illiteracy",
    unit: "% of adults (15+) unable to read",
    shortUnit: "%",
    description: "Share of adults aged 15+ worldwide unable to read and write (OECD How Was Life? & UNESCO via Our World in Data)",
    color: "#6366F1",
    marker: "diamond",
    isCustom: false,
    active: false,
    sources: [
      {
        title: "Our World in Data — Literacy Historical Series",
        url: "https://ourworldindata.org/literacy",
      },
      {
        title: "UNESCO Institute for Statistics — Global Literacy Rates",
        url: "https://uis.unesco.org/en/topic/literacy",
      },
    ],
    points: [
      { yearsBeforePresent: yearsSinceYear(1800), timeLabel: "1800", era: "Pre-Public Schooling", milestone: "88% Unable to Read", value: 88, note: "Nearly nine in ten adults worldwide could neither read nor write." },
      { yearsBeforePresent: yearsSinceYear(1850), timeLabel: "1850", era: "Early Primary Schools", milestone: "83% Worldwide", value: 83, note: "Compulsory primary education begins spreading across Northern Europe and North America." },
      { yearsBeforePresent: yearsSinceYear(1900), timeLabel: "1900", era: "Industrial Literacy", milestone: "79% Worldwide", value: 79, note: "Still nearly four in five adults globally cannot read." },
      { yearsBeforePresent: yearsSinceYear(1950), timeLabel: "1950", era: "Post-WWII Schools", milestone: "64% Worldwide", value: 64, note: "Public schooling expands across newly independent nations." },
      { yearsBeforePresent: yearsSinceYear(1970), timeLabel: "1970", era: "Majority Literate", milestone: "Global Majority Reads (45%)", value: 45, note: "For the first time in human history, more than half of all adults can read." },
      { yearsBeforePresent: yearsSinceYear(1990), timeLabel: "1990", era: "Universal Primary Push", milestone: "26% Worldwide", value: 26, note: "Girls' schooling surges across Asia and Latin America." },
      { yearsBeforePresent: yearsSinceYear(2005), timeLabel: "2005", era: "21st Century Schools", milestone: "18% Worldwide", value: 18, note: "Over four in five adults worldwide are literate." },
      { yearsBeforePresent: 1, timeLabel: "Present", era: "Modern Era", milestone: "13% Worldwide (87% Read)", value: 13, note: "Adult illiteracy fell nearly 7× from 88% in 1800 to 13% today." },
    ],
  },
  {
    id: "erdos_lean_proofs",
    name: "Erdős Open Math Problems (Lean-Verified)",
    unit: "Cumulative machine-verified proofs",
    shortUnit: "proofs",
    description: "Cumulative Erdős open math problems with formal machine-checked Lean proofs in the public teorth/erdosproblems database (Thomas Bloom & Terence Tao).",
    color: "#F97316",
    marker: "circle",
    isCustom: false,
    active: false,
    sources: [
      {
        title: "Erdős Problems Database (Thomas Bloom & Terence Tao) — problems.yaml",
        url: "https://github.com/teorth/erdosproblems/blob/main/data/problems.yaml",
      },
      {
        title: "Erdős Problems Portal — Live Open & Solved Tracker",
        url: "https://www.erdosproblems.com/",
      },
    ],
    points: [
      { yearsBeforePresent: yearsBeforePresentPrecise(2025, 2), timeLabel: "Feb 2025", era: "Pre-AI Formalization", milestone: "First Lean Proof", value: 1, note: "First Erdős open problem recorded with a formal Lean-verified proof in teorth/erdosproblems." },
      { yearsBeforePresent: yearsBeforePresentPrecise(2025, 8), timeLabel: "Aug 2025", era: "Community Launch", milestone: "Forum Opens (7)", value: 7, note: "Community discussion opens on erdosproblems.com; 7 Lean-verified proofs recorded." },
      { yearsBeforePresent: yearsBeforePresentPrecise(2025, 10), timeLabel: "Oct 2025", era: "Early AI Assist", milestone: "9 Proofs", value: 9, note: "Early LLM literature search experiments draw mathematicians and AI labs to the database." },
      { yearsBeforePresent: yearsBeforePresentPrecise(2025, 11), timeLabel: "Nov 2025", era: "Automated Provers", milestone: "Automated Provers Join", value: 20, note: "Cumulative Lean-verified proofs double in a single month to 20." },
      { yearsBeforePresent: yearsBeforePresentPrecise(2025, 12), timeLabel: "Dec 2025", era: "AI Wave Begins", milestone: "AI + Lean Wave (44)", value: 44, note: "24 new formal Lean proofs added in December 2025 alone, reaching 44 total." },
      { yearsBeforePresent: yearsBeforePresentPrecise(2026, 1), timeLabel: "Jan 2026", era: "AI Reasoning Wave", milestone: "Problems #728 & #397", value: 79, note: "Frontier reasoning models paired with Lean provers add 35 formal proofs in January." },
      { yearsBeforePresent: yearsBeforePresentPrecise(2026, 2), timeLabel: "Feb 2026", era: "AI Reasoning Wave", milestone: "100+ Crossed (116)", value: 116, note: "Cumulative Lean-verified Erdős proofs cross 100, reaching 116." },
      { yearsBeforePresent: yearsBeforePresentPrecise(2026, 4), timeLabel: "Apr 2026", era: "AI Reasoning Wave", milestone: "Spring Surge (171)", value: 171, note: "41 new machine-verified proofs added in April 2026." },
      { yearsBeforePresent: yearsBeforePresentPrecise(2026, 6), timeLabel: "Jun 2026", era: "AI Reasoning Wave", milestone: "200+ Proofs (202)", value: 202, note: "Formal Lean proofs pass 200 across number theory, combinatorics, and geometry." },
      { yearsBeforePresent: yearsBeforePresentPrecise(2026, 8), timeLabel: "Aug 2026", era: "Peak AI Formal Wave", milestone: "+84 in One Month (291)", value: 291, note: "84 Lean-verified proofs land in August 2026 alone — the sharpest monthly surge yet." },
      { yearsBeforePresent: yearsBeforePresentPrecise(2026, 9), timeLabel: "Sep 2026", era: "Formal vs Human Split", milestone: "318 Verified", value: 318, note: "Maintainers decouple machine-checked Lean status from human peer digestion." },
      { yearsBeforePresent: yearsBeforePresentPrecise(2026, 11), timeLabel: "Nov 2026", era: "Modern AI Math", milestone: "322 Lean Proofs", value: 322, note: "322 Lean-verified proofs out of 1,221 tracked Erdős problems — 322× in 21 months." },
    ],
  },
  {
    id: "cve_vulnerabilities",
    name: "Published Software Vulnerabilities (CVEs)",
    unit: "Official CVE records published / year",
    shortUnit: "CVEs/yr",
    description: "Annual published software security vulnerability records (CVE Program Official Metrics, cve.org; 2026 figure reflects Q1–Q3 YTD).",
    color: "#F97316",
    marker: "diamond",
    isCustom: false,
    active: false,
    sources: [
      {
        title: "CVE Program — Official Published Record Metrics (1999–2026)",
        url: "https://www.cve.org/About/Metrics",
      },
      {
        title: "CISA — Known Exploited Vulnerabilities (KEV) Catalog",
        url: "https://www.cisa.gov/known-exploited-vulnerabilities-catalog",
      },
    ],
    points: [
      { yearsBeforePresent: yearsSinceYear(1999), timeLabel: "1999", era: "Early Internet", milestone: "CVE Program Launches", value: 321, note: "MITRE launches Common Vulnerabilities and Exposures with 321 records." },
      { yearsBeforePresent: yearsSinceYear(2000), timeLabel: "2000", era: "Dot-Com Era", milestone: "1,438 CVEs", value: 1438, note: "Public vulnerability disclosure crosses 1,400 records per year." },
      { yearsBeforePresent: yearsSinceYear(2005), timeLabel: "2005", era: "Web 2.0 Era", milestone: "Web Security Wave", value: 6708, note: "Browser and web-server flaws push annual CVEs past 6,700." },
      { yearsBeforePresent: yearsSinceYear(2010), timeLabel: "2010", era: "Pre-Cloud Plateau", milestone: "4,639 CVEs", value: 4639, note: "Annual disclosures stabilize around 4,500–5,500 through the early 2010s." },
      { yearsBeforePresent: yearsSinceYear(2015), timeLabel: "2015", era: "Cloud & Open Source", milestone: "6,494 CVEs", value: 6494, note: "Post-Heartbleed audits accelerate open-source security disclosure." },
      { yearsBeforePresent: yearsSinceYear(2017), timeLabel: "2017", era: "Federated CNAs", milestone: "CNA Expansion (14.6k)", value: 14645, note: "MITRE expands CVE Numbering Authorities; annual published CVEs more than double." },
      { yearsBeforePresent: yearsSinceYear(2020), timeLabel: "2020", era: "Remote & Cloud Surge", milestone: "18.4k CVEs", value: 18375, note: "Global cloud and remote-work software surfaces expand rapidly." },
      { yearsBeforePresent: yearsBeforePresentPrecise(2022, 12), timeLabel: "2022", era: "Supply-Chain Security", milestone: "25.1k CVEs", value: 25059, note: "CISA KEV and SBOM initiatives drive systematic disclosure past 25,000/yr." },
      { yearsBeforePresent: yearsBeforePresentPrecise(2023, 12), timeLabel: "2023", era: "Pre-Agent Era", milestone: "29.0k CVEs", value: 28961, note: "Published vulnerabilities approach 29,000 per year." },
      { yearsBeforePresent: yearsBeforePresentPrecise(2024, 12), timeLabel: "2024", era: "Automated Discovery", milestone: "40k/yr Crossed", value: 40077, note: "Annual CVEs surge 38% to 40,077 as automated scanners and CNAs scale." },
      { yearsBeforePresent: yearsBeforePresentPrecise(2025, 12), timeLabel: "2025", era: "AI-Assisted Fuzzing", milestone: "48.2k CVEs", value: 48244, note: "AI-assisted bug hunting and expanded CNAs lift annual disclosures to 48,244." },
      { yearsBeforePresent: yearsBeforePresentPrecise(2026, 11), timeLabel: "2026 Q1–Q3", era: "AI Cyber Wave", milestone: "72.8k in 9 Months", value: 72812, note: "Official CVE.org Q1–Q3 2026 subtotal (72,812) already surpasses all of 2025 by 51%." },
    ],
  },
];

export function cloneBuiltinTrends(): Trend[] {
  return BUILTIN_TRENDS.map((t) => ({
    ...t,
    points: t.points.map((pt) => ({ ...pt })),
  }));
}
