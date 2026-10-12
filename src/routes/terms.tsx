import { createFileRoute, Link } from "@tanstack/react-router";
import { PublicLayout, PageHero } from "@/components/site/PublicLayout";
import { seoLinks } from "@/lib/seo";
import { useChurchSettings } from "@/hooks/useChurchSettings";

export const Route = createFileRoute("/terms")({
  head: () => ({
    meta: [
      { title: "Terms of Service" },
      {
        name: "description",
        content: "Terms of Service and SMS messaging program terms for our church.",
      },
      ...seoLinks("/terms").meta,
    ],
    links: seoLinks("/terms").links,
  }),
  component: TermsPage,
});

function TermsPage() {
  const church = useChurchSettings();
  return (
    <PublicLayout>
      <PageHero
        eyebrow="Legal"
        title="Terms of Service"
        subtitle="Website and SMS messaging terms."
      />
      <article className="prose prose-slate mx-auto max-w-3xl px-4 pb-20 md:px-6 prose-headings:font-display prose-headings:text-primary prose-a:text-primary">
        {church.content.legalEffectiveDate ? (
          <p className="text-sm text-muted-foreground">
            <strong>Effective date:</strong> {church.content.legalEffectiveDate}
          </p>
        ) : null}

        <p>
          These Terms of Service ("Terms") govern your use of the {church.name} website, member app,
          and our SMS (text-message) program. By using our site or opting in to text messages, you
          agree to these Terms and to our <Link to="/privacy">Privacy Policy</Link>.
        </p>

        <h2>1. Use of the Website &amp; App</h2>
        <p>
          You agree to use the website and app only for lawful purposes and in a way that does not
          infringe the rights of, restrict, or inhibit anyone else's use of them. You are
          responsible for maintaining the confidentiality of your account credentials.
        </p>

        <h2>2. SMS Messaging Program — Terms &amp; Conditions</h2>

        <h3>Program description</h3>
        <p>
          {church.name} operates an SMS program to keep our congregation informed and connected.
          Once you opt in, we may send you messages including:
        </p>
        <ul>
          <li>
            <strong>Transactional alerts</strong> — event registration confirmations, child
            check-in/check-out alerts, service reminders, and other account or activity-related
            updates.
          </li>
          <li>
            <strong>Conversational messages</strong> — replies to your inquiries and direct
            communication from staff or volunteers.
          </li>
          <li>
            <strong>One-Time Passcodes (OTPs)</strong> — security codes for child check-in and
            account verification.
          </li>
        </ul>

        <h3>How to opt in</h3>
        <p>
          You can opt in by entering your phone number and checking the "I agree to receive text
          messages" box on any of our forms (your profile in the app, contact form, or
          prayer/assistance request form), or by giving consent in person to a church
          representative.
        </p>

        <h3>Message frequency</h3>
        <p>
          <strong>Message frequency varies</strong> based on church activity and the programs you
          participate in. You will typically receive fewer than 10 messages per month, but volume
          may be higher around holidays, special events, or for parents using check-in.
        </p>

        <h3>Message and data rates</h3>
        <p>
          <strong>Message and data rates may apply.</strong> {church.name} does not charge you for
          messages, but your mobile carrier may. Check with your carrier for details about your
          plan.
        </p>

        <h3>Opt-out (STOP)</h3>
        <p>
          You can cancel the SMS service at any time. Just text <strong>STOP</strong> (or STOPALL,
          UNSUBSCRIBE, CANCEL, END, or QUIT) to any message. After you send the STOP message, we
          will reply with a confirmation, and you will not receive any further messages from us. To
          opt back in, sign up again from your preferences in the app or text <strong>START</strong>
          .
        </p>

        <h3>Help (HELP)</h3>
        <p>
          For help, text <strong>HELP</strong> to any message you receive from us. You can also call{" "}
          {church.phone} or email <a href={`mailto:${church.email}`}>{church.email}</a>.
        </p>

        <h3>Carrier disclaimer</h3>
        <p>
          Carriers (including but not limited to T-Mobile, AT&amp;T, Verizon, Sprint, and U.S.
          Cellular) are not liable for delayed or undelivered messages.
        </p>

        <h3>Privacy</h3>
        <p>
          See our <Link to="/privacy">Privacy Policy</Link> for how we handle your phone number and
          personal information. We will never share your mobile opt-in data or phone number with any
          third parties or affiliates for marketing or promotional purposes.
        </p>

        <h2>3. Donations</h2>
        <p>
          Donations made through this website are processed by a third-party payment processor and
          are non-refundable except as required by law or our discretion in cases of clear error.
        </p>

        <h2>4. Disclaimers</h2>
        <p>
          The website and app are provided "as is" without warranty of any kind. To the fullest
          extent permitted by law, {church.name} disclaims all warranties, express or implied.
        </p>

        <h2>5. Changes</h2>
        <p>
          We may update these Terms from time to time. Material changes will be posted on this page
          with a new effective date. Continued use of the site or SMS program after changes are
          posted constitutes acceptance.
        </p>

        <h2>6. Contact</h2>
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
