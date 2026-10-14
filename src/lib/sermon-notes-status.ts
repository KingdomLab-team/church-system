/**
 * Plain-language status for a sermon's AI notes.
 *
 * Most "failures" are not failures: the YouTube video simply has no captions,
 * so there is no transcript to write notes from. Shown raw, every such sermon
 * read as a red "NOTES FAILED" with a technical message, and a church admin
 * reasonably concluded the system was broken.
 */
const NO_CAPTIONS =
  /transcript(s)? (is |are )?disabled|no transcripts? (is |are )?available|could not (retrieve|find) a transcript|captions? (are |is )?(disabled|unavailable)/i;

export function isNoCaptionsError(message: string | null | undefined): boolean {
  return Boolean(message && NO_CAPTIONS.test(message));
}

export const NO_CAPTIONS_HELP =
  "This YouTube video has no captions, so notes can't be written automatically. Turn on captions in YouTube and try again, or add notes by hand.";
