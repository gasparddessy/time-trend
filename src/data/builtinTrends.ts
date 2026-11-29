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
];

export function cloneBuiltinTrends(): Trend[] {
  return BUILTIN_TRENDS.map((t) => ({
    ...t,
    points: t.points.map((pt) => ({ ...pt })),
  }));
}
