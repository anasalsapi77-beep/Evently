import { Link, Navigate, useParams } from "react-router-dom";
import { ArrowLeft, ShieldCheck, Scale, ReceiptText, Cookie } from "lucide-react";
import "./LegalPage.css";

type LegalSection = { title: string; paragraphs: string[] };
type LegalDocument = { title: string; summary: string; sections: LegalSection[] };

const documents: Record<string, LegalDocument> = {
  privacy: {
    title: "Privacy policy",
    summary: "This draft describes the personal information Evently uses to operate event discovery, booking, payments, and account services. The owner must complete the marked business details and approve the final wording before public launch.",
    sections: [
      { title: "Who operates Evently", paragraphs: ["Operator: [LEGAL ENTITY NAME]. Registered address: [REGISTERED BUSINESS ADDRESS]. Privacy contact: [PRIVACY OR SUPPORT EMAIL]. Replace these fields before publishing this policy."] },
      { title: "Information we process", paragraphs: ["Account information such as name and email address; event details created by organizers; booking quantity, ticket code, booking and payment status; favorites and in-app notification state; and technical information necessary to secure the service.", "Evently does not store full card numbers or card security codes. Card details are collected and processed by Stripe Checkout. Organizers connect their own Stripe accounts; payment and payout information is handled by Stripe and is not exposed to other Evently users."] },
      { title: "Why we use information", paragraphs: ["We use information to create and protect accounts, show events, process bookings, issue tickets, send service messages, manage refunds and event cancellations, provide organizer and administrator tools, prevent misuse, and maintain service security."] },
      { title: "Service providers", paragraphs: ["Evently uses Supabase for authentication, database, and server functions; Stripe for Connect onboarding, checkout, payment processing and refunds; and Resend for transactional email when configured. These providers process information to deliver their services under their respective terms and privacy notices."] },
      { title: "Sharing and visibility", paragraphs: ["A ticket buyer's booking details are available to that buyer and the organizer responsible for the event where needed to run the event. Administrators may access information for moderation, safety, support, and payment/refund operations. Public pages show published event information only."] },
      { title: "Retention and security", paragraphs: ["We retain account, booking, and financial-operation records for as long as needed to operate the service, comply with applicable obligations, resolve disputes, and maintain audit records. The owner must define retention periods and lawful bases with qualified local advice before launch. We use access controls, row-level security, server-only secrets, and payment-provider webhooks to protect the service."] },
      { title: "Your requests", paragraphs: ["For access, correction, deletion, or privacy questions, contact [PRIVACY OR SUPPORT EMAIL]. Some booking, transaction, or audit records may need to be retained when required to complete refunds, resolve disputes, or meet legal obligations."] },
      { title: "Updates", paragraphs: ["Effective date: [EFFECTIVE DATE]. Last reviewed: [DATE]. The operator must update this policy when the service, providers, or applicable requirements change."] },
    ],
  },
  terms: {
    title: "Terms of service",
    summary: "These draft terms describe use of Evently by attendees and organizers. Replace the owner details, resolve the bracketed business-specific terms, and obtain legal review before enabling public sales.",
    sections: [
      { title: "Operator and acceptance", paragraphs: ["Evently is operated by [LEGAL ENTITY NAME] at [REGISTERED BUSINESS ADDRESS]. By creating an account or using the platform, you agree to the final terms published by the operator. Contact: [SUPPORT EMAIL]."] },
      { title: "Platform role", paragraphs: ["Evently provides event discovery, booking, ticketing, and organizer tools. Organizers are responsible for the accuracy of their event listings, venue access, event delivery, attendee safety, permits, and any organizer obligations applicable to their events. The operator must confirm the legal allocation of responsibilities before publication."] },
      { title: "Attendee accounts and bookings", paragraphs: ["You must provide accurate account information and keep your credentials secure. A booking is subject to availability and the booking status shown in your Evently account. For paid bookings, the booking is confirmed only after Evently receives and verifies the payment provider's server-side confirmation. A browser redirect or payment screen alone is not proof of a confirmed ticket."] },
      { title: "Organizer accounts and payments", paragraphs: ["Organizers must provide accurate identity and payout information directly to Stripe, complete any required verification, and maintain an eligible connected account. Ticket payments are processed as direct charges on the organizer's connected Stripe account. Stripe fees, payout timing, account restrictions, and disputes are governed by the organizer's Stripe agreement. Evently does not promise a specific payout date or approval outcome."] },
      { title: "Pricing, fees, tax", paragraphs: ["Event prices and currencies are displayed on the event page. Any taxes, payment fees, organizer fees, or other charges must be described here after the operator confirms the actual pricing and tax treatment: [CONFIRM FEES, TAX AND CURRENCY RULES]. Do not publish this policy until these details are complete."] },
      { title: "Prohibited conduct", paragraphs: ["Users may not submit misleading or unlawful listings, misuse personal information, bypass payment or booking controls, interfere with the service, or use Evently to facilitate illegal activity. The operator may restrict accounts or listings in response to abuse, legal requests, safety issues, or payment-provider requirements."] },
      { title: "Availability and liability", paragraphs: ["The operator must have local counsel review warranty disclaimers, limits of liability, indemnities, force majeure, dispute resolution, and governing law for the actual business entity and markets served. Insert governing law and venue here: [GOVERNING LAW AND DISPUTE PROCESS]."] },
      { title: "Contact and updates", paragraphs: ["Support: [SUPPORT EMAIL]. Effective date: [EFFECTIVE DATE]. These terms may be updated as the service changes; users should be notified where required by applicable law."] },
    ],
  },
  refunds: {
    title: "Refund and cancellation policy",
    summary: "This draft reflects the current application rule that buyer-initiated cancellation is restricted within 48 hours of an event. The operator must confirm all consumer, event-cancellation, partial-refund, and payment-fee terms before accepting real payments.",
    sections: [
      { title: "Buyer cancellation window", paragraphs: ["For a confirmed booking, the current application rule allows a buyer-initiated cancellation only more than 48 hours before the event start time. Within 48 hours, the buyer cancellation action is blocked. The operator must confirm whether this policy is lawful and appropriate for every event category and jurisdiction before launch."] },
      { title: "Partial and full refunds", paragraphs: ["Where the organizer or authorized administrator approves a refund, the system can request a partial or full refund through Stripe. A partial refund does not cancel the booking. The ticket is cancelled only after the total confirmed refund amount reaches the original payment amount. Stripe and the issuing bank determine when funds appear on the card or payment account."] },
      { title: "Event cancellation by organizer", paragraphs: ["When an organizer cancels an event, Evently's server workflow requests refunds for confirmed paid bookings before finalizing the event cancellation. Free bookings are cancelled as well. If Stripe cannot complete a refund immediately, the cancellation workflow may remain incomplete until the refund can be safely retried or resolved."] },
      { title: "Payment processing fees", paragraphs: ["Stripe processing fees may not be returned when a charge is refunded. The organizer's connected Stripe balance is used for direct-charge refunds, subject to Stripe's rules and available balance. The owner must set out clearly who bears non-refundable fees, currency conversion, taxes, and any organizer charges: [CONFIRM FEE ALLOCATION]."] },
      { title: "How to request help", paragraphs: ["For a booking or refund query, contact [SUPPORT EMAIL] and include the ticket code or booking reference. Do not include full payment card details in support messages."] },
      { title: "Policy owner and effective date", paragraphs: ["Operator: [LEGAL ENTITY NAME]. Effective date: [EFFECTIVE DATE]. The operator must obtain legal review of refund exceptions, mandatory consumer rights, event postponement, rescheduling, and payment-provider requirements before launch."] },
    ],
  },
  cookies: {
    title: "Cookie and storage notice",
    summary: "This draft explains the browser storage used by the current application. The owner must verify the final hosting, analytics, and consent setup before publication.",
    sections: [
      { title: "Essential browser storage", paragraphs: ["Evently uses browser storage managed by Supabase Auth to persist an authenticated session and keep the user signed in. This is necessary for account access, booking history, organizer tools, and secure payment actions."] },
      { title: "Preferences and analytics", paragraphs: ["The current source does not intentionally include an advertising or analytics tracker. The owner must review all hosting, embedded content, error monitoring, and future integrations before stating that no optional tracking is used."] },
      { title: "Managing storage", paragraphs: ["You can clear site data through your browser settings. Clearing authentication storage will sign you out and may require you to sign in again. Support: [SUPPORT EMAIL]."] },
    ],
  },
};

export default function LegalPage() {
  const { document } = useParams();
  const legal = document ? documents[document] : undefined;
  if (!legal) return <Navigate to="/" replace />;
  const Icon = document === "privacy" ? ShieldCheck : document === "terms" ? Scale : document === "refunds" ? ReceiptText : Cookie;

  return (
    <main className="legal-page">
      <header className="legal-header">
        <Link to="/" className="legal-brand">evently<span>.</span></Link>
        <Link to="/" className="legal-back"><ArrowLeft size={16} /> Back to Evently</Link>
      </header>
      <article className="legal-document">
        <div className="legal-icon"><Icon size={24} /></div>
        <span className="legal-kicker">EVENTLY POLICIES</span>
        <h1>{legal.title}</h1>
        <p className="legal-summary">{legal.summary}</p>
        <div className="legal-draft-notice" role="note">Draft for owner review — replace all bracketed fields and obtain local legal review before public launch.</div>
        {legal.sections.map((section) => (
          <section key={section.title} className="legal-section">
            <h2>{section.title}</h2>
            {section.paragraphs.map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
          </section>
        ))}
        <nav className="legal-related" aria-label="Other policies">
          {Object.entries(documents).filter(([key]) => key !== document).map(([key, value]) => <Link key={key} to={`/legal/${key}`}>{value.title}</Link>)}
        </nav>
      </article>
      <footer className="legal-footer">© 2026 Evently · <Link to="/">Home</Link></footer>
    </main>
  );
}
