import { useEffect, useState } from "react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { toast } from "sonner";
import { isAddressComplete } from "@/lib/address";
import { Users } from "lucide-react";
import { SmsConsentCheckbox } from "@/components/site/SmsConsentDisclosure";
import { buildSmsConsentText } from "@/lib/sms-consent";
import { useChurchSettings } from "@/hooks/useChurchSettings";

interface ProfileRow {
  id: string;
  first_name: string | null;
  last_name: string | null;
  phone: string | null;
  affiliation: string;
  date_of_birth: string | null;
  share_dob_in_directory: boolean;
  home_address_line1: string | null;
  home_address_line2: string | null;
  home_city: string | null;
  home_state: string | null;
  home_postal_code: string | null;
  mailing_address_line1: string | null;
  mailing_address_line2: string | null;
  mailing_city: string | null;
  mailing_state: string | null;
  mailing_postal_code: string | null;
  mailing_same_as_home: boolean | null;
  household_id: string | null;
  sunday_school_program_id: string | null;
  share_phone_in_directory: boolean;
  share_email_in_directory: boolean;
  share_address_in_directory: boolean;
  share_socials_in_directory: boolean;
  facebook_url: string | null;
  instagram_url: string | null;
  x_url: string | null;
  linkedin_url: string | null;
  youtube_url: string | null;
  tiktok_url: string | null;
  website_url: string | null;
  sms_consent_at: string | null;
}

interface HouseholdMember {
  id: string;
  first_name: string | null;
  last_name: string | null;
  affiliation: string;
}

interface SundaySchoolOption {
  id: string;
  title: string;
  audience: string | null;
}

const AFFILIATION_LABELS: Record<string, string> = {
  visitor: "Visitor",
  attendee: "Regular attendee",
  interested: "Interested in membership",
  member_pending: "Member (pending certification)",
  member: "Member",
  declined: "Declined",
};

function normalizeUrl(v: string): string | null {
  const t = v.trim();
  if (!t) return null;
  if (/^https?:\/\//i.test(t)) return t;
  return `https://${t}`;
}

export function ProfileForm({ userId }: { userId: string }) {
  const church = useChurchSettings();
  const smsConsentText = buildSmsConsentText(church.name, church.phone);
  const [profile, setProfile] = useState<ProfileRow | null>(null);
  const [household, setHousehold] = useState<HouseholdMember[]>([]);
  const [classes, setClasses] = useState<SundaySchoolOption[]>([]);
  const [classId, setClassId] = useState<string>("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [mailingSameAsHome, setMailingSameAsHome] = useState(true);

  async function load() {
    setLoading(true);
    const [{ data }, { data: cls }] = await Promise.all([
      supabase
        .from("profiles")
        .select(
          "id, first_name, last_name, phone, affiliation, date_of_birth, share_dob_in_directory, home_address_line1, home_address_line2, home_city, home_state, home_postal_code, mailing_address_line1, mailing_address_line2, mailing_city, mailing_state, mailing_postal_code, mailing_same_as_home, household_id, sunday_school_program_id, share_phone_in_directory, share_email_in_directory, share_address_in_directory, share_socials_in_directory, facebook_url, instagram_url, x_url, linkedin_url, youtube_url, tiktok_url, website_url, sms_consent_at",
        )
        .eq("id", userId)
        .maybeSingle(),
      supabase
        .from("programs")
        .select("id, title, audience")
        .eq("kind", "sunday_school")
        .eq("is_active", true)
        .order("display_order")
        .order("title"),
    ]);
    const p = (data as ProfileRow | null) ?? null;
    setProfile(p);
    setClassId(p?.sunday_school_program_id ?? "");
    setMailingSameAsHome(p?.mailing_same_as_home !== false);
    setClasses((cls as SundaySchoolOption[]) ?? []);

    if (data?.household_id) {
      const { data: members } = await supabase
        .from("profiles")
        .select("id, first_name, last_name, affiliation")
        .eq("household_id", data.household_id)
        .neq("id", userId);
      setHousehold((members as HouseholdMember[]) ?? []);
    } else {
      setHousehold([]);
    }
    setLoading(false);
  }

  useEffect(() => {
    void load();
  }, [userId]);

  async function onSave(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!profile) return;
    const fd = new FormData(e.currentTarget);
    const phone = String(fd.get("phone") || "") || null;
    const smsConsentChecked = fd.get("sms_consent") === "on";

    const home = {
      home_address_line1: String(fd.get("home_address_line1") || "") || null,
      home_address_line2: String(fd.get("home_address_line2") || "") || null,
      home_city: String(fd.get("home_city") || "") || null,
      home_state: String(fd.get("home_state") || "") || null,
      home_postal_code: String(fd.get("home_postal_code") || "") || null,
    };

    const mailing = mailingSameAsHome
      ? {
          mailing_same_as_home: true,
          mailing_address_line1: null,
          mailing_address_line2: null,
          mailing_city: null,
          mailing_state: null,
          mailing_postal_code: null,
        }
      : {
          mailing_same_as_home: false,
          mailing_address_line1: String(fd.get("mailing_address_line1") || "") || null,
          mailing_address_line2: String(fd.get("mailing_address_line2") || "") || null,
          mailing_city: String(fd.get("mailing_city") || "") || null,
          mailing_state: String(fd.get("mailing_state") || "") || null,
          mailing_postal_code: String(fd.get("mailing_postal_code") || "") || null,
        };

    const updated = {
      first_name: String(fd.get("first_name") || ""),
      last_name: String(fd.get("last_name") || ""),
      phone,
      date_of_birth: String(fd.get("date_of_birth") || "") || null,
      share_dob_in_directory: fd.get("share_dob_in_directory") === "on",
      ...home,
      ...mailing,
      share_phone_in_directory: fd.get("share_phone_in_directory") === "on",
      share_email_in_directory: fd.get("share_email_in_directory") === "on",
      share_address_in_directory: fd.get("share_address_in_directory") === "on",
      share_socials_in_directory: fd.get("share_socials_in_directory") === "on",
      facebook_url: normalizeUrl(String(fd.get("facebook_url") || "")),
      instagram_url: normalizeUrl(String(fd.get("instagram_url") || "")),
      x_url: normalizeUrl(String(fd.get("x_url") || "")),
      linkedin_url: normalizeUrl(String(fd.get("linkedin_url") || "")),
      youtube_url: normalizeUrl(String(fd.get("youtube_url") || "")),
      tiktok_url: normalizeUrl(String(fd.get("tiktok_url") || "")),
      website_url: normalizeUrl(String(fd.get("website_url") || "")),
    };
    setSaving(true);

    // Record (or clear) SMS consent based on the checkbox + phone presence.
    const consentPatch: Record<string, string | null> = {};
    if (phone && smsConsentChecked && !profile.sms_consent_at) {
      consentPatch.sms_consent_at = new Date().toISOString();
      consentPatch.sms_consent_source = "portal_profile_form";
      consentPatch.sms_consent_text = smsConsentText;
    } else if (!phone || !smsConsentChecked) {
      // Clearing the checkbox or removing the phone revokes future SMS consent.
      if (profile.sms_consent_at) {
        consentPatch.sms_consent_at = null;
        consentPatch.sms_consent_source = null;
        consentPatch.sms_consent_text = null;
      }
    }

    const { error } = await supabase
      .from("profiles")
      .update({ ...updated, ...consentPatch, sunday_school_program_id: classId || null })
      .eq("id", userId);

    // If consent was just revoked, also turn off the SMS preference toggles.
    if (consentPatch.sms_consent_at === null && profile.sms_consent_at) {
      await supabase
        .from("communication_preferences")
        .update({ sms_all: false, sms_prayer_requests: false, sms_program_updates: false })
        .eq("user_id", userId);
    }

    setSaving(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success("Profile saved");
    await load();
  }

  if (loading) return <div className="text-sm text-muted-foreground">Loading profile…</div>;
  if (!profile) return null;

  const homeParts = {
    line1: profile.home_address_line1,
    line2: profile.home_address_line2,
    city: profile.home_city,
    state: profile.home_state,
    postal_code: profile.home_postal_code,
  };
  const showAddressNudge =
    (profile.affiliation === "member_pending" ||
      profile.affiliation === "interested" ||
      profile.affiliation === "member") &&
    !isAddressComplete(homeParts);

  return (
    <div className="space-y-6">
      <div className="rounded-xl border border-border bg-card p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-display text-2xl text-primary">My Profile</h2>
          <span className="rounded-full bg-accent px-3 py-1 text-xs uppercase tracking-wider text-muted-foreground">
            {AFFILIATION_LABELS[profile.affiliation] ?? profile.affiliation}
          </span>
        </div>

        {showAddressNudge && (
          <div className="mt-4 rounded-md border border-gold/40 bg-gold/10 p-3 text-sm text-foreground">
            Please add your mailing address so we can connect you with other household members.
          </div>
        )}

        <form className="mt-5 grid gap-4" onSubmit={onSave}>
          <div className="grid gap-3 md:grid-cols-2">
            <div>
              <Label htmlFor="first_name">First name</Label>
              <Input
                id="first_name"
                name="first_name"
                defaultValue={profile.first_name ?? ""}
                required
              />
            </div>
            <div>
              <Label htmlFor="last_name">Last name</Label>
              <Input
                id="last_name"
                name="last_name"
                defaultValue={profile.last_name ?? ""}
                required
              />
            </div>
          </div>
          <div className="grid gap-3 md:grid-cols-2">
            <div>
              <Label htmlFor="phone">Phone</Label>
              <Input id="phone" name="phone" type="tel" defaultValue={profile.phone ?? ""} />
            </div>
            <div>
              <Label htmlFor="date_of_birth">Date of birth</Label>
              <Input
                id="date_of_birth"
                name="date_of_birth"
                type="date"
                defaultValue={profile.date_of_birth ?? ""}
              />
              <label className="mt-1.5 flex items-center gap-2 text-xs text-muted-foreground">
                <input
                  type="checkbox"
                  name="share_dob_in_directory"
                  defaultChecked={profile.share_dob_in_directory}
                  className="h-3.5 w-3.5 rounded border-border"
                />
                Show my birthday (month &amp; day) in the member directory
              </label>
            </div>
          </div>

          <SmsConsentCheckbox defaultChecked={!!profile.sms_consent_at} />
          {profile.sms_consent_at && (
            <p className="-mt-2 text-[11px] text-muted-foreground">
              SMS consent on file since {new Date(profile.sms_consent_at).toLocaleDateString()}.
              Uncheck and save to revoke.
            </p>
          )}

          <div className="rounded-md border border-border bg-accent/20 p-4">
            <div className="font-medium text-primary">Home address</div>
            <p className="mt-1 text-xs text-muted-foreground">
              Members at the same address are linked as a household.
            </p>
            <div className="mt-3 grid gap-3">
              <Input
                name="home_address_line1"
                placeholder="Street address"
                defaultValue={profile.home_address_line1 ?? ""}
              />
              <Input
                name="home_address_line2"
                placeholder="Apt / Suite / Unit (optional)"
                defaultValue={profile.home_address_line2 ?? ""}
              />
              <div className="grid gap-3 md:grid-cols-3">
                <Input name="home_city" placeholder="City" defaultValue={profile.home_city ?? ""} />
                <Input
                  name="home_state"
                  placeholder="State"
                  defaultValue={profile.home_state ?? ""}
                  maxLength={20}
                />
                <Input
                  name="home_postal_code"
                  placeholder="ZIP"
                  defaultValue={profile.home_postal_code ?? ""}
                  maxLength={10}
                />
              </div>
            </div>
          </div>

          <div className="rounded-md border border-border bg-accent/20 p-4">
            <div className="flex items-center justify-between gap-2">
              <div className="font-medium text-primary">Mailing address</div>
              <label className="flex items-center gap-2 text-xs text-muted-foreground">
                <input
                  type="checkbox"
                  checked={mailingSameAsHome}
                  onChange={(e) => setMailingSameAsHome(e.target.checked)}
                  className="h-3.5 w-3.5 rounded border-border"
                />
                Same as home address
              </label>
            </div>
            {!mailingSameAsHome && (
              <div className="mt-3 grid gap-3">
                <p className="text-xs text-muted-foreground">
                  Used for newsletters and printed mailings. Also considered when linking
                  households.
                </p>
                <Input
                  name="mailing_address_line1"
                  placeholder="Street address"
                  defaultValue={profile.mailing_address_line1 ?? ""}
                />
                <Input
                  name="mailing_address_line2"
                  placeholder="Apt / Suite / Unit / PO Box (optional)"
                  defaultValue={profile.mailing_address_line2 ?? ""}
                />
                <div className="grid gap-3 md:grid-cols-3">
                  <Input
                    name="mailing_city"
                    placeholder="City"
                    defaultValue={profile.mailing_city ?? ""}
                  />
                  <Input
                    name="mailing_state"
                    placeholder="State"
                    defaultValue={profile.mailing_state ?? ""}
                    maxLength={20}
                  />
                  <Input
                    name="mailing_postal_code"
                    placeholder="ZIP"
                    defaultValue={profile.mailing_postal_code ?? ""}
                    maxLength={10}
                  />
                </div>
              </div>
            )}
          </div>

          <div>
            <Label>Sunday School class</Label>
            <Select
              value={classId || "__none__"}
              onValueChange={(v) => setClassId(v === "__none__" ? "" : v)}
            >
              <SelectTrigger>
                <SelectValue placeholder="Select a class…" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="__none__">I don't attend a class</SelectItem>
                {classes.map((c) => (
                  <SelectItem key={c.id} value={c.id}>
                    {c.title}
                    {c.audience ? ` — ${c.audience}` : ""}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>

          <div className="rounded-md border border-border bg-accent/20 p-4">
            <div className="font-medium text-primary">Social media & website</div>
            <p className="mt-1 text-xs text-muted-foreground">
              Optional. Add the full URL or just the handle/domain — we'll add https:// for you.
            </p>
            <div className="mt-3 grid gap-3 md:grid-cols-2">
              <div>
                <Label htmlFor="facebook_url" className="text-xs">
                  Facebook
                </Label>
                <Input
                  id="facebook_url"
                  name="facebook_url"
                  defaultValue={profile.facebook_url ?? ""}
                  placeholder="facebook.com/yourname"
                />
              </div>
              <div>
                <Label htmlFor="instagram_url" className="text-xs">
                  Instagram
                </Label>
                <Input
                  id="instagram_url"
                  name="instagram_url"
                  defaultValue={profile.instagram_url ?? ""}
                  placeholder="instagram.com/yourname"
                />
              </div>
              <div>
                <Label htmlFor="x_url" className="text-xs">
                  X (Twitter)
                </Label>
                <Input
                  id="x_url"
                  name="x_url"
                  defaultValue={profile.x_url ?? ""}
                  placeholder="x.com/yourname"
                />
              </div>
              <div>
                <Label htmlFor="linkedin_url" className="text-xs">
                  LinkedIn
                </Label>
                <Input
                  id="linkedin_url"
                  name="linkedin_url"
                  defaultValue={profile.linkedin_url ?? ""}
                  placeholder="linkedin.com/in/yourname"
                />
              </div>
              <div>
                <Label htmlFor="youtube_url" className="text-xs">
                  YouTube
                </Label>
                <Input
                  id="youtube_url"
                  name="youtube_url"
                  defaultValue={profile.youtube_url ?? ""}
                  placeholder="youtube.com/@yourname"
                />
              </div>
              <div>
                <Label htmlFor="tiktok_url" className="text-xs">
                  TikTok
                </Label>
                <Input
                  id="tiktok_url"
                  name="tiktok_url"
                  defaultValue={profile.tiktok_url ?? ""}
                  placeholder="tiktok.com/@yourname"
                />
              </div>
              <div className="md:col-span-2">
                <Label htmlFor="website_url" className="text-xs">
                  Personal website
                </Label>
                <Input
                  id="website_url"
                  name="website_url"
                  defaultValue={profile.website_url ?? ""}
                  placeholder="example.com"
                />
              </div>
            </div>
          </div>

          <div className="rounded-md border border-border bg-accent/20 p-4">
            <div className="font-medium text-primary">Member directory privacy</div>
            <p className="mt-1 text-xs text-muted-foreground">
              Other signed-in members and staff can always see your name, photo, household, classes,
              and ministries. Choose what contact info to share.
            </p>
            <div className="mt-3 space-y-2">
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  name="share_phone_in_directory"
                  defaultChecked={profile.share_phone_in_directory}
                  className="h-4 w-4 rounded border-border"
                />
                Share my phone number in the directory
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  name="share_email_in_directory"
                  defaultChecked={profile.share_email_in_directory}
                  className="h-4 w-4 rounded border-border"
                />
                Share my email address in the directory
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  name="share_address_in_directory"
                  defaultChecked={profile.share_address_in_directory}
                  className="h-4 w-4 rounded border-border"
                />
                Share my mailing address in the directory
              </label>
              <label className="flex items-center gap-2 text-sm">
                <input
                  type="checkbox"
                  name="share_socials_in_directory"
                  defaultChecked={profile.share_socials_in_directory}
                  className="h-4 w-4 rounded border-border"
                />
                Share my social media links in the directory
              </label>
            </div>
          </div>

          <div className="flex justify-end">
            <Button type="submit" disabled={saving} variant="hero">
              {saving ? "Saving…" : "Save profile"}
            </Button>
          </div>
        </form>
      </div>

      <div className="rounded-xl border border-border bg-card p-6">
        <div className="flex items-center gap-2">
          <Users className="h-4 w-4 text-gold" />
          <h3 className="font-display text-lg text-primary">My Household</h3>
        </div>
        {!profile.household_id ? (
          <p className="mt-2 text-sm text-muted-foreground">
            Add your mailing address above to be linked with other household members.
          </p>
        ) : household.length === 0 ? (
          <p className="mt-2 text-sm text-muted-foreground">
            No other household members yet. Anyone else who registers with the same address will
            appear here.
          </p>
        ) : (
          <ul className="mt-3 divide-y divide-border">
            {household.map((m) => (
              <li key={m.id} className="flex items-center justify-between py-2 text-sm">
                <span className="font-medium">
                  {[m.first_name, m.last_name].filter(Boolean).join(" ") || "(unnamed)"}
                </span>
                <span className="text-xs text-muted-foreground">
                  {AFFILIATION_LABELS[m.affiliation] ?? m.affiliation}
                </span>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
