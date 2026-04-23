import { useLocation } from "wouter";
import { ArrowLeft, FileText } from "lucide-react";
import { LegalFooter } from "@/components/LegalFooter";

const LAST_UPDATED = "23 April 2025";
const COMPANY = "Actimise Ltd";
const LEGAL_EMAIL = "legal@actimise.co.uk";

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mb-8">
      <h2 className="text-base font-bold text-foreground mb-3 pb-2 border-b border-border">{title}</h2>
      <div className="space-y-3 text-sm text-muted-foreground leading-relaxed">{children}</div>
    </section>
  );
}

export default function TermsOfServicePage() {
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
            <FileText className="h-4 w-4 text-primary" />
            <span className="font-semibold text-foreground text-sm">Terms of Service</span>
          </div>
          <span className="ml-auto text-xs text-muted-foreground">Last updated: {LAST_UPDATED}</span>
        </div>
      </header>

      <main className="flex-1 max-w-4xl mx-auto w-full px-5 py-10">
        <div className="mb-8">
          <h1 className="text-2xl font-bold text-foreground mb-2">Terms of Service</h1>
          <p className="text-sm text-muted-foreground">
            These Terms of Service ("Terms") govern your access to and use of the Actimise platform and services
            provided by {COMPANY} ("Actimise", "we", "us", or "our"). By accessing or using our services you agree
            to be bound by these Terms. If you do not agree, do not use the services.
          </p>
        </div>

        <Section title="1. Definitions">
          <ul className="space-y-2">
            {[
              ['"Platform"', "The Actimise process intelligence software, including the consultant console, client portal, and all associated tools and APIs."],
              ['"Services"', "The consulting, analysis, and process improvement services provided by Actimise, whether facilitated through the Platform or otherwise."],
              ['"Client"', "The organisation that has entered into an engagement with Actimise."],
              ['"User"', "Any individual granted access to the Platform by Actimise or a Client, including consultants and client personnel."],
              ['"Engagement"', "A defined scope of work between Actimise and a Client, governed by a separate Statement of Work (SOW) or engagement letter."],
              ['"AI Content"', "Any text, analysis, recommendation, or output generated or assisted by artificial intelligence tools embedded in the Platform."],
              ['"Deliverable"', "A consultant-reviewed and approved output from an Engagement, including reports, recommendations, roadmaps, and process designs."],
            ].map(([term, def]) => (
              <li key={term as string} className="flex gap-3">
                <span className="font-mono font-semibold text-foreground w-32 shrink-0">{term}</span>
                <span>{def}</span>
              </li>
            ))}
          </ul>
        </Section>

        <Section title="2. Access and Accounts">
          <p>
            Access to the Platform is granted by invitation only. You must not share your login credentials with
            any other person. You are responsible for all activity that occurs under your account.
          </p>
          <p>
            You must notify us immediately at{" "}
            <a href={`mailto:${LEGAL_EMAIL}`} className="text-primary hover:underline">{LEGAL_EMAIL}</a> if you
            believe your account has been compromised or accessed without authorisation.
          </p>
          <p>
            We reserve the right to suspend or terminate access to any account that we reasonably believe is being
            used in breach of these Terms, without prior notice where required to protect the security of the
            Platform or other Users.
          </p>
          <p>
            You must be at least 18 years of age and have authority to bind yourself and (where applicable) your
            organisation to these Terms.
          </p>
        </Section>

        <Section title="3. Permitted Use">
          <p>
            You may use the Platform solely for your organisation's internal business purposes in connection with an
            active Actimise Engagement. You must not:
          </p>
          <ul className="list-disc list-inside space-y-1.5 mt-2">
            <li>Attempt to access any system, data, or account you are not authorised to access</li>
            <li>Reverse-engineer, decompile, or attempt to extract the source code of the Platform</li>
            <li>Scrape, crawl, or systematically extract data from the Platform by automated means</li>
            <li>Use the Platform to process data in ways that violate applicable law, including data protection law</li>
            <li>Introduce malicious code, conduct denial-of-service attacks, or interfere with the Platform's operation</li>
            <li>Reproduce, resell, sublicense, or make the Platform available to third parties without our prior written consent</li>
            <li>Use AI Content or Deliverables as a substitute for independent professional, legal, financial, or regulatory advice</li>
          </ul>
        </Section>

        <Section title="4. AI-Generated Content">
          <p>
            The Platform uses artificial intelligence to assist in drafting analyses, recommendations, process
            maps, and other content. You acknowledge and agree that:
          </p>
          <ul className="list-disc list-inside space-y-1.5 mt-2">
            <li>AI Content is a draft aid. All AI Content is labelled as such within the Platform and must be reviewed and approved by a qualified consultant before being treated as a Deliverable.</li>
            <li>AI Content may contain errors, omissions, or information that is inaccurate, out of date, or inapplicable to your specific circumstances.</li>
            <li>AI Content does not constitute professional, legal, financial, regulatory, or compliance advice. You must not rely on it as such without independent verification.</li>
            <li>Actimise is not responsible for decisions made in reliance on un-reviewed AI Content.</li>
            <li>AI processing of your data is governed by our Privacy Policy, including Section 4 (AI Processing).</li>
          </ul>
        </Section>

        <Section title="5. Intellectual Property">
          <p>
            <strong className="text-foreground">Platform IP.</strong> All intellectual property rights in the
            Platform (including its software, design, algorithms, and methodologies) are owned by or licensed to
            {" "}{COMPANY}. Nothing in these Terms transfers any such rights to you.
          </p>
          <p>
            <strong className="text-foreground">Client data.</strong> You retain ownership of all Client data
            and materials you submit to the Platform. By submitting data, you grant Actimise a limited,
            non-exclusive licence to use that data solely to provide the Services to you.
          </p>
          <p>
            <strong className="text-foreground">Deliverables.</strong> Upon full payment of all applicable fees,
            Actimise grants the Client a non-exclusive, perpetual licence to use Deliverables for internal business
            purposes. Actimise retains ownership of the underlying methodologies, frameworks, and tools used to
            create them.
          </p>
          <p>
            <strong className="text-foreground">Feedback.</strong> If you provide feedback, suggestions, or ideas
            about the Platform, you grant Actimise the right to use that feedback without restriction or
            compensation.
          </p>
        </Section>

        <Section title="6. Confidentiality">
          <p>
            Each party agrees to keep confidential all Confidential Information received from the other party and
            not to disclose it to any third party without prior written consent, except:
          </p>
          <ul className="list-disc list-inside space-y-1.5 mt-2">
            <li>To employees, contractors, or advisers who need to know it to perform their obligations, subject to equivalent confidentiality obligations</li>
            <li>As required by law, court order, or the rules of any regulatory authority</li>
            <li>Where the information becomes publicly available through no fault of the receiving party</li>
          </ul>
          <p className="mt-2">
            "Confidential Information" means all non-public information disclosed in connection with an Engagement,
            including business process data, financial information, technical specifications, and pricing.
          </p>
          <p>
            Confidentiality obligations under these Terms survive termination for a period of five (5) years.
          </p>
        </Section>

        <Section title="7. Data Protection">
          <p>
            Each party agrees to comply with all applicable data protection law in connection with the Services.
            Where Actimise processes personal data on behalf of a Client as a Data Processor, the parties will
            enter into a Data Processing Agreement (DPA). Our Privacy Policy sets out how we process personal data
            in our capacity as a Data Controller.
          </p>
          <p>
            You represent and warrant that you have all necessary rights and consents to provide Client data to
            Actimise for processing as described in these Terms and any applicable DPA.
          </p>
        </Section>

        <Section title="8. Fees and Payment">
          <p>
            Fees for the Services are set out in the applicable Statement of Work or engagement letter. Unless
            otherwise agreed in writing:
          </p>
          <ul className="list-disc list-inside space-y-1.5 mt-2">
            <li>Invoices are due within 30 days of the invoice date</li>
            <li>Late payments accrue interest at 8% per annum above the Bank of England base rate, pursuant to the Late Payment of Commercial Debts (Interest) Act 1998</li>
            <li>All fees are exclusive of VAT, which will be charged at the applicable rate</li>
            <li>Actimise reserves the right to suspend access to the Platform if fees remain unpaid for more than 30 days after the due date</li>
          </ul>
        </Section>

        <Section title="9. Warranties and Disclaimers">
          <p>
            Actimise warrants that the Services will be performed with reasonable skill and care, in accordance with
            good industry practice.
          </p>
          <p>
            To the fullest extent permitted by law, Actimise makes no warranty that:
          </p>
          <ul className="list-disc list-inside space-y-1.5 mt-2">
            <li>The Platform will be error-free, uninterrupted, or free from security vulnerabilities at all times</li>
            <li>AI Content will be accurate, complete, or fit for any particular purpose</li>
            <li>The Services will produce any particular business outcome or financial result</li>
          </ul>
        </Section>

        <Section title="10. Limitation of Liability">
          <p>
            Nothing in these Terms excludes or limits either party's liability for death or personal injury caused
            by negligence, fraud or fraudulent misrepresentation, or any liability that cannot be excluded by law.
          </p>
          <p>
            Subject to the above, Actimise's total aggregate liability to you arising out of or in connection with
            these Terms or the Services (whether in contract, tort, or otherwise) shall not exceed the total fees
            paid by you to Actimise in the twelve (12) months immediately preceding the event giving rise to the claim.
          </p>
          <p>
            In no event shall Actimise be liable for any indirect, incidental, special, consequential, or punitive
            loss, including loss of profits, loss of revenue, loss of data, business interruption, or reputational
            damage, even if advised of the possibility of such loss.
          </p>
        </Section>

        <Section title="11. Indemnification">
          <p>
            You agree to indemnify, defend, and hold harmless {COMPANY} and its officers, directors, employees,
            and contractors from and against any claims, liabilities, damages, and expenses (including reasonable
            legal fees) arising from:
          </p>
          <ul className="list-disc list-inside space-y-1.5 mt-2">
            <li>Your breach of these Terms</li>
            <li>Your misuse of the Platform or Services</li>
            <li>Any Client data you provide to Actimise that infringes any third-party rights or violates applicable law</li>
          </ul>
        </Section>

        <Section title="12. Term and Termination">
          <p>
            These Terms remain in effect for the duration of your use of the Platform and any active Engagement.
            Either party may terminate access to the Platform by providing 30 days' written notice.
          </p>
          <p>
            Actimise may suspend or terminate your access immediately and without notice if you materially breach
            these Terms, become insolvent or subject to administration, or if we are required to do so by law.
          </p>
          <p>
            Upon termination, your right to access the Platform ceases. Sections 5, 6, 7, 10, 11, and 14 survive
            termination.
          </p>
        </Section>

        <Section title="13. Force Majeure">
          <p>
            Neither party will be liable for delay or failure to perform obligations under these Terms to the extent
            caused by events beyond their reasonable control, including acts of God, pandemic, governmental action,
            or failure of third-party infrastructure (including cloud hosting providers). The affected party must
            notify the other promptly and take reasonable steps to mitigate the impact.
          </p>
        </Section>

        <Section title="14. Governing Law and Jurisdiction">
          <p>
            These Terms and any dispute or claim arising out of or in connection with them (including non-contractual
            disputes or claims) are governed by and construed in accordance with the law of England and Wales.
          </p>
          <p>
            Each party irrevocably submits to the exclusive jurisdiction of the courts of England and Wales,
            except that either party may seek injunctive or other emergency relief in any jurisdiction.
          </p>
        </Section>

        <Section title="15. General">
          <p>
            <strong className="text-foreground">Entire agreement.</strong> These Terms, together with any applicable
            Statement of Work, Data Processing Agreement, and engagement letter, constitute the entire agreement
            between the parties in relation to the Services and supersede all prior agreements.
          </p>
          <p>
            <strong className="text-foreground">Variation.</strong> We may update these Terms from time to time.
            Material changes will be notified to you with at least 14 days' notice. Continued use of the Platform
            after the effective date constitutes acceptance of the revised Terms.
          </p>
          <p>
            <strong className="text-foreground">Waiver.</strong> Failure to enforce any provision of these Terms
            does not constitute a waiver of the right to enforce it in the future.
          </p>
          <p>
            <strong className="text-foreground">Severability.</strong> If any provision is found to be
            unenforceable, it will be modified to the minimum extent necessary to make it enforceable, and the
            remaining provisions will continue in full force.
          </p>
          <p>
            <strong className="text-foreground">No partnership.</strong> These Terms do not create a partnership,
            joint venture, employment, or agency relationship between the parties.
          </p>
          <p>
            <strong className="text-foreground">Third-party rights.</strong> Nothing in these Terms confers any
            rights on any third party under the Contracts (Rights of Third Parties) Act 1999.
          </p>
        </Section>

        <Section title="16. Contact">
          <p>
            For legal enquiries or questions about these Terms, please contact:
          </p>
          <div className="mt-3 p-4 rounded-lg bg-muted border border-border text-sm space-y-1">
            <p className="font-semibold text-foreground">Legal Team — {COMPANY}</p>
            <p>England, United Kingdom</p>
            <p>
              Email:{" "}
              <a href={`mailto:${LEGAL_EMAIL}`} className="text-primary hover:underline">
                {LEGAL_EMAIL}
              </a>
            </p>
          </div>
        </Section>
      </main>

      <LegalFooter />
    </div>
  );
}
