import type { Trend } from "../types/trend";

export type DatasetCategory = "all" | "tech" | "humanity" | "energy_space";

export interface CategoryOption {
  id: DatasetCategory;
  label: string;
}

export const DATASET_CATEGORIES: readonly CategoryOption[] = [
  { id: "all", label: "All" },
  { id: "tech", label: "Tech" },
  { id: "humanity", label: "Humanity" },
  { id: "energy_space", label: "Energy & Space" },
];

const EXPLICIT_CATEGORY: Record<string, Exclude<DatasetCategory, "all">> = {
  weapon_power: "tech",
  weapon_range: "tech",
  stored_information: "tech",
  global_population: "humanity",
  livestock_population: "humanity",
  artificial_light: "humanity",
  global_gdp: "humanity",
  travel_speed: "energy_space",
  global_energy: "energy_space",
  farthest_reach: "energy_space",
};

export function inferDatasetCategory(
  trend: Pick<Trend, "id" | "name" | "unit" | "description">
): Exclude<DatasetCategory, "all"> {
  if (EXPLICIT_CATEGORY[trend.id]) {
    return EXPLICIT_CATEGORY[trend.id];
  }

  const text = `${trend.name} ${trend.unit} ${trend.description}`.toLowerCase();

  if (/\b(flops|compute|computing|byte|bytes|bit|bps|transistor|cpu|gpu|chip|software|internet|ai)\b/.test(text)) {
    return "tech";
  }

  if (
    /\b(watt|watts|power|energy|solar|battery|nuclear|space|km|speed|travel|orbit|rocket|voyager|structure|tallest|height|altitude|distance|earth|mars)\b/.test(
      text
    )
  ) {
    return "energy_space";
  }

  if (
    /\b(population|people|livestock|animal|animals|gdp|economic|usd|dollar|income|light|lumen|life|health|mortality|literacy|book|food|calorie|human|city|urban)\b/.test(
      text
    )
  ) {
    return "humanity";
  }

  return "tech";
}
