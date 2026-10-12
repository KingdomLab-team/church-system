import { describe, expect, it } from "vitest";
import {
  DEFAULT_ABOUT_BELIEFS,
  DEFAULT_HOME_HERO,
  DEFAULT_VISIT_FAQ,
  MIN_HERO_INTERVAL_SECONDS,
  SITE_CONTENT_KEYS,
  parseFaq,
  parseServiceTimes,
  parseTitleBodyList,
  resolveHeroImages,
  resolveHeroIntervalMs,
  resolveSiteContent,
} from "./site-content";
import { DEFAULT_HERO_SENTINEL, HERO_KEYS } from "./hero-images";

describe("parseServiceTimes", () => {
  it("splits on the middle dot", () => {
    expect(parseServiceTimes(["Sunday School · 9:00 AM"])).toEqual([
      { label: "Sunday School", time: "9:00 AM" },
    ]);
  });

  it("splits a trailing am/pm time without a dot", () => {
    expect(parseServiceTimes(["Worship Service 10:30 AM"])).toEqual([
      { label: "Worship Service", time: "10:30 AM" },
    ]);
    expect(parseServiceTimes(["Wednesday Bible Study 6:30 pm"])).toEqual([
      { label: "Wednesday Bible Study", time: "6:30 pm" },
    ]);
  });

  it("handles ordinal schedules like Communion", () => {
    expect(parseServiceTimes(["Communion 1st Sunday"])).toEqual([
      { label: "Communion", time: "1st Sunday" },
    ]);
  });

  it("keeps unparseable lines whole", () => {
    expect(parseServiceTimes(["Come whenever!"])).toEqual([{ label: "Come whenever!", time: "" }]);
  });

  it("drops blank lines", () => {
    expect(parseServiceTimes(["", "  ", "Worship · 11:00 AM"])).toHaveLength(1);
  });
});

describe("resolveSiteContent", () => {
  it("returns generic defaults when nothing is stored", () => {
    const content = resolveSiteContent({});
    expect(content.homeHero).toEqual(DEFAULT_HOME_HERO);
    expect(content.aboutBeliefs).toEqual(DEFAULT_ABOUT_BELIEFS);
    expect(content.visitFaq).toEqual(DEFAULT_VISIT_FAQ);
    expect(content.visitParking).toEqual({ imageUrl: "", items: [] });
    expect(content.homeSections.livestream).toBe(true);
  });

  it("merges stored values field-by-field over defaults", () => {
    const content = resolveSiteContent({
      [SITE_CONTENT_KEYS.homeHero]: JSON.stringify({ titleLine1: "Welcome home." }),
      [SITE_CONTENT_KEYS.homeSections]: JSON.stringify({ facebook: false }),
    });
    expect(content.homeHero.titleLine1).toBe("Welcome home.");
    expect(content.homeHero.titleLine2).toBe(DEFAULT_HOME_HERO.titleLine2);
    expect(content.homeSections.facebook).toBe(false);
    expect(content.homeSections.events).toBe(true);
  });

  it("survives malformed JSON", () => {
    const content = resolveSiteContent({
      [SITE_CONTENT_KEYS.homeHero]: "{not json",
      [SITE_CONTENT_KEYS.aboutBeliefs]: "42",
    });
    expect(content.homeHero).toEqual(DEFAULT_HOME_HERO);
    expect(content.aboutBeliefs).toEqual(DEFAULT_ABOUT_BELIEFS);
  });

  it("lets a church clear beliefs/FAQ entirely (hides the section)", () => {
    const content = resolveSiteContent({
      [SITE_CONTENT_KEYS.aboutBeliefs]: "[]",
      [SITE_CONTENT_KEYS.visitFaq]: "[]",
    });
    expect(content.aboutBeliefs).toEqual([]);
    expect(content.visitFaq).toEqual([]);
  });
});

describe("parseTitleBodyList / parseFaq", () => {
  it("drops malformed entries but keeps valid ones", () => {
    expect(
      parseTitleBodyList(JSON.stringify([{ title: "A", body: "b" }, "junk", { title: " " }])),
    ).toEqual([{ title: "A", body: "b" }]);
  });

  it("requires both question and answer", () => {
    expect(
      parseFaq(JSON.stringify([{ question: "Q?", answer: "A." }, { question: "Q2?" }])),
    ).toEqual([{ question: "Q?", answer: "A." }]);
  });
});

describe("hero resolution", () => {
  it("prefers the seconds key and clamps to the minimum", () => {
    expect(resolveHeroIntervalMs({ [SITE_CONTENT_KEYS.heroIntervalSeconds]: "45" })).toBe(45_000);
    expect(resolveHeroIntervalMs({ [SITE_CONTENT_KEYS.heroIntervalSeconds]: "1" })).toBe(
      MIN_HERO_INTERVAL_SECONDS * 1000,
    );
  });

  it("falls back to legacy count/period, still clamped", () => {
    expect(resolveHeroIntervalMs({ [HERO_KEYS.count]: "2", [HERO_KEYS.period]: "minute" })).toBe(
      30_000,
    );
    // Legacy "60 per minute" (1s flashes) is clamped to the floor.
    expect(resolveHeroIntervalMs({ [HERO_KEYS.count]: "60", [HERO_KEYS.period]: "minute" })).toBe(
      MIN_HERO_INTERVAL_SECONDS * 1000,
    );
  });

  it("resolves enabled images with sentinel fallbacks", () => {
    expect(resolveHeroImages({})).toEqual([DEFAULT_HERO_SENTINEL]);
    expect(
      resolveHeroImages({
        [HERO_KEYS.images]: JSON.stringify([
          { url: "https://x/a.jpg", enabled: true },
          { url: "https://x/b.jpg", enabled: false },
        ]),
      }),
    ).toEqual(["https://x/a.jpg"]);
    expect(resolveHeroImages({ [HERO_KEYS.legacy]: "https://x/old.jpg" })).toEqual([
      "https://x/old.jpg",
    ]);
  });
});
