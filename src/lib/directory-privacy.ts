/**
 * Who may see an address in the member directory (SEC-07).
 *
 * This exists because the rule used to live in two places that disagreed. The
 * people directory honoured `share_address_in_directory` for the profile's own
 * address field and returned `household_address` unconditionally beside it, and
 * the household directory never consulted the setting at all. A privacy
 * checkbox that one view respects and another ignores is not a privacy control,
 * it is a promise the product breaks.
 *
 * Both views now call these two functions, so the rule can only be wrong in one
 * place.
 */

/** A person's own address line, as shown in the people directory. */
export function canSeeMemberAddress(opts: {
  viewerIsStaff: boolean;
  /** The subject's `share_address_in_directory`. */
  subjectSharesAddress: boolean;
}): boolean {
  // Staff see the directory for operational reasons: pastoral visits, mailings,
  // knowing where a family lives when something happens. A display preference
  // is not an access-control boundary against the church office.
  return opts.viewerIsStaff || opts.subjectSharesAddress;
}

/**
 * A household's address, which is one address shared by several residents.
 *
 * It is shown only when EVERY member has opted in. An address cannot be
 * disclosed over one resident's objection just because a housemate agreed, and
 * the person most likely to have switched the setting off is the one with the
 * strongest reason to want it off.
 */
export function canSeeHouseholdAddress(opts: {
  viewerIsStaff: boolean;
  /** `share_address_in_directory` for every profile on the household. */
  memberSharePreferences: boolean[];
}): boolean {
  if (opts.viewerIsStaff) return true;
  // A household with no profiles on it has nobody to have consented. Treat the
  // absence of consent as absence of consent.
  if (opts.memberSharePreferences.length === 0) return false;
  return opts.memberSharePreferences.every(Boolean);
}
