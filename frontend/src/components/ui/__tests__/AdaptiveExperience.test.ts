import { describe, expect, it } from "vitest";

import { selectExperienceProfile } from "@/components/ui/AdaptiveExperience";

describe("selectExperienceProfile", () => {
  it("always honors reduced motion before other signals", () => {
    expect(selectExperienceProfile({ reduceMotion: true, saveData: false })).toBe("reduced");
  });

  it.each([
    { saveData: true },
    { effectiveType: "2g" },
    { deviceMemory: 2 },
    { hardwareConcurrency: 2 },
    { longTaskCount: 3 },
  ])("selects the lean profile for a constrained signal: %o", (signal) => {
    expect(selectExperienceProfile({ reduceMotion: false, saveData: false, ...signal })).toBe("lean");
  });

  it("keeps the full profile when no constrained signal is present", () => {
    expect(selectExperienceProfile({
      reduceMotion: false,
      saveData: false,
      effectiveType: "4g",
      deviceMemory: 8,
      hardwareConcurrency: 8,
    })).toBe("full");
  });
});
