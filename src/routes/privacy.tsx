import { createFileRoute } from "@tanstack/react-router";
import { PublicLayout, PageHero } from "@/components/site/PublicLayout";
import { seoLinks } from "@/lib/seo";
import { useChurchSettings } from "@/hooks/useChurchSettings";

export const Route = createFileRoute("/privacy")({
  head: () => ({
    meta: [
      { title: "Privacy Policy" },
      {
        name: "description",
        content:
          "How we collect, use, and protect your personal information, including phone numbers used for our SMS program.",
      },
      ...seoLinks("/privacy").meta,
    ],
    links: seoLinks("/privacy").links,
  }),
  component: PrivacyPage,
});

function PrivacyPage() {
  const church = useChurchSettings();
  return (
    <PublicLayout>
      <PageHero
        eyebrow="Legal"
        title="Privacy Policy"
        subtitle="How we collect, use, and protect your information."
      />
      <article className="prose prose-slate mx-auto max-w-3xl px-4 pb-20 md:px-6 prose-headings:font-display prose-headings:text-primary prose-a:text-primary">
        {church.content.legalEffectiveDate ? (
          <p className="text-sm text-muted-foreground">
            <strong>Effective date:</strong> {church.content.legalEffectiveDate}
          </p>
        ) : null}

        <p>
          {church.name} ("we", "us", "our") respects your privacy. This Privacy Policy explains how
          we collect, use, and protect the personal information you give us through our website,
          church app, and SMS (text-message) program.
        </p>

        <h2>1. Information We Collect</h2>
        <ul>
          <li>
            <strong>Contact information</strong> you provide (name, email address, phone number,
            mailing address).
          </li>
          <li>
            <strong>Account information</strong> if you create an account in the church app (sign-in
            email, profile details, household, ministry interests).
          </li>
          <li>
            <strong>Giving and registration records</strong> when you donate or register for an
            event or program.
          </li>
          <li>
            <strong>Pastoral-care requests</strong> you submit through our prayer or assistance
            forms.
          </li>
          <li>
            <strong>SMS opt-in records</strong> — the date, time, and form on which you consented to
            receive text messages, plus the exact disclosure text shown to you at that time.
          </li>
        </ul>

        <h2>2. How We Use Your Information</h2>
        <ul>
          <li>
            To send you the messages, ministry updates, or pastoral follow-up you have requested.
          </li>
          <li>To process donations, event registrations, and check-ins.</li>
          <li>To operate, secure, and improve the church website and app.</li>
          <li>To respond to inquiries and provide pastoral care.</li>
          <li>To meet legal, accounting, or denominational reporting obligations.</li>
        </ul>

        <h2>3. SMS Program — Phone Numbers and Text Messaging</h2>
        <p>
          When you provide your phone number and opt in, we may send you recurring text messages
          including event reminders, service updates, prayer-request notifications, program updates,
          and one-time passcodes.
          <strong> Message frequency varies. Message and data rates may apply.</strong>
        </p>
        <p>
          You can opt out at any time by replying <strong>STOP</strong> to any message; we will send
          a single confirmation reply. For help, reply <strong>HELP</strong> or contact us at{" "}
          {church.phone} or {church.email}.
        </p>
        <p>
          <strong>
            Mobile opt-in data and consent are never shared with any third parties or affiliates for
            marketing or promotional purposes.
          </strong>{" "}
          We do not sell, rent, or lease phone numbers or SMS opt-in data to anyone, and your phone
          number will not be transferred to any third party for their own marketing.
        </p>

        <h2>4. Push Notifications from the Church App</h2>
        <p>
          If you add our church app to your phone and turn on notifications, your device asks for
          your permission once. We then store a device token so we can send announcements, updates
          about groups you belong to, and confirmations for serving and children&apos;s check-in.
          You choose which categories you receive, and you can turn notifications off for a device
          at any time from the app&apos;s &quot;Notifications&quot; screen or your phone&apos;s
          settings. Device tokens that stop working are deleted automatically. We never use push
          notifications for advertising and never share device tokens with anyone.
        </p>

        <h2>5. How We Share Information</h2>
        <p>
          We share personal information only with service providers that help us operate the church
          (for example, our email and SMS delivery providers, our payment processor, and our hosting
          provider). These providers are contractually bound to use your information only to provide
          services to us. We may also disclose information when required by law.
        </p>
        <p>
          We will <strong>never sell</strong> your personal information.
        </p>

        <h2>6. Member Directory</h2>
        <p>
          Signed-in members and staff can view profile information you choose to publish in the
          directory. You control what is shown (phone, email, mailing address, social links) from
          your profile in the app.
        </p>

        <h2>7. Data Retention</h2>
        <p>
          We retain your information while you have an active relationship with the church and as
          long as needed for the purposes described above, including legal and accounting
          record-keeping. SMS opt-in and opt-out records are retained for at least four (4) years to
          comply with mobile-carrier and regulatory requirements. You may request deletion of your
          account at any time from your profile in the app.
        </p>

        <h2>8. Security</h2>
        <p>
          We use industry-standard safeguards (encryption in transit, role-based access controls,
          audit logs) to protect your information. No system is perfectly secure; please use a
          strong, unique password for your account.
        </p>

        <h2>9. Children</h2>
        <p>
          The app is intended for adults. Children's check-in information is provided by a parent or
          guardian and is used only for the safe operation of children's ministry programs.
        </p>

        <h2>10. Your Choices</h2>
        <ul>
          <li>Update your contact info or directory privacy from your profile in the app.</li>
          <li>
            Manage email, text-message, and push-notification preferences from the app's
            "Notifications" page.
          </li>
          <li>
            Reply <strong>STOP</strong> to any text to unsubscribe from SMS.
          </li>
          <li>Click "Unsubscribe" in any email to stop newsletters.</li>
          <li>
            Email <a href={`mailto:${church.email}`}>{church.email}</a> to access, correct, or
            delete your information.
          </li>
        </ul>

        <h2>11. Changes to This Policy</h2>
        <p>
          We may update this Privacy Policy from time to time. Material changes will be posted on
          this page with a new effective date.
        </p>

        <h2>12. Contact</h2>
        <address className="not-italic">
          {church.name}
          <br />
          {church.address}
          <br />
          {church.mailingAddress && (
            <>
              {church.mailingAddress}
              <br />
            </>
          )}
          {church.phone}
          <br />
          {church.email}
        </address>
      </article>
    </PublicLayout>
  );
}
