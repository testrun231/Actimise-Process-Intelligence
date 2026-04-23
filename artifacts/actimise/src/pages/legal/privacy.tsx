import { useLocation } from "wouter";
import { ArrowLeft, Shield } from "lucide-react";
import { LegalFooter } from "@/components/LegalFooter";

const LAST_UPDATED = "23 April 2025";
const COMPANY = "Actimise Ltd";
const DPO_EMAIL = "data@actimise.co.uk";
const ICO_REG = "ZB[XXXXXX]";

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mb-8">
      <h2 className="text-base font-bold text-foreground mb-3 pb-2 border-b border-border">{title}</h2>
      <div className="space-y-3 text-sm text-muted-foreground leading-relaxed">{children}</div>
    </section>
  );
}

function SubSection({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="mt-4">
      <h3 className="text-sm font-semibold text-foreground mb-1.5">{title}</h3>
      <div className="space-y-2 text-sm text-muted-foreground leading-relaxed">{children}</div>
    </div>
  );
}

export default function PrivacyPolicyPage() {
  const [, setLocation] = useLocation();
  return (
    <div className="min-h-screen flex flex-col bg-background">
      <header className="sticky top-0 z-40 bg-card border-b border-border shadow-sm">
        <div className="max-w-4xl mx-auto px-5 h-13 flex items-center gap-4 py-3">
          <button
            onClick={() => window.history.back()}
            className="flex items-center gap-1.5 text-muted-foreground hover:text-foreground transition-colors text-sm"
          >
            <ArrowLeft className="h-4 w-4" /> Back
          </button>
          <div className="flex items-center gap-2 ml-2">
            <Shield className="h-4 w-4 text-primary" />
            <span className="font-semibold text-foreground text-sm">Privacy Policy</span>
          </div>
          <span className="ml-auto text-xs text-muted-foreground">Last updated: {LAST_UPDATED}</span>
        </div>
      </header>

      <main className="flex-1 max-w-4xl mx-auto w-full px-5 py-10">
        <div className="mb-8">
          <h1 className="text-2xl font-bold text-foreground mb-2">Privacy Policy</h1>
          <p className="text-sm text-muted-foreground">
            This policy explains how {COMPANY} collects, uses, and protects your personal data in accordance with the
            UK General Data Protection Regulation (UK GDPR) and the Data Protection Act 2018.
          </p>
        </div>

        <Section title="1. Who We Are">
          <p>
            <strong className="text-foreground">{COMPANY}</strong> is a process intelligence and consulting platform
            registered in England and Wales. We are registered with the Information Commissioner's Office (ICO) under
            registration number <strong className="text-foreground">{ICO_REG}</strong>.
          </p>
          <p>
            For the purposes of UK data protection law, {COMPANY} is the Data Controller for the personal data
            described in this policy. Where we process personal data on behalf of our clients (i.e. as part of
            delivering a consulting engagement), we act as a Data Processor and a separate Data Processing Agreement
            (DPA) governs that relationship.
          </p>
          <p>
            If you have any questions about this policy or your personal data, please contact our Data Protection
            Lead at{" "}
            <a href={`mailto:${DPO_EMAIL}`} className="text-primary hover:underline">
              {DPO_EMAIL}
            </a>.
          </p>
        </Section>

        <Section title="2. What Personal Data We Collect">
          <SubSection title="2.1 Account and identity data">
            <p>
              When you register, accept an invitation, or contact us: full name, email address, job title, employer
              name, phone number (if provided), password hash (never stored in plain text).
            </p>
          </SubSection>
          <SubSection title="2.2 Engagement and business process data">
            <p>
              As part of delivering process improvement engagements, we collect and store business process
              descriptions, workflow diagrams, improvement recommendations, phase approvals, and other
              client-provided materials. This information relates to your organisation's operations and may
              incidentally contain references to named individuals (e.g. process owners, team members).
            </p>
          </SubSection>
          <SubSection title="2.3 Usage and technical data">
            <p>
              We collect log data including pages visited, features used, timestamps, IP address, browser type, and
              device identifiers. This is used to operate, secure, and improve the platform.
            </p>
          </SubSection>
          <SubSection title="2.4 Communications data">
            <p>
              If you contact us by email, submit a request, or use the in-platform chat, we retain those
              communications for service continuity and compliance purposes.
            </p>
          </SubSection>
          <SubSection title="2.5 Data you do not need to provide">
            <p>
              Where fields are optional, you are free not to provide them. We will tell you at the point of
              collection if information is mandatory.
            </p>
          </SubSection>
        </Section>

        <Section title="3. How and Why We Use Your Data">
          <p>We process your personal data on the following legal bases under UK GDPR:</p>
          <div className="overflow-x-auto mt-3">
            <table className="w-full text-sm border border-border rounded-lg overflow-hidden">
              <thead className="bg-muted">
                <tr>
                  <th className="text-left px-3 py-2 font-semibold text-foreground">Purpose</th>
                  <th className="text-left px-3 py-2 font-semibold text-foreground">Legal Basis</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {[
                  ["Provide and manage the Actimise platform and your account", "Contract (Art 6(1)(b))"],
                  ["Deliver consulting engagement deliverables", "Contract (Art 6(1)(b))"],
                  ["Send service notifications and transactional emails", "Contract (Art 6(1)(b))"],
                  ["Process access invitations and user management", "Contract (Art 6(1)(b))"],
                  ["Detect and prevent fraud, abuse, or security incidents", "Legitimate interests (Art 6(1)(f))"],
                  ["Monitor and improve platform performance and reliability", "Legitimate interests (Art 6(1)(f))"],
                  ["Comply with legal or regulatory obligations", "Legal obligation (Art 6(1)(c))"],
                  ["Send marketing communications (where opted in)", "Consent (Art 6(1)(a))"],
                ].map(([purpose, basis]) => (
                  <tr key={purpose} className="bg-background">
                    <td className="px-3 py-2">{purpose}</td>
                    <td className="px-3 py-2 text-xs font-mono text-primary">{basis}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-3">
            We do not use your personal data to make solely automated decisions with significant legal or similar
            effects on you. AI-generated content produced by the platform is always reviewed and approved by a
            qualified consultant before being presented as a deliverable.
          </p>
        </Section>

        <Section title="4. AI Processing and Automated Tools">
          <p>
            The Actimise platform uses large language model AI (provided by OpenAI) to assist with analysis,
            recommendation drafting, and research synthesis. This means that business process data submitted to the
            platform may be sent to OpenAI's API for processing.
          </p>
          <p>
            We do not use your data to train OpenAI's models. OpenAI processes data under their API terms and data
            processing agreement, which includes commitments consistent with GDPR requirements.
          </p>
          <p>
            All AI-generated content is clearly labelled within the platform as an AI draft. Final deliverables
            are reviewed and approved by a human consultant before being released to clients.
          </p>
        </Section>

        <Section title="5. Who We Share Your Data With">
          <p>We do not sell your personal data. We share it only with the following categories of recipients:</p>
          <SubSection title="Sub-processors">
            <ul className="space-y-2 mt-1">
              {[
                ["OpenAI (OpenAI Ireland Ltd / OpenAI LLC)", "AI-assisted content generation", "Ireland / USA"],
                ["Replit Inc.", "Platform hosting and infrastructure", "USA"],
                ["Sentry (Functional Software Inc.)", "Error monitoring and diagnostics", "USA"],
                ["Zoho Corporation", "Transactional email delivery", "India / UK"],
              ].map(([name, purpose, location]) => (
                <li key={name as string} className="flex flex-wrap gap-2 items-start">
                  <span className="font-medium text-foreground w-56 shrink-0">{name}</span>
                  <span className="flex-1">{purpose}</span>
                  <span className="text-xs font-mono text-muted-foreground/70">{location}</span>
                </li>
              ))}
            </ul>
          </SubSection>
          <SubSection title="Other disclosures">
            <p>
              We may disclose personal data to law enforcement, regulatory bodies, or courts where we are legally
              required to do so, or where necessary to protect the rights, property, or safety of {COMPANY}, our
              clients, or others.
            </p>
            <p>
              In the event of a merger, acquisition, or sale of assets, personal data may be transferred to the
              acquiring entity, subject to equivalent data protection obligations.
            </p>
          </SubSection>
        </Section>

        <Section title="6. International Transfers">
          <p>
            Some of our sub-processors (see Section 5) are located outside the UK. Where personal data is
            transferred to countries without an adequacy decision, we ensure appropriate safeguards are in place,
            including:
          </p>
          <ul className="list-disc list-inside space-y-1 mt-2">
            <li>UK International Data Transfer Agreements (IDTAs) or UK Addenda to EU Standard Contractual Clauses</li>
            <li>The UK-US Data Bridge (where applicable)</li>
          </ul>
          <p className="mt-2">
            Details of the safeguards applicable to any specific transfer are available on request at{" "}
            <a href={`mailto:${DPO_EMAIL}`} className="text-primary hover:underline">{DPO_EMAIL}</a>.
          </p>
        </Section>

        <Section title="7. Data Retention">
          <div className="overflow-x-auto">
            <table className="w-full text-sm border border-border rounded-lg overflow-hidden">
              <thead className="bg-muted">
                <tr>
                  <th className="text-left px-3 py-2 font-semibold text-foreground">Category</th>
                  <th className="text-left px-3 py-2 font-semibold text-foreground">Retention Period</th>
                  <th className="text-left px-3 py-2 font-semibold text-foreground">Rationale</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {[
                  ["Active account data", "Duration of active account + 1 year", "Service continuity"],
                  ["Engagement deliverables and process data", "7 years from engagement close", "Commercial / legal limitation periods"],
                  ["Financial records", "7 years", "HMRC / Companies Act requirements"],
                  ["Security and access logs", "12 months rolling", "Incident investigation"],
                  ["Password reset tokens", "24 hours", "Security — single-use"],
                  ["Marketing consent records", "Until withdrawal + 3 years", "Regulatory compliance"],
                ].map(([cat, period, rationale]) => (
                  <tr key={cat as string} className="bg-background">
                    <td className="px-3 py-2 font-medium text-foreground">{cat}</td>
                    <td className="px-3 py-2">{period}</td>
                    <td className="px-3 py-2 text-muted-foreground/80">{rationale}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="mt-3">
            At the end of the applicable retention period, personal data is securely deleted or anonymised.
          </p>
        </Section>

        <Section title="8. Your Rights Under UK GDPR">
          <p>As a data subject, you have the following rights:</p>
          <ul className="space-y-2 mt-2">
            {[
              ["Right of access", "Request a copy of the personal data we hold about you (Subject Access Request)."],
              ["Right to rectification", "Ask us to correct inaccurate or incomplete personal data."],
              ["Right to erasure", "Ask us to delete your personal data where there is no compelling reason for us to continue processing it."],
              ["Right to restriction", "Ask us to restrict processing in certain circumstances (e.g. while accuracy is contested)."],
              ["Right to data portability", "Receive your personal data in a structured, commonly used, machine-readable format."],
              ["Right to object", "Object to processing based on legitimate interests, including profiling for direct marketing."],
              ["Rights related to automated decision-making", "Not be subject to solely automated decisions that produce significant effects."],
              ["Right to withdraw consent", "Where processing is based on consent, withdraw it at any time without affecting prior processing."],
            ].map(([right, description]) => (
              <li key={right as string} className="flex gap-3">
                <span className="font-semibold text-foreground w-48 shrink-0">{right}</span>
                <span>{description}</span>
              </li>
            ))}
          </ul>
          <p className="mt-3">
            To exercise any of these rights, please contact{" "}
            <a href={`mailto:${DPO_EMAIL}`} className="text-primary hover:underline">{DPO_EMAIL}</a>. We will respond
            within one calendar month. There is no fee for exercising your rights, unless a request is manifestly
            unfounded or excessive.
          </p>
          <p className="mt-2">
            If you are not satisfied with our response, you have the right to lodge a complaint with the{" "}
            <strong className="text-foreground">Information Commissioner's Office (ICO)</strong>:{" "}
            <a href="https://ico.org.uk" target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">
              ico.org.uk
            </a>{" "}
            | 0303 123 1113.
          </p>
        </Section>

        <Section title="9. Data Security">
          <p>
            We implement appropriate technical and organisational measures to protect your personal data against
            unauthorised access, alteration, disclosure, or destruction, including:
          </p>
          <ul className="list-disc list-inside space-y-1 mt-2">
            <li>Encryption of data in transit (TLS 1.2+) and at rest (AES-256)</li>
            <li>Passwords stored as bcrypt hashes (cost factor 12) — never in plain text</li>
            <li>HttpOnly, Secure, SameSite=Strict session cookies in production</li>
            <li>JWT tokens with cryptographic signing, version-based revocation, and 7-day expiry</li>
            <li>HTTP Strict Transport Security (HSTS) enforced at the transport layer</li>
            <li>Rate limiting on all authentication and API endpoints</li>
            <li>Role-based access control with principle of least privilege</li>
            <li>Automated error monitoring and alerting via Sentry</li>
          </ul>
          <p className="mt-3">
            In the event of a personal data breach that is likely to result in risk to individuals, we will notify
            the ICO within 72 hours and, where required, the affected individuals without undue delay.
          </p>
        </Section>

        <Section title="10. Cookies">
          <p>
            We use cookies to manage your session and authentication. Please read our separate{" "}
            <button onClick={() => setLocation("/legal/cookies")} className="text-primary hover:underline">
              Cookie Policy
            </button>{" "}
            for full details.
          </p>
        </Section>

        <Section title="11. Children's Data">
          <p>
            The Actimise platform is a professional B2B service and is not directed at children under 18. We do
            not knowingly collect personal data from children. If you believe we have inadvertently done so,
            please contact us immediately at{" "}
            <a href={`mailto:${DPO_EMAIL}`} className="text-primary hover:underline">{DPO_EMAIL}</a>.
          </p>
        </Section>

        <Section title="12. Changes to This Policy">
          <p>
            We may update this Privacy Policy from time to time to reflect changes in our practices or applicable
            law. We will notify you of material changes by email or a prominent notice on the platform at least
            14 days before the changes take effect. The "last updated" date at the top of this page reflects the
            most recent version.
          </p>
        </Section>

        <Section title="13. Contact Us">
          <p>
            For any privacy-related enquiries, Subject Access Requests, or to exercise any of your rights under
            UK GDPR, please contact:
          </p>
          <div className="mt-3 p-4 rounded-lg bg-muted border border-border text-sm space-y-1">
            <p className="font-semibold text-foreground">Data Protection Lead</p>
            <p>{COMPANY}</p>
            <p>England, United Kingdom</p>
            <p>
              Email:{" "}
              <a href={`mailto:${DPO_EMAIL}`} className="text-primary hover:underline">
                {DPO_EMAIL}
              </a>
            </p>
          </div>
        </Section>
      </main>

      <LegalFooter />
    </div>
  );
}
