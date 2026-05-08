import { useState, useRef, useEffect } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Checkbox } from "@/components/ui/checkbox";
import { ScrollArea } from "@/components/ui/scroll-area";
import { Shield, FileText, CheckCircle2 } from "lucide-react";
import { cn } from "@/lib/utils";

export const DISCLAIMER_VERSION = "1.0";
export const AUTOMATION_DISCLAIMER_VERSION = "automation-1.0";

export const AUTOMATION_DISCLAIMER_TEXT = `ACTIMISE PROCESS INTELLIGENCE
AUTOMATION BUILDER — CONTENT DISCLAIMER AND LIABILITY WAIVER

Version automation-1.0 — Effective April 2026

PLEASE READ THIS DISCLAIMER CAREFULLY BEFORE USING THE AUTOMATION BUILDER. BY SIGNING BELOW, YOU CONFIRM THAT YOU HAVE READ, UNDERSTOOD, AND AGREED TO BE BOUND BY ITS TERMS ON BEHALF OF YOURSELF AND ANY ORGANISATION YOU REPRESENT.

────────────────────────────────────────────────────────────────

1. NATURE OF GENERATED CONTENT

The Automation Builder is a beta feature that generates automation blueprints, platform recommendations, setup guides, and related content ("Generated Outputs"). Generated Outputs are produced programmatically and have not been reviewed, tested, or validated by Actimise staff.

Generated Outputs are provided for informational and guidance purposes only. They do not constitute professional technical advice, certified implementation specifications, or production-ready automation configurations.

2. BETA STATUS

The Automation Builder is designated as a beta feature. It may contain errors, produce inaccurate or incomplete information, and may change or be withdrawn at any time without notice. Actimise makes no representation that Generated Outputs are accurate, complete, up to date, or fit for any particular purpose.

3. CLIENT RESPONSIBILITY

The Client is solely and exclusively responsible for:

(a) Evaluating Generated Outputs and determining their suitability for the Client's specific systems, environment, and use case;
(b) Engaging qualified technical personnel to review, test, and implement any automation based on Generated Outputs;
(c) Testing all automations in a non-production (sandbox or staging) environment before any live deployment;
(d) Ensuring that adequate data backups exist before implementing any automation;
(e) Complying with all applicable laws, regulations, licensing terms, and third-party terms of service in connection with any automation implemented;
(f) Implementing appropriate change management, rollback plans, and human oversight before any automation goes live.

4. EXCLUSION OF LIABILITY

To the maximum extent permitted by applicable law, Actimise shall not be liable for any loss, damage, or harm arising from or in connection with Generated Outputs or the Automation Builder, including but not limited to:

(a) Data loss, corruption, or unauthorised access resulting from implementing an automation;
(b) System downtime, disruption, or failure caused by automated processes;
(c) Financial loss, including loss of revenue, contracts, or savings, arising from automation errors;
(d) Indirect or consequential loss of any kind;
(e) Any loss arising from the Client's failure to test, validate, or review Generated Outputs before implementation;
(f) Any loss arising from third-party platform behaviour, API changes, or service interruptions.

This exclusion applies whether such loss arises in contract, tort (including negligence), breach of statutory duty, or otherwise.

5. NO WARRANTY

Generated Outputs are provided "as is" without any warranty, express or implied. Actimise makes no warranty of accuracy, reliability, completeness, or fitness for a particular purpose in respect of any Generated Output.

6. LIMITATION OF LIABILITY

To the maximum extent permitted by applicable law, Actimise's aggregate liability in connection with the Automation Builder — whether arising in contract, tort, or otherwise — shall not exceed £100 (one hundred pounds sterling). This reflects the experimental, no-cost nature of this feature.

Nothing in this disclaimer shall limit or exclude liability for death or personal injury caused by negligence, fraud or fraudulent misrepresentation, or any other liability that cannot be excluded or limited by applicable law.

7. THIRD-PARTY PLATFORMS

Generated Outputs may reference third-party automation platforms (such as Make, Zapier, n8n, Microsoft Power Automate, and Workato). Actimise is not affiliated with, endorsed by, or responsible for any third-party platform. Use of third-party platforms is subject to the respective platform's own terms of service, pricing, and data policies. Actimise accepts no liability for any third-party platform's behaviour, availability, or charges.

8. GOVERNING LAW AND JURISDICTION

This disclaimer shall be governed by and construed in accordance with the laws of England and Wales. The parties irrevocably agree that the courts of England and Wales shall have exclusive jurisdiction.

────────────────────────────────────────────────────────────────

SIGNATURE

By typing your full legal name in the field below and clicking "I Agree & Continue", you:

• Confirm that you have read and understood this disclaimer in full;
• Acknowledge that automation blueprints are guides only and require expert review before implementation;
• Agree that you will not implement any automation in a production environment without thorough testing;
• Agree to be bound by the terms of this disclaimer; and
• Acknowledge that your typed name constitutes a valid electronic signature for the purposes of this agreement.

A record of this signature — including your name, email address, account role, date, time, and IP address — will be stored securely and made available to Actimise administrators.`;

export const DISCLAIMER_TEXT = `ACTIMISE PROCESS INTELLIGENCE
CONSULTANCY ENGAGEMENT DISCLAIMER AND LIABILITY WAIVER

Version ${DISCLAIMER_VERSION} — Effective April 2026

PLEASE READ THIS DISCLAIMER CAREFULLY BEFORE PROCEEDING. BY SIGNING BELOW, YOU CONFIRM THAT YOU HAVE READ, UNDERSTOOD, AND AGREED TO BE BOUND BY ITS TERMS ON BEHALF OF YOURSELF AND ANY ORGANISATION YOU REPRESENT.

────────────────────────────────────────────────────────────────

1. NATURE OF SERVICES

Actimise Process Intelligence Limited ("Actimise") provides process analysis, improvement recommendations, and advisory services ("Services"). All outputs produced during this engagement — including but not limited to process maps, diagnostic reports, improvement recommendations, implementation plans, and technology recommendations — are advisory in nature. They represent professional judgement based on information available at the time and do not constitute professional legal, financial, accounting, regulatory, or operational guarantees of any kind.

2. CLIENT RESPONSIBILITY AND INDEPENDENT DECISION-MAKING

The Client is solely and exclusively responsible for all decisions made in connection with any process changes, system implementations, organisational restructuring, or any other actions arising from or informed by Actimise's Services. The Client acknowledges that any action taken in reliance on Actimise's outputs is taken at the Client's own risk and discretion.

The Client represents that it has independent expertise or access to independent professional advice sufficient to evaluate the appropriateness of any recommendations for its specific circumstances.

3. EXCLUSION OF LIABILITY

To the maximum extent permitted by applicable law, Actimise shall not be liable for any:

(a) Direct loss, including loss of revenue, profits, contracts, or anticipated savings;
(b) Indirect or consequential loss, including business interruption, loss of goodwill, or reputational damage;
(c) Loss or corruption of data or information systems;
(d) Any loss arising from the Client's failure to implement recommendations correctly or completely;
(e) Any loss arising from circumstances outside Actimise's reasonable control, including changes in market conditions, regulatory changes, or third-party system failures.

This exclusion applies whether such loss arises in contract, tort (including negligence), breach of statutory duty, or otherwise.

4. NO GUARANTEE OF RESULTS

Process improvement outcomes cannot be guaranteed. The quality and accuracy of Actimise's outputs are dependent upon the accuracy, completeness, and timeliness of information provided by the Client. Actimise makes no warranty, express or implied, that any recommendation will achieve a particular business outcome or return on investment. Actual results may differ materially from any projected improvements due to implementation quality, organisational context, market conditions, and other factors outside Actimise's control.

5. LIMITATION OF LIABILITY

Notwithstanding any other provision of this disclaimer, to the maximum extent permitted by applicable law, Actimise's aggregate liability to the Client in connection with this engagement — whether arising in contract, tort, or otherwise — shall not exceed the total fees paid by the Client to Actimise in the three (3) calendar months immediately preceding the event giving rise to the claim.

Nothing in this disclaimer shall limit or exclude liability for death or personal injury caused by negligence, fraud or fraudulent misrepresentation, or any other liability that cannot be excluded or limited by applicable law.

6. CONFIDENTIALITY

Actimise treats all Client information as strictly confidential. Information disclosed by the Client will not be shared with third parties without the Client's prior written consent, except where disclosure is required by law, court order, or regulatory authority, or where necessary to deliver the agreed Services (e.g. use of encrypted cloud processing).

7. DATA PROCESSING AND SECURITY

By proceeding with this engagement, the Client consents to the processing of business process data and organisational information for the purpose of delivering the agreed Services. All data submitted to the Actimise platform is encrypted at rest using AES-256-GCM industry-standard encryption. Actimise operates in accordance with applicable data protection legislation including the UK GDPR.

8. INTELLECTUAL PROPERTY

All methodologies, frameworks, templates, and tools used or developed by Actimise in delivering the Services remain the exclusive intellectual property of Actimise. The Client is granted a non-exclusive, non-transferable licence to use deliverables produced specifically for this engagement for its own internal business purposes only.

9. GOVERNING LAW AND JURISDICTION

This disclaimer and any dispute or claim arising out of or in connection with it (including non-contractual disputes or claims) shall be governed by and construed in accordance with the laws of England and Wales. The parties irrevocably agree that the courts of England and Wales shall have exclusive jurisdiction to settle any dispute or claim.

10. ENTIRE AGREEMENT

This disclaimer, together with any engagement letter or statement of work agreed between the parties, constitutes the entire agreement between Actimise and the Client in relation to the Services and supersedes any prior representations, discussions, or understandings.

────────────────────────────────────────────────────────────────

SIGNATURE

By typing your full legal name in the field below and clicking "I Agree & Proceed", you:

• Confirm that you are authorised to enter into this agreement on behalf of your organisation;
• Acknowledge that you have read and understood this disclaimer in full;
• Agree to be bound by its terms; and
• Acknowledge that your typed name constitutes a valid electronic signature for the purposes of this agreement.

A record of this signature — including your name, email address, account role, date, time, and IP address — will be stored securely and made available to Actimise administrators.`;

interface Props {
  open: boolean;
  onAccept: (signerName: string) => void;
  onCancel: () => void;
  loading?: boolean;
}

export function DisclaimerModal({ open, onAccept, onCancel, loading = false }: Props) {
  const [scrolledToBottom, setScrolledToBottom] = useState(false);
  const [agreed, setAgreed] = useState(false);
  const [signerName, setSignerName] = useState("");
  const scrollRef = useRef<HTMLDivElement>(null);

  // Reset state each time the modal opens
  useEffect(() => {
    if (open) {
      setScrolledToBottom(false);
      setAgreed(false);
      setSignerName("");
    }
  }, [open]);

  const handleScroll = (e: React.UIEvent<HTMLDivElement>) => {
    const el = e.currentTarget;
    const atBottom = el.scrollTop + el.clientHeight >= el.scrollHeight - 20;
    if (atBottom) setScrolledToBottom(true);
  };

  const canProceed = scrolledToBottom && agreed && signerName.trim().length >= 2;

  const handleAccept = () => {
    if (!canProceed) return;
    onAccept(signerName.trim());
  };

  const handleOpenChange = (open: boolean) => {
    if (!open) onCancel();
  };

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="max-w-3xl max-h-[90vh] flex flex-col gap-0 p-0 overflow-hidden">
        {/* Header */}
        <div className="px-6 pt-6 pb-4 border-b shrink-0">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2.5 text-lg">
              <div className="h-8 w-8 rounded-lg bg-primary/10 flex items-center justify-center shrink-0">
                <Shield className="h-4.5 w-4.5 text-primary" />
              </div>
              Engagement Disclaimer & Liability Waiver
            </DialogTitle>
            <DialogDescription className="mt-1">
              You must read and sign this disclaimer before starting an engagement. It protects both parties and creates a legal record of your agreement.
            </DialogDescription>
          </DialogHeader>
        </div>

        {/* Scroll area */}
        <div className="flex-1 overflow-hidden px-6 py-4">
          <div
            className="h-72 overflow-y-auto rounded-lg border bg-muted/30 p-4 text-xs font-mono leading-relaxed text-muted-foreground whitespace-pre-wrap"
            onScroll={handleScroll}
          >
            {DISCLAIMER_TEXT}
          </div>
          {!scrolledToBottom && (
            <p className="text-xs text-amber-600 dark:text-amber-400 mt-2 flex items-center gap-1.5">
              <FileText className="h-3.5 w-3.5 shrink-0" />
              Please scroll to the bottom to read the full disclaimer before proceeding.
            </p>
          )}
          {scrolledToBottom && (
            <p className="text-xs text-emerald-600 dark:text-emerald-400 mt-2 flex items-center gap-1.5">
              <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
              You have read the full disclaimer.
            </p>
          )}
        </div>

        {/* Signature section */}
        <div className="px-6 pb-6 space-y-4 border-t pt-4 shrink-0">
          <div className="flex items-start gap-3">
            <Checkbox
              id="disclaimer-agree"
              checked={agreed}
              onCheckedChange={v => setAgreed(v === true)}
              disabled={!scrolledToBottom}
              className="mt-0.5"
            />
            <Label htmlFor="disclaimer-agree" className={cn("text-sm leading-relaxed cursor-pointer", !scrolledToBottom && "text-muted-foreground")}>
              I confirm that I have read and understood this disclaimer in full, that I am authorised to enter into this agreement on behalf of my organisation, and I agree to be bound by its terms.
            </Label>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="signer-name" className="text-sm font-medium">
              Full Legal Name <span className="text-destructive">*</span>
            </Label>
            <Input
              id="signer-name"
              value={signerName}
              onChange={e => setSignerName(e.target.value)}
              placeholder="Type your full legal name to sign"
              disabled={!agreed}
              className={cn(!agreed && "opacity-50")}
            />
            <p className="text-xs text-muted-foreground">
              Your typed name constitutes a valid electronic signature. This will be recorded with your email, role, timestamp, and IP address.
            </p>
          </div>

          <div className="flex gap-3 pt-1">
            <Button variant="outline" onClick={onCancel} className="flex-1" disabled={loading}>
              Cancel
            </Button>
            <Button
              onClick={handleAccept}
              disabled={!canProceed || loading}
              className="flex-1"
            >
              {loading ? "Signing…" : "I Agree & Proceed"}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
