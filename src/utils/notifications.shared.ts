export type TriggerKey =
  | "assistance.prayer"
  | "assistance.financial"
  | "assistance.resource"
  | "facility_rental"
  | "membership_request"
  | "friend_invite"
  | "checkout_override"
  | "form_submission"
  | "workflow_assigned"
  | "workflow_overdue"
  | "background_check_expiring";

export const ALL_TRIGGER_KEYS: TriggerKey[] = [
  "assistance.prayer",
  "assistance.financial",
  "assistance.resource",
  "facility_rental",
  "membership_request",
  "friend_invite",
  "checkout_override",
  "form_submission",
  "workflow_assigned",
  "workflow_overdue",
  "background_check_expiring",
];

export const TRIGGER_LABELS: Record<TriggerKey, string> = {
  "assistance.prayer": "Prayer request",
  "assistance.financial": "Financial assistance request",
  "assistance.resource": "Resource assistance request",
  facility_rental: "Facility rental request",
  membership_request: "Membership request",
  friend_invite: "Friend invite sent",
  checkout_override: "Child check-out override",
  form_submission: "Form submission (any form)",
  workflow_assigned: "Workflow card assigned to me",
  workflow_overdue: "Workflow card overdue",
  background_check_expiring: "Background check expiring or expired",
};

/**
 * Where a staff push notification for each trigger should open. The admin
 * pages are outside the app scope, so the notification opens the app Home
 * and the person taps through; the email carries the direct admin link.
 */
export const TRIGGER_APP_PATHS: Partial<Record<TriggerKey, string>> = {
  checkout_override: "/app",
  membership_request: "/app",
};
