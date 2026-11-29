import { describe, expect, it } from "vitest";
import { BUILTIN_TRENDS } from "../data/builtinTrends";
import {
  ALL_STORY_PRESETS,
  getStoryPresetById,
  orderTrendsForStory,
  STORY_PRESETS,
} from "../data/stories";

describe("Phase 12 WP3 — Story Accent Curve & Ordering", () => {
  it("defines an explicit accentTrendId matching the hook subject on every preset", () => {
    for (const preset of ALL_STORY_PRESETS) {
      expect(preset.accentTrendId).toBeTruthy();
      expect(preset.trendIds[0]).toBe(preset.accentTrendId);
      expect(preset.pinnedTrendIds).toContain(preset.accentTrendId);
    }

    expect(getStoryPresetById("weapons")?.accentTrendId).toBe("weapon_power");
    expect(getStoryPresetById("information")?.accentTrendId).toBe("stored_information");
    expect(getStoryPresetById("reach")?.accentTrendId).toBe("farthest_reach");
    expect(getStoryPresetById("energy")?.accentTrendId).toBe("artificial_light");
    expect(getStoryPresetById("great_acceleration")?.accentTrendId).toBe("global_gdp");
    expect(getStoryPresetById("livestock_people")?.accentTrendId).toBe("livestock_population");
    expect(getStoryPresetById("speed")?.accentTrendId).toBe("travel_speed");
  });

  it("orders activeTrends so Information accents stored_information and Light accents artificial_light", () => {
    const info = getStoryPresetById("information")!;
    const rawInfo = BUILTIN_TRENDS.filter((t) => info.trendIds.includes(t.id));
    // Raw BUILTIN_TRENDS has global_population BEFORE stored_information
    expect(rawInfo[0].id).toBe("global_population");
    const orderedInfo = orderTrendsForStory(rawInfo, info);
    expect(orderedInfo[0].id).toBe("stored_information");

    const light = getStoryPresetById("energy")!;
    const rawLight = BUILTIN_TRENDS.filter((t) => light.trendIds.includes(t.id));
    expect(rawLight[0].id).toBe("global_energy");
    const orderedLight = orderTrendsForStory(rawLight, light);
    expect(orderedLight[0].id).toBe("artificial_light");

    expect(STORY_PRESETS.length).toBeGreaterThanOrEqual(8);
  });
});
