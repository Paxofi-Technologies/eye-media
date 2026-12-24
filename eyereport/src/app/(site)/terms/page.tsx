import type { Metadata } from 'next'

export const metadata: Metadata = { title: 'Terms and privacy' }

// DRAFT for the lawyer's review (decisions D18 and D25): plain facts about what EyeReport does with reports and
// personal details. Bump TERMS_VERSION in src/lib/citizen-validation.ts when the approved wording replaces this.
export default function Terms() {
  return (
    <div className="wrap narrow section-pad prose">
      <p className="kicker">Draft — under legal review</p>
      <h1 style={{ fontWeight: 800 }}>EyeReport terms and privacy notice</h1>

      <h2>Your account</h2>
      <p>
        To send reports you create an account with your name, phone number and email address. You sign in with your phone number and a code we
        email to you. Keep your email account secure: anyone who can read it can sign in as you.
      </p>

      <h2>Who sees your details</h2>
      <p>
        Your name, phone number and email are seen only by Eye Media staff who review reports, so they can contact you if they need more
        information. They are never published and never sent to Eye TV or any other platform with your report.
      </p>

      <h2>Your reports</h2>
      <p>
        Every report is reviewed by our editors before it is published. We may edit it for clarity, safety or the law, or decide not to publish
        it. Only send what you saw or recorded yourself, and do not put yourself or others in danger to get it.
      </p>
      <p>
        By sending a report you allow Eye Media Group to publish it, and its photos and videos, on EyeReport and on the other Eye Media
        platforms, including broadcast and rebroadcast on the Eye TV channel.
      </p>

      <h2>How long we keep it</h2>
      <p>
        Reports we decide not to publish are deleted one year after that decision, with their photos, videos and messages. Your
        other reports and your account are kept until you ask us to delete them, or until we publish a retention period for them on
        this page.
      </p>

      <h2>Contact</h2>
      <p>To ask what we hold about you, or to have it corrected or deleted, reply to any email from EyeReport.</p>
    </div>
  )
}
