import { useLocation } from "wouter";
import { ArrowLeft, Cookie } from "lucide-react";
import { LegalFooter } from "@/components/LegalFooter";

const LAST_UPDATED = "23 April 2025";
const PRIVACY_EMAIL = "data@actimise.co.uk";

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mb-8">
      <h2 className="text-base font-bold text-foreground mb-3 pb-2 border-b border-border">{title}</h2>
      <div className="space-y-3 text-sm text-muted-foreground leading-relaxed">{children}</div>
    </section>
  );
}

export default function CookiePolicyPage() {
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
            <Cookie className="h-4 w-4 text-primary" />
            <span className="font-semibold text-foreground text-sm">Cookie Policy</span>
          </div>
          <span className="ml-auto text-xs text-muted-foreground">Last updated: {LAST_UPDATED}</span>
        </div>
      </header>

      <main className="flex-1 max-w-4xl mx-auto w-full px-5 py-10">
        <div className="mb-8">
          <h1 className="text-2xl font-bold text-foreground mb-2">Cookie Policy</h1>
          <p className="text-sm text-muted-foreground">
            This Cookie Policy explains how Actimise Ltd ("Actimise", "we", "us") uses cookies and similar
            technologies when you access the Actimise platform. It should be read alongside our{" "}
            <button onClick={() => setLocation("/legal/privacy")} className="text-primary hover:underline">
              Privacy Policy
            </button>.
          </p>
          <p className="text-sm text-muted-foreground mt-2">
            This policy is written in compliance with the UK Privacy and Electronic Communications Regulations
            2003 (PECR) and the UK GDPR.
          </p>
        </div>

        <Section title="1. What Are Cookies?">
          <p>
            Cookies are small text files placed on your device by a website when you visit it. They are widely used
            to make websites work efficiently, remember your preferences, and provide information to website owners.
          </p>
          <p>
            Similar technologies include local storage and session storage — browser mechanisms that allow data to
            be saved on your device. This policy covers all such technologies.
          </p>
        </Section>

        <Section title="2. Cookies We Use">
          <p>
            The Actimise platform uses only <strong className="text-foreground">strictly necessary cookies</strong>.
            We do not use analytics, advertising, tracking, or social media cookies.
          </p>

          <div className="overflow-x-auto mt-3">
            <table className="w-full text-sm border border-border rounded-lg overflow-hidden">
              <thead className="bg-muted">
                <tr>
                  <th className="text-left px-3 py-2 font-semibold text-foreground">Cookie / Storage Key</th>
                  <th className="text-left px-3 py-2 font-semibold text-foreground">Type</th>
                  <th className="text-left px-3 py-2 font-semibold text-foreground">Purpose</th>
                  <th className="text-left px-3 py-2 font-semibold text-foreground">Expiry</th>
                  <th className="text-left px-3 py-2 font-semibold text-foreground">First / Third Party</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border bg-background">
                <tr>
                  <td className="px-3 py-2 font-mono text-xs text-foreground">actimise_token</td>
                  <td className="px-3 py-2">HttpOnly Cookie</td>
                  <td className="px-3 py-2">
                    Authentication session for the client portal. Contains a signed JWT. Set only upon successful
                    login; HttpOnly and Secure flags prevent JavaScript access and ensure HTTPS-only transmission.
                    SameSite=Strict prevents cross-site sending.
                  </td>
                  <td className="px-3 py-2 text-xs">7 days (persistent) or session (if "remember me" not selected)</td>
                  <td className="px-3 py-2">First party</td>
                </tr>
                <tr>
                  <td className="px-3 py-2 font-mono text-xs text-foreground">actimise-theme</td>
                  <td className="px-3 py-2">localStorage</td>
                  <td className="px-3 py-2">
                    Stores your dark / light mode preference so the interface matches your choice on return visits.
                    No personal data is transmitted to Actimise servers; this stays on your device only.
                  </td>
                  <td className="px-3 py-2 text-xs">Persistent (until cleared)</td>
                  <td className="px-3 py-2">First party</td>
                </tr>
              </tbody>
            </table>
          </div>

          <div className="mt-4 p-3 rounded-lg bg-emerald-50 dark:bg-emerald-500/10 border border-emerald-200 dark:border-emerald-500/20">
            <p className="text-xs font-semibold text-emerald-800 dark:text-emerald-300 uppercase tracking-wide mb-1">
              No Tracking or Analytics Cookies
            </p>
            <p className="text-xs text-emerald-700 dark:text-emerald-400">
              We do not use Google Analytics, Meta Pixel, LinkedIn Insight Tag, or any other analytics or
              advertising technology. No data is shared with advertising networks or social media platforms
              through the use of cookies.
            </p>
          </div>
        </Section>

        <Section title="3. Legal Basis — Why We Don't Need Your Consent for These Cookies">
          <p>
            Under PECR (Regulation 6), consent is not required for cookies that are "strictly necessary" for a
            service the user has requested. Both cookies listed above fall into this category:
          </p>
          <ul className="list-disc list-inside space-y-1.5 mt-2">
            <li>
              <strong className="text-foreground">actimise_token</strong> — essential to authenticate you and
              maintain your session. Without it, you cannot log in or access the platform.
            </li>
            <li>
              <strong className="text-foreground">actimise-theme</strong> — a functional preference that remains
              on your device only and is not used to identify or track you.
            </li>
          </ul>
          <p className="mt-2">
            Because we only use strictly necessary cookies, we do not display a cookie consent banner. If we
            were to add non-essential cookies in the future, we would update this policy and implement an
            appropriate consent mechanism before doing so.
          </p>
        </Section>

        <Section title="4. Console Authentication (Bearer Tokens)">
          <p>
            The Actimise consultant console authenticates users differently: it stores a JSON Web Token (JWT) in
            the browser's <code className="font-mono text-xs bg-muted px-1 py-0.5 rounded">localStorage</code>{" "}
            rather than as a cookie. This is not a "cookie" for the purposes of PECR, but is disclosed here for
            transparency.
          </p>
          <p>
            The JWT is signed cryptographically and scoped to consultant access only. It expires after 7 days and
            is invalidated upon sign-out or when your account credentials are changed.
          </p>
        </Section>

        <Section title="5. Third-Party Cookies">
          <p>
            Actimise does not embed third-party scripts that set their own cookies. However, the following
            third-party services we use may set cookies or access device storage independently:
          </p>
          <ul className="space-y-2 mt-2">
            <li>
              <strong className="text-foreground">Replit (hosting infrastructure)</strong> — as our hosting
              provider, Replit's infrastructure processes requests. Replit may set technical cookies as part of
              their platform operation. Refer to{" "}
              <a href="https://replit.com/privacy" target="_blank" rel="noopener noreferrer" className="text-primary hover:underline">
                Replit's Privacy Policy
              </a>{" "}
              for details.
            </li>
          </ul>
          <p className="mt-2">
            We do not control these third-party cookies and are not responsible for them.
          </p>
        </Section>

        <Section title="6. How to Manage or Delete Cookies">
          <p>
            Because we only use strictly necessary cookies, blocking or deleting them will affect the operation
            of the platform:
          </p>
          <ul className="list-disc list-inside space-y-1.5 mt-2">
            <li>Deleting <code className="font-mono text-xs bg-muted px-1 py-0.5 rounded">actimise_token</code> will sign you out of the client portal.</li>
            <li>Clearing localStorage will reset your theme preference.</li>
          </ul>
          <p className="mt-3">
            You can manage cookies through your browser settings:
          </p>
          <ul className="space-y-1.5 mt-2">
            {[
              ["Google Chrome", "chrome://settings/cookies"],
              ["Mozilla Firefox", "about:preferences#privacy"],
              ["Apple Safari", "Preferences → Privacy"],
              ["Microsoft Edge", "edge://settings/privacy"],
            ].map(([browser, path]) => (
              <li key={browser as string} className="flex gap-3">
                <span className="font-medium text-foreground w-40 shrink-0">{browser}</span>
                <span className="font-mono text-xs text-muted-foreground/80">{path}</span>
              </li>
            ))}
          </ul>
          <p className="mt-3">
            You can also use browser extensions such as uBlock Origin or Privacy Badger to manage tracking — though
            as noted, Actimise does not use any tracking technologies.
          </p>
        </Section>

        <Section title="7. Changes to This Policy">
          <p>
            If we change the cookies we use — for example, by adding analytics tools — we will update this policy
            and, where required by PECR, implement an appropriate consent mechanism before the changes take effect.
            Material updates will be notified via the platform or email.
          </p>
        </Section>

        <Section title="8. Contact Us">
          <p>
            If you have questions about our use of cookies or this policy, please contact:
          </p>
          <div className="mt-3 p-4 rounded-lg bg-muted border border-border text-sm space-y-1">
            <p className="font-semibold text-foreground">Data Protection Lead — Actimise Ltd</p>
            <p>England, United Kingdom</p>
            <p>
              Email:{" "}
              <a href={`mailto:${PRIVACY_EMAIL}`} className="text-primary hover:underline">
                {PRIVACY_EMAIL}
              </a>
            </p>
          </div>
        </Section>
      </main>

      <LegalFooter />
    </div>
  );
}
