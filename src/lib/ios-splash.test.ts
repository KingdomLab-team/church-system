import { describe, expect, it } from "vitest";
import {
  SPLASH_DEVICES,
  parseSplashSpec,
  pixelSize,
  splashLinks,
  splashMedia,
  splashPath,
} from "./ios-splash";

describe("pixel sizes", () => {
  const iphone15 = { width: 393, height: 852, ratio: 3, label: "test" };

  it("multiplies points by the device ratio", () => {
    expect(pixelSize(iphone15, "portrait")).toEqual({ width: 1179, height: 2556 });
  });

  it("swaps the axes in landscape", () => {
    expect(pixelSize(iphone15, "landscape")).toEqual({ width: 2556, height: 1179 });
  });

  it("names the file by its pixel size", () => {
    expect(splashPath(iphone15, "portrait")).toBe("/app-splash/1179x2556");
  });
});

describe("media queries", () => {
  it("matches on POINTS plus the ratio, not pixels", () => {
    // Getting this wrong is why launch images look right on one phone and
    // flash white on the next.
    const m = splashMedia({ width: 393, height: 852, ratio: 3, label: "t" }, "portrait");
    expect(m).toContain("(device-width: 393px)");
    expect(m).toContain("(-webkit-device-pixel-ratio: 3)");
    expect(m).toContain("(orientation: portrait)");
    expect(m).not.toContain("1179");
  });
});

describe("splashLinks", () => {
  it("covers every device in both orientations", () => {
    expect(splashLinks()).toHaveLength(SPLASH_DEVICES.length * 2);
  });

  it("gives every link a distinct media query, or iOS picks the wrong one", () => {
    const medias = splashLinks().map((l) => l.media);
    expect(new Set(medias).size).toBe(medias.length);
  });

  it("uses the startup-image rel iOS actually reads", () => {
    expect(splashLinks().every((l) => l.rel === "apple-touch-startup-image")).toBe(true);
  });
});

describe("parseSplashSpec", () => {
  it("accepts a size this app actually asks for", () => {
    expect(parseSplashSpec("1179x2556")).toEqual({ width: 1179, height: 2556 });
    expect(parseSplashSpec("2556x1179")).toEqual({ width: 2556, height: 1179 });
  });

  it("REFUSES A SIZE NOBODY ASKED FOR", () => {
    // The endpoint allocates width*height*4 bytes, so an unbounded size from a
    // URL is a way to exhaust the server's memory from the open internet.
    expect(parseSplashSpec("99999x99999")).toBeNull();
    expect(parseSplashSpec("4000x4000")).toBeNull();
  });

  it("refuses anything that is not two numbers", () => {
    expect(parseSplashSpec("../../etc/passwd")).toBeNull();
    expect(parseSplashSpec("1179")).toBeNull();
    expect(parseSplashSpec("")).toBeNull();
    expect(parseSplashSpec("-1x-1")).toBeNull();
  });

  it("every link it generates round-trips back through the parser", () => {
    for (const link of splashLinks()) {
      const spec = link.href.replace("/app-splash/", "");
      expect(parseSplashSpec(spec)).not.toBeNull();
    }
  });
});
