import type { Trend } from "../types/trend";

export type TrendSource = NonNullable<Trend["sources"]>[number];

/**
 * Authoritative primary & statistical sources for every curated built-in dataset
 * so "Data-checked" always has one-tap proof on phone and desktop (WP14.4).
 */
export const CURATED_TREND_SOURCES: Record<string, readonly TrendSource[]> = {
  weapon_power: [
    {
      title: "Nuclear Weapon Archive — Complete List of All U.S. & Soviet Nuclear Weapons",
      url: "https://nuclearweaponarchive.org/Usa/Weapons/Allbombs.html",
    },
    {
      title: "Wikipedia — TNT Equivalent & Explosive Yield Records",
      url: "https://en.wikipedia.org/wiki/TNT_equivalent",
    },
  ],
  global_population: [
    {
      title: "Our World in Data — World Population Growth (HYDE & UN WPP)",
      url: "https://ourworldindata.org/population-growth",
    },
    {
      title: "United Nations — World Population Prospects",
      url: "https://population.un.org/wpp/",
    },
  ],
  travel_speed: [
    {
      title: "NASA — Apollo 10 Mission Overview (39,897 km/h record)",
      url: "https://www.nasa.gov/mission/apollo-10/",
    },
    {
      title: "Wikipedia — Flight & Human Land Speed Records",
      url: "https://en.wikipedia.org/wiki/Orders_of_magnitude_(speed)",
    },
  ],
  weapon_range: [
    {
      title: "Federation of American Scientists — Intercontinental Ballistic Missiles",
      url: "https://fas.org/issues/nuclear-weapons/",
    },
    {
      title: "Wikipedia — History of Artillery & Ballistics",
      url: "https://en.wikipedia.org/wiki/History_of_artillery",
    },
  ],
  livestock_population: [
    {
      title: "Our World in Data — Meat & Dairy Production (FAOSTAT)",
      url: "https://ourworldindata.org/meat-production",
    },
    {
      title: "FAO — FAOSTAT Live Animals Database",
      url: "https://www.fao.org/faostat/en/#data/QCL",
    },
  ],
  stored_information: [
    {
      title: "Hilbert & López (2011) — The World's Technological Capacity to Store Information (Science)",
      url: "https://www.science.org/doi/10.1126/science.1200970",
    },
    {
      title: "Our World in Data — Technological Change & Data Growth",
      url: "https://ourworldindata.org/technological-change",
    },
  ],
  global_energy: [
    {
      title: "Our World in Data — Energy Production and Consumption (Smil & Energy Institute)",
      url: "https://ourworldindata.org/energy-production-consumption",
    },
    {
      title: "Vaclav Smil — Energy and Civilization: A History (MIT Press)",
      url: "https://mitpress.mit.edu/9780262536165/energy-and-civilization/",
    },
  ],
  artificial_light: [
    {
      title: "William D. Nordhaus (1996) — Do Real-Output and Real-Wage Measures Capture Reality? The History of Lighting",
      url: "https://www.nber.org/chapters/c6064",
    },
    {
      title: "Our World in Data — The Price of Lighting Over Time",
      url: "https://ourworldindata.org/grapher/the-price-of-lighting-per-million-lumen-hours",
    },
  ],
  farthest_reach: [
    {
      title: "NASA JPL — Voyager Mission Status (Real-Time Distance)",
      url: "https://science.nasa.gov/mission/voyager/where-are-voyager-1-and-voyager-2-now/",
    },
    {
      title: "Wikipedia — List of Artificial Objects Leaving the Solar System",
      url: "https://en.wikipedia.org/wiki/List_of_artificial_objects_leaving_the_Solar_System",
    },
  ],
  global_gdp: [
    {
      title: "Maddison Project Database via Our World in Data — Economic Growth",
      url: "https://ourworldindata.org/economic-growth",
    },
    {
      title: "World Bank — World Development Indicators (GDP PPP)",
      url: "https://data.worldbank.org/indicator/NY.GDP.MKTP.PP.KD",
    },
  ],
  solar_pv_price: [
    {
      title: "Our World in Data — Solar Photovoltaic Panel Prices (Nemet 2009, Farmer & Lafond 2016, IRENA 2025; constant 2025 USD/W)",
      url: "https://ourworldindata.org/grapher/solar-pv-prices",
    },
    {
      title: "IRENA — Renewable Power Generation Costs",
      url: "https://www.irena.org/Publications",
    },
  ],
  child_mortality: [
    {
      title: "Our World in Data — Youth Mortality Rate (Before Age 15; Gapminder historical & UN IGME 2025)",
      url: "https://ourworldindata.org/grapher/youth-mortality-rate",
    },
    {
      title: "Our World in Data — Child and Infant Mortality",
      url: "https://ourworldindata.org/child-mortality",
    },
  ],
  co2_emissions: [
    {
      title: "Our World in Data — Annual CO₂ Emissions (Global Carbon Budget 2025/2026, fossil fuels & industry)",
      url: "https://ourworldindata.org/grapher/annual-co2-emissions-per-country",
    },
    {
      title: "Global Carbon Project — Global Carbon Budget",
      url: "https://globalcarbonbudget.org/",
    },
  ],
};

export function getTrendSources(trend: Pick<Trend, "id" | "sources">): TrendSource[] {
  if (trend.sources && trend.sources.length > 0) {
    return trend.sources;
  }
  const curated = CURATED_TREND_SOURCES[trend.id];
  return curated ? [...curated] : [];
}
