import {
  User,
  ClipboardList,
  BookOpen,
  Calendar,
  Play,
  Bell,
  Baby,
  Heart,
  Home,
  UserPlus,
  CalendarCheck,
} from "lucide-react";
import type { AppSection } from "@/lib/app-settings";

export interface MoreItem {
  to:
    | "/app/profile"
    | "/app/children"
    | "/app/giving"
    | "/app/households"
    | "/app/preferences"
    | "/app/invite"
    | "/app/reservations"
    | "/app/sermon-notes"
    | "/app/events"
    | "/app/sermons"
    | "/app/install"
    | "/app/inbox"
    | "/app/schedule"
    | "/app/registrations"
    | "/app/forms";
  label: string;
  help?: string;
  icon: typeof User;
  section?: AppSection;
  /**
   * Runtime product flag this screen belongs to. Hidden entirely when the flag
   * is off, so a church that does not use worship scheduling never sees a menu
   * row leading to an empty screen.
   */
  feature?: "services";
}

/** The More tab menu. Extended as app screens land. */
export const MORE_MENU: { account: MoreItem[]; browse: MoreItem[] } = {
  account: [
    {
      to: "/app/profile",
      label: "My profile",
      help: "Contact info, household, directory privacy",
      icon: User,
    },
    {
      to: "/app/children",
      label: "My children",
      help: "Children, pickups, and parent links",
      icon: Baby,
      section: "checkin",
    },
    {
      to: "/app/giving",
      label: "My giving",
      help: "History, receipts, and statements",
      icon: Heart,
      section: "give",
    },
    {
      to: "/app/inbox",
      label: "Inbox",
      help: "Announcements from the church",
      icon: Bell,
      section: "inbox",
    },
    {
      to: "/app/preferences",
      label: "Notifications & preferences",
      help: "Push, email, and text choices",
      icon: Bell,
    },
    {
      to: "/app/households",
      label: "Households directory",
      help: "Members and staff only",
      icon: Home,
      section: "directory",
    },
    {
      to: "/app/registrations",
      label: "My registrations",
      help: "Events you have signed up for, and your check-in code",
      icon: ClipboardList,
      section: "events",
    },
    {
      to: "/app/schedule",
      label: "My schedule",
      help: "When you are serving, and dates you are away",
      icon: CalendarCheck,
      feature: "services",
    },
    { to: "/app/invite", label: "Invite a friend", icon: UserPlus },
  ],
  browse: [
    { to: "/app/events", label: "Events & calendar", icon: Calendar, section: "events" },
    { to: "/app/sermons", label: "Sermons", icon: Play, section: "sermons" },
    { to: "/app/sermon-notes", label: "Sermon notes library", icon: BookOpen, section: "sermons" },
    { to: "/app/reservations", label: "Facility reservations", icon: CalendarCheck },
    {
      to: "/app/forms",
      label: "Forms & sign-ups",
      help: "Fill out church forms",
      icon: ClipboardList,
    },
  ],
};
