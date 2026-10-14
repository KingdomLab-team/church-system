import { describe, expect, it } from "vitest";
import { isNoCaptionsError } from "./sermon-notes-status";

describe("isNoCaptionsError", () => {
  it("recognises the YouTube 'captions off' errors", () => {
    expect(
      isNoCaptionsError(
        "Transcript: [YoutubeTranscript] 🚨 Transcript is disabled on this video (cXTkPgXzToI)",
      ),
    ).toBe(true);
    expect(isNoCaptionsError("No transcripts are available for this video")).toBe(true);
    expect(isNoCaptionsError("Could not retrieve a transcript for the video")).toBe(true);
  });

  it("leaves real failures alone, so they still show as errors", () => {
    expect(isNoCaptionsError("LLM request failed: 401 invalid API key")).toBe(false);
    expect(isNoCaptionsError("timeout")).toBe(false);
    expect(isNoCaptionsError(null)).toBe(false);
    expect(isNoCaptionsError("")).toBe(false);
  });
});
