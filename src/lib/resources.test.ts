import { describe, expect, it } from "vitest";
import {
  DEFAULT_RESOURCES_TITLE,
  hasResources,
  MAX_RESOURCE_LINKS,
  parseResourceLinks,
  resolveResources,
  serializeResourceLinks,
} from "./resources";

describe("parseResourceLinks", () => {
  it("reads well-formed rows", () => {
    const raw = JSON.stringify([
      { label: "Help centre", url: "https://example.org/help", description: "How-tos" },
    ]);
    expect(parseResourceLinks(raw)).toEqual([
      { label: "Help centre", url: "https://example.org/help", description: "How-tos" },
    ]);
  });

  it("returns nothing rather than throwing on rubbish", () => {
    expect(parseResourceLinks(null)).toEqual([]);
    expect(parseResourceLinks("")).toEqual([]);
    expect(parseResourceLinks("not json")).toEqual([]);
    expect(parseResourceLinks('{"not":"an array"}')).toEqual([]);
    expect(parseResourceLinks("[1, 2, null]")).toEqual([]);
  });

  it("drops anything that is not an http(s) link", () => {
    const raw = JSON.stringify([
      { label: "Bad", url: "javascript:alert(1)" },
      { label: "Also bad", url: "data:text/html,hi" },
      { label: "Fine", url: "http://example.org" },
    ]);
    expect(parseResourceLinks(raw)).toEqual([
      { label: "Fine", url: "http://example.org", description: "" },
    ]);
  });

  it("falls back to the URL when no label was given", () => {
    expect(parseResourceLinks('[{"url":"https://example.org"}]')[0].label).toBe(
      "https://example.org",
    );
  });

  it("caps the number of rows", () => {
    const many = JSON.stringify(
      Array.from({ length: 30 }, (_, i) => ({ label: `L${i}`, url: `https://example.org/${i}` })),
    );
    expect(parseResourceLinks(many)).toHaveLength(MAX_RESOURCE_LINKS);
  });
});

describe("serializeResourceLinks", () => {
  it("round-trips through parse", () => {
    const links = [{ label: "A", url: "https://a.example", description: "first" }];
    expect(parseResourceLinks(serializeResourceLinks(links))).toEqual(links);
  });
  it("stores an empty string when nothing valid is left, so the panel hides", () => {
    expect(serializeResourceLinks([{ label: "x", url: "nope", description: "" }])).toBe("");
    expect(serializeResourceLinks([])).toBe("");
  });
  it("trims whitespace the admin pasted in", () => {
    expect(
      serializeResourceLinks([
        { label: "  A  ", url: "  https://a.example  ", description: " d " },
      ]),
    ).toBe(JSON.stringify([{ label: "A", url: "https://a.example", description: "d" }]));
  });
});

describe("resolveResources", () => {
  it("is empty and generic out of the box — no vendor is baked in", () => {
    const r = resolveResources({});
    expect(r.title).toBe(DEFAULT_RESOURCES_TITLE);
    expect(r.description).toBe("");
    expect(r.links).toEqual([]);
    expect(hasResources(r)).toBe(false);
  });

  it("takes whatever the church put in", () => {
    const r = resolveResources({
      "resources.title": "Staff training",
      "resources.description": "Start here on your first week.",
      "resources.links": '[{"label":"Course","url":"https://example.org/course"}]',
    });
    expect(r.title).toBe("Staff training");
    expect(r.links).toHaveLength(1);
    expect(hasResources(r)).toBe(true);
  });

  it("shows the panel for a description alone", () => {
    expect(hasResources(resolveResources({ "resources.description": "Call the office." }))).toBe(
      true,
    );
  });
});
