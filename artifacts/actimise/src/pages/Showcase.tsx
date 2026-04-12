import { useState } from "react";
import { cn } from "@/lib/utils";
import { Logo } from "@/components/Logo";
import {
  CheckCircle2, Circle, Lock, ChevronRight, Star, Zap, Shield, BarChart3,
  Search, Users, FileText, Map, Wrench, Rocket, Activity,
  ArrowRight, Clock, AlertTriangle, CheckCheck, Target, TrendingUp,
  Building2, BookOpen, Lightbulb, Flag, Calendar, ClipboardList, Play,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";

const PHASES = [
  {
    num: 1, key: "discovery", label: "Discovery", icon: Search,
    colour: "bg-slate-600", lightBg: "bg-slate-50 dark:bg-slate-800/40",
    border: "border-slate-200 dark:border-slate-700",
    desc: "Understand your process end-to-end",
  },
  {
    num: 2, key: "capture", label: "Capture", icon: Map,
    colour: "bg-blue-600", lightBg: "bg-blue-50 dark:bg-blue-900/20",
    border: "border-blue-200 dark:border-blue-800",
    desc: "Map the AS-IS state in detail",
  },
  {
    num: 3, key: "diagnose", label: "Diagnose", icon: Activity,
    colour: "bg-amber-600", lightBg: "bg-amber-50 dark:bg-amber-900/20",
    border: "border-amber-200 dark:border-amber-800",
    desc: "Identify root causes and pain points",
  },
  {
    num: 4, key: "design", label: "Design", icon: Lightbulb,
    colour: "bg-violet-600", lightBg: "bg-violet-50 dark:bg-violet-900/20",
    border: "border-violet-200 dark:border-violet-800",
    desc: "Shape the future-state process",
  },
  {
    num: 5, key: "plan", label: "Plan", icon: Calendar,
    colour: "bg-green-600", lightBg: "bg-green-50 dark:bg-green-900/20",
    border: "border-green-200 dark:border-green-800",
    desc: "Build your implementation roadmap",
  },
  {
    num: 6, key: "enable", label: "Enable", icon: BookOpen,
    colour: "bg-orange-600", lightBg: "bg-orange-50 dark:bg-orange-900/20",
    border: "border-orange-200 dark:border-orange-800",
    desc: "Prepare the organisation for change",
  },
  {
    num: 7, key: "implement", label: "Implement", icon: Rocket,
    colour: "bg-rose-600", lightBg: "bg-rose-50 dark:bg-rose-900/20",
    border: "border-rose-200 dark:border-rose-800",
    desc: "Execute the changes with confidence",
  },
  {
    num: 8, key: "measure", label: "Measure", icon: BarChart3,
    colour: "bg-emerald-600", lightBg: "bg-emerald-50 dark:bg-emerald-900/20",
    border: "border-emerald-200 dark:border-emerald-800",
    desc: "Track benefits and prove ROI",
  },
];

function DiscoveryContent() {
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="rounded-xl border bg-card p-5 space-y-3">
          <p className="text-xs font-bold uppercase tracking-widest text-muted-foreground">Process Definition</p>
          <dl className="space-y-2 text-sm">
            {[
              ["Process Name", "Finance Purchase Order Process"],
              ["Trigger / Start Event", "Purchase requisition approved by line manager"],
              ["End State", "Supplier invoice paid and reconciled in ERP"],
              ["Process Owner", "Joanna Wells, Finance Director"],
              ["Frequency", "~220 transactions per week"],
            ].map(([k, v]) => (
              <div key={k} className="flex gap-3">
                <dt className="w-36 shrink-0 text-muted-foreground">{k}</dt>
                <dd className="font-medium">{v}</dd>
              </div>
            ))}
          </dl>
        </div>
        <div className="rounded-xl border bg-card p-5 space-y-3">
          <p className="text-xs font-bold uppercase tracking-widest text-muted-foreground">Stakeholders</p>
          <div className="space-y-2">
            {[
              { name: "Joanna Wells", role: "Finance Director", dept: "Finance", type: "Owner" },
              { name: "Marcus Chan", role: "AP Team Lead", dept: "Finance", type: "Operator" },
              { name: "Sarah Okonkwo", role: "IT Systems Manager", dept: "IT", type: "Support" },
              { name: "David Reeves", role: "Procurement Manager", dept: "Procurement", type: "Input" },
            ].map(s => (
              <div key={s.name} className="flex items-center justify-between text-sm">
                <div className="flex items-center gap-2.5">
                  <div className="h-7 w-7 rounded-full bg-primary/15 flex items-center justify-center text-xs font-bold text-primary">{s.name[0]}</div>
                  <div>
                    <p className="font-medium leading-tight">{s.name}</p>
                    <p className="text-xs text-muted-foreground">{s.role} · {s.dept}</p>
                  </div>
                </div>
                <Badge variant="outline" className="text-xs">{s.type}</Badge>
              </div>
            ))}
          </div>
        </div>
      </div>
      <div className="rounded-xl border bg-card p-5 space-y-3">
        <div className="flex items-center gap-2">
          <Zap className="h-4 w-4 text-primary" />
          <p className="text-xs font-bold uppercase tracking-widest text-muted-foreground">AI-Generated Problem Statement</p>
        </div>
        <p className="text-sm leading-relaxed text-foreground">
          The Finance Purchase Order process at Meridian Holdings currently operates across four separate systems with no single point of oversight. Approval bottlenecks concentrate around two senior approvers who handle all orders above £5,000, creating a median cycle time of 11 days — 3× the industry benchmark. Manual re-keying of data between systems drives an error rate of approximately 14%, resulting in delayed payments, supplier relationship strain, and a documented spend leakage of ~£180k per annum. The opportunity for structured process improvement is significant.
        </p>
        <div className="flex gap-2 flex-wrap mt-2">
          {["Approval bottleneck", "Manual re-keying", "Multi-system fragmentation", "Spend leakage"].map(t => (
            <Badge key={t} variant="secondary" className="text-xs">{t}</Badge>
          ))}
        </div>
      </div>
    </div>
  );
}

function CaptureContent() {
  const steps = [
    { id: 1, actor: "Procurement", action: "Raise Purchase Requisition in ERP", system: "SAP Ariba", issue: false },
    { id: 2, actor: "Line Manager", action: "Review and approve requisition (email)", system: "Email / Outlook", issue: true },
    { id: 3, actor: "Procurement", action: "Convert to Purchase Order in Ariba", system: "SAP Ariba", issue: false },
    { id: 4, actor: "Supplier", action: "Receive PO and deliver goods/services", system: "Email", issue: false },
    { id: 5, actor: "AP Team", action: "Receive supplier invoice (email / post)", system: "Email / Post", issue: true },
    { id: 6, actor: "AP Team", action: "Manually re-key invoice into finance system", system: "Sage 200", issue: true },
    { id: 7, actor: "AP Team", action: "Three-way match: PO · Invoice · Receipt", system: "Manual spreadsheet", issue: true },
    { id: 8, actor: "Finance Director", action: "Approve for payment (invoices >£5k)", system: "Email / Outlook", issue: true },
    { id: 9, actor: "AP Team", action: "Schedule payment run", system: "Sage 200", issue: false },
    { id: 10, actor: "AP Team", action: "Post payment and reconcile in ledger", system: "Sage 200", issue: false },
  ];
  return (
    <div className="space-y-5">
      <div className="rounded-xl border bg-card overflow-hidden">
        <div className="px-5 py-3 border-b bg-muted/30 flex items-center justify-between">
          <p className="text-xs font-bold uppercase tracking-widest text-muted-foreground">AS-IS Process Swimlane — 10 Steps Mapped</p>
          <Badge className="bg-blue-100 text-blue-800 text-xs border-0">Capture complete</Badge>
        </div>
        <div className="divide-y">
          {steps.map(s => (
            <div key={s.id} className={cn("flex items-center gap-3 px-5 py-3 text-sm", s.issue ? "bg-red-50/50 dark:bg-red-500/5" : "")}>
              <span className="h-6 w-6 rounded-full bg-muted flex items-center justify-center text-xs font-bold shrink-0">{s.id}</span>
              <span className="w-28 text-xs text-muted-foreground shrink-0">{s.actor}</span>
              <span className="flex-1 font-medium">{s.action}</span>
              <span className="hidden sm:block text-xs text-muted-foreground w-32 text-right shrink-0">{s.system}</span>
              {s.issue && <AlertTriangle className="h-3.5 w-3.5 text-red-400 shrink-0" />}
            </div>
          ))}
        </div>
      </div>
      <div className="grid grid-cols-3 gap-4 text-center">
        {[
          { label: "Steps mapped", value: "10" },
          { label: "Systems involved", value: "4" },
          { label: "Pain points flagged", value: "5" },
        ].map(({ label, value }) => (
          <div key={label} className="rounded-xl border bg-card p-4">
            <p className="text-3xl font-bold text-primary">{value}</p>
            <p className="text-xs text-muted-foreground mt-1">{label}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

function DiagnoseContent() {
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {[
          { score: 82, label: "Efficiency Score", colour: "text-red-600", bg: "bg-red-500" },
          { score: 64, label: "Automation Potential", colour: "text-amber-600", bg: "bg-amber-500" },
          { score: 71, label: "Data Quality", colour: "text-amber-600", bg: "bg-amber-500" },
        ].map(({ score, label, colour, bg }) => (
          <div key={label} className="rounded-xl border bg-card p-4 text-center space-y-2">
            <p className={cn("text-4xl font-bold", colour)}>{score}</p>
            <Progress value={score} className="h-1.5" indicatorClassName={bg} />
            <p className="text-xs text-muted-foreground">{label} opportunity</p>
          </div>
        ))}
      </div>
      <div className="rounded-xl border bg-card overflow-hidden">
        <div className="px-5 py-3 border-b bg-muted/30">
          <p className="text-xs font-bold uppercase tracking-widest text-muted-foreground">Root Causes Identified (5)</p>
        </div>
        <div className="divide-y">
          {[
            { cause: "Approval concentration risk", severity: "Critical", symptom: "Two approvers covering all >£5k invoices creates 4-day avg wait", evidence: "13 interviews, ERP data" },
            { cause: "Manual invoice ingestion", severity: "High", symptom: "AP team spending 40% of time re-keying data from email / post", evidence: "Time study, 3 walkthroughs" },
            { cause: "No automated 3-way match", severity: "High", symptom: "Spreadsheet-based matching drives 14% error rate on first pass", evidence: "ERP exception logs" },
            { cause: "Disconnected systems (4)", severity: "Medium", symptom: "No single source of truth; approvals tracked in email threads", evidence: "System audit, IT review" },
            { cause: "Supplier onboarding gaps", severity: "Medium", symptom: "23% of late payments traced to incorrect supplier bank details", evidence: "Payment data 12 months" },
          ].map(r => (
            <div key={r.cause} className="px-5 py-3.5 text-sm space-y-0.5">
              <div className="flex items-center gap-2.5">
                <Badge className={cn("text-xs border-0 shrink-0", r.severity === "Critical" ? "bg-red-100 text-red-800 dark:bg-red-500/20 dark:text-red-300" : r.severity === "High" ? "bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300" : "bg-blue-100 text-blue-800 dark:bg-blue-500/20 dark:text-blue-300")}>{r.severity}</Badge>
                <p className="font-semibold">{r.cause}</p>
              </div>
              <p className="text-xs text-muted-foreground pl-14">{r.symptom}</p>
              <p className="text-xs text-muted-foreground pl-14 italic">Evidence: {r.evidence}</p>
            </div>
          ))}
        </div>
      </div>
      <div className="rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-900/20 p-5">
        <p className="text-xs font-bold uppercase tracking-widest text-emerald-700 dark:text-emerald-400 mb-2">Business Case Estimate</p>
        <p className="text-sm leading-relaxed text-emerald-900 dark:text-emerald-200">
          Addressing the top three root causes — approval concentration, manual ingestion, and lack of automated matching — is estimated to reduce average cycle time from 11 days to <strong>3.5 days</strong>, cut error rates to &lt;2%, and recover approximately <strong>£220k–£290k per annum</strong> through reduced rework, faster payment discounts captured, and AP staff redeployment.
        </p>
      </div>
    </div>
  );
}

function DesignContent() {
  const steps = [
    { id: 1, actor: "Procurement", action: "Raise PR in Ariba (auto-validates budget code)", type: "existing" },
    { id: 2, actor: "System", action: "Automated approval routing by value tier (<£1k auto-approved, £1k–£5k line manager, >£5k finance)", type: "new" },
    { id: 3, actor: "Procurement", action: "PO generated and sent to supplier automatically", type: "improved" },
    { id: 4, actor: "Supplier", action: "Invoice submitted via supplier portal (structured data)", type: "new" },
    { id: 5, actor: "System", action: "AI-assisted 3-way match (PO · GRN · Invoice) — exceptions flagged only", type: "new" },
    { id: 6, actor: "AP Team", action: "Exception review only (~15% of invoices)", type: "improved" },
    { id: 7, actor: "System", action: "Scheduled payment run — straight-through for matched invoices", type: "new" },
    { id: 8, actor: "AP Team", action: "Reconciliation report auto-generated in Sage 200", type: "improved" },
  ];
  const typeStyle: Record<string, string> = {
    existing: "bg-slate-100 text-slate-600 dark:bg-slate-700 dark:text-slate-300",
    improved: "bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300",
    new: "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300",
  };
  return (
    <div className="space-y-5">
      <div className="rounded-xl border bg-card overflow-hidden">
        <div className="px-5 py-3 border-b bg-muted/30 flex items-center justify-between">
          <p className="text-xs font-bold uppercase tracking-widest text-muted-foreground">TO-BE Process Design — 8 Steps (vs 10 AS-IS)</p>
          <div className="flex gap-2">
            {[["existing", "Unchanged"], ["improved", "Improved"], ["new", "New / Automated"]].map(([t, l]) => (
              <span key={t} className={cn("text-[10px] px-2 py-0.5 rounded font-medium", typeStyle[t])}>{l}</span>
            ))}
          </div>
        </div>
        <div className="divide-y">
          {steps.map(s => (
            <div key={s.id} className="flex items-center gap-3 px-5 py-3 text-sm">
              <span className="h-6 w-6 rounded-full bg-muted flex items-center justify-center text-xs font-bold shrink-0">{s.id}</span>
              <span className="w-28 text-xs text-muted-foreground shrink-0">{s.actor}</span>
              <span className="flex-1 font-medium">{s.action}</span>
              <Badge className={cn("text-xs border-0 shrink-0", typeStyle[s.type])}>{s.type === "existing" ? "Unchanged" : s.type === "improved" ? "Improved" : "New"}</Badge>
            </div>
          ))}
        </div>
      </div>
      <div className="grid grid-cols-2 md:grid-cols-4 gap-3 text-center">
        {[
          { label: "Steps", before: "10", after: "8" },
          { label: "Systems", before: "4", after: "2" },
          { label: "Avg cycle time", before: "11d", after: "3.5d" },
          { label: "Error rate", before: "14%", after: "<2%" },
        ].map(({ label, before, after }) => (
          <div key={label} className="rounded-xl border bg-card p-3 space-y-1">
            <p className="text-xs text-muted-foreground">{label}</p>
            <div className="flex items-center justify-center gap-2 text-sm">
              <span className="text-red-500 line-through font-medium">{before}</span>
              <ArrowRight className="h-3 w-3 text-muted-foreground shrink-0" />
              <span className="text-emerald-600 font-bold">{after}</span>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

function PlanContent() {
  const items = [
    { id: "P1", title: "Deploy supplier e-invoicing portal", owner: "Sarah Okonkwo", due: "Week 3", status: "complete", priority: "High" },
    { id: "P2", title: "Configure tiered approval rules in Ariba", owner: "Marcus Chan", due: "Week 4", status: "complete", priority: "High" },
    { id: "P3", title: "Build automated 3-way match ruleset", owner: "Sarah Okonkwo", due: "Week 6", status: "in_progress", priority: "High" },
    { id: "P4", title: "Supplier communication & onboarding campaign", owner: "David Reeves", due: "Week 5", status: "complete", priority: "Medium" },
    { id: "P5", title: "AP team re-training on exception workflow", owner: "Joanna Wells", due: "Week 7", status: "in_progress", priority: "Medium" },
    { id: "P6", title: "Decommission legacy spreadsheet tracker", owner: "Marcus Chan", due: "Week 8", status: "not_started", priority: "Low" },
    { id: "P7", title: "Parallel-run period (4 weeks) and sign-off", owner: "Joanna Wells", due: "Week 12", status: "not_started", priority: "High" },
    { id: "P8", title: "Go-live and hypercare monitoring", owner: "Joanna Wells", due: "Week 13", status: "not_started", priority: "High" },
  ];
  const statusConfig: Record<string, { label: string; colour: string; icon: any }> = {
    complete: { label: "Complete", colour: "text-emerald-600", icon: CheckCheck },
    in_progress: { label: "In progress", colour: "text-blue-600", icon: Clock },
    not_started: { label: "Not started", colour: "text-muted-foreground", icon: Circle },
  };
  const priorities: Record<string, string> = {
    High: "bg-red-100 text-red-800 dark:bg-red-500/20 dark:text-red-300",
    Medium: "bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300",
    Low: "bg-slate-100 text-slate-600 dark:bg-slate-700 dark:text-slate-300",
  };
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-3 gap-4 text-center">
        {[
          { label: "Tasks complete", value: "3 / 8", colour: "text-emerald-600" },
          { label: "In progress", value: "2", colour: "text-blue-600" },
          { label: "Weeks to go-live", value: "8", colour: "text-primary" },
        ].map(({ label, value, colour }) => (
          <div key={label} className="rounded-xl border bg-card p-4">
            <p className={cn("text-3xl font-bold", colour)}>{value}</p>
            <p className="text-xs text-muted-foreground mt-1">{label}</p>
          </div>
        ))}
      </div>
      <div className="rounded-xl border bg-card overflow-hidden">
        <div className="divide-y">
          {items.map(item => {
            const s = statusConfig[item.status];
            const Icon = s.icon;
            return (
              <div key={item.id} className="flex items-center gap-3 px-5 py-3.5 text-sm">
                <Icon className={cn("h-4 w-4 shrink-0", s.colour)} />
                <span className="flex-1 font-medium">{item.title}</span>
                <span className="hidden sm:block text-xs text-muted-foreground w-28 text-right">{item.owner.split(" ")[0]}</span>
                <span className="hidden sm:block text-xs text-muted-foreground w-14 text-right">{item.due}</span>
                <Badge className={cn("text-xs border-0 shrink-0 w-14 justify-center", priorities[item.priority])}>{item.priority}</Badge>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function EnableContent() {
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        {[
          { label: "SOPs generated", count: 4, icon: ClipboardList, colour: "text-orange-600" },
          { label: "Training modules", count: 3, icon: BookOpen, colour: "text-blue-600" },
          { label: "Governance cards", count: 2, icon: Shield, colour: "text-violet-600" },
        ].map(({ label, count, icon: Icon, colour }) => (
          <div key={label} className="rounded-xl border bg-card p-4 flex items-center gap-4">
            <div className={cn("h-10 w-10 rounded-lg bg-muted flex items-center justify-center shrink-0", colour)}>
              <Icon className="h-5 w-5" />
            </div>
            <div>
              <p className="text-2xl font-bold">{count}</p>
              <p className="text-xs text-muted-foreground">{label}</p>
            </div>
          </div>
        ))}
      </div>
      <div className="rounded-xl border bg-card overflow-hidden">
        <div className="px-5 py-3 border-b bg-muted/30">
          <p className="text-xs font-bold uppercase tracking-widest text-muted-foreground">SOPs Ready for Deployment</p>
        </div>
        <div className="divide-y">
          {[
            { title: "Supplier Invoice Submission via Portal", audience: "Suppliers", status: "Approved", pages: 6 },
            { title: "Exception Handling: Failed 3-Way Match", audience: "AP Team", status: "Approved", pages: 4 },
            { title: "Tiered Approval: How Routing Works", audience: "Line Managers", status: "In review", pages: 3 },
            { title: "Month-End Reconciliation Procedure", audience: "AP Team", status: "Approved", pages: 8 },
          ].map(sop => (
            <div key={sop.title} className="flex items-center gap-3 px-5 py-3.5 text-sm">
              <FileText className="h-4 w-4 text-muted-foreground shrink-0" />
              <div className="flex-1">
                <p className="font-medium">{sop.title}</p>
                <p className="text-xs text-muted-foreground">Audience: {sop.audience} · {sop.pages} pages</p>
              </div>
              <Badge className={cn("text-xs border-0 shrink-0", sop.status === "Approved" ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300" : "bg-amber-100 text-amber-800 dark:bg-amber-500/20 dark:text-amber-300")}>
                {sop.status}
              </Badge>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function ImplementContent() {
  return (
    <div className="space-y-5">
      <div className="rounded-xl border bg-card p-5 space-y-3">
        <p className="text-xs font-bold uppercase tracking-widest text-muted-foreground">Go-Live Status</p>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3">
          {[
            { label: "Day of go-live", value: "Week 13, Day 2", colour: "text-primary" },
            { label: "Invoices processed", value: "148", colour: "text-foreground" },
            { label: "Straight-through rate", value: "84%", colour: "text-emerald-600" },
            { label: "Open exceptions", value: "24", colour: "text-amber-600" },
          ].map(({ label, value, colour }) => (
            <div key={label} className="text-center p-3 rounded-lg border">
              <p className={cn("text-xl font-bold", colour)}>{value}</p>
              <p className="text-xs text-muted-foreground mt-0.5">{label}</p>
            </div>
          ))}
        </div>
      </div>
      <div className="rounded-xl border bg-card overflow-hidden">
        <div className="px-5 py-3 border-b bg-muted/30">
          <p className="text-xs font-bold uppercase tracking-widest text-muted-foreground">Quick Wins Log</p>
        </div>
        <div className="divide-y">
          {[
            { win: "Approval turnaround for <£1k orders reduced from 3.2 days to 4 hours (auto-approval live)", date: "Week 13", impact: "High" },
            { win: "Supplier portal onboarded — 67 of 90 key suppliers active, sending structured invoices", date: "Week 14", impact: "High" },
            { win: "3-way match auto-cleared 84% of invoices in first full week with zero manual intervention", date: "Week 14", impact: "High" },
            { win: "AP team's manual entry workload reduced by 74% — two FTEs redeployed to supplier query resolution", date: "Week 15", impact: "Medium" },
          ].map(w => (
            <div key={w.win} className="px-5 py-3.5 text-sm">
              <div className="flex items-start gap-2.5">
                <CheckCheck className="h-4 w-4 text-emerald-500 shrink-0 mt-0.5" />
                <div>
                  <p className="font-medium">{w.win}</p>
                  <p className="text-xs text-muted-foreground mt-0.5">{w.date} · Impact: {w.impact}</p>
                </div>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function MeasureContent() {
  return (
    <div className="space-y-5">
      <div className="rounded-xl border bg-card p-5 space-y-4">
        <p className="text-xs font-bold uppercase tracking-widest text-muted-foreground">Benefits Realised — 90-Day Review</p>
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
          {[
            { kpi: "Cycle time", baseline: "11.2 days", current: "3.1 days", improvement: "−72%", good: true },
            { kpi: "Error rate", baseline: "14%", current: "1.8%", improvement: "−87%", good: true },
            { kpi: "AP staff manual hours/wk", baseline: "210 hrs", current: "52 hrs", improvement: "−75%", good: true },
            { kpi: "Late payment penalties", baseline: "£34k/yr", current: "£4k/yr", improvement: "−88%", good: true },
          ].map(({ kpi, baseline, current, improvement }) => (
            <div key={kpi} className="rounded-lg border p-3 text-center space-y-1">
              <p className="text-xs text-muted-foreground">{kpi}</p>
              <p className="text-xs text-muted-foreground line-through">{baseline}</p>
              <p className="text-lg font-bold text-foreground">{current}</p>
              <p className="text-sm font-semibold text-emerald-600">{improvement}</p>
            </div>
          ))}
        </div>
      </div>
      <div className="rounded-xl border border-emerald-200 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-900/20 p-5 space-y-3">
        <div className="flex items-center gap-2">
          <TrendingUp className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />
          <p className="text-xs font-bold uppercase tracking-widest text-emerald-700 dark:text-emerald-400">ROI Summary</p>
        </div>
        <div className="grid grid-cols-3 gap-4 text-center">
          {[
            { label: "Annual savings", value: "£263,000", sub: "Year 1" },
            { label: "Implementation cost", value: "£72,000", sub: "One-time" },
            { label: "Payback period", value: "3.3 months", sub: "From go-live" },
          ].map(({ label, value, sub }) => (
            <div key={label}>
              <p className="text-xl font-bold text-emerald-800 dark:text-emerald-300">{value}</p>
              <p className="text-xs text-emerald-700 dark:text-emerald-400">{label}</p>
              <p className="text-xs text-emerald-600 dark:text-emerald-500 opacity-70">{sub}</p>
            </div>
          ))}
        </div>
      </div>
      <div className="rounded-xl border bg-card p-5">
        <p className="text-xs font-bold uppercase tracking-widest text-muted-foreground mb-3">Recommendations for Continuous Improvement</p>
        <ul className="space-y-2 text-sm">
          {[
            "Extend supplier portal to remaining 23 suppliers not yet onboarded (estimated 4% further straight-through gain)",
            "Introduce dynamic discounting to capture early payment discounts from top 10 suppliers (~£18k annual benefit)",
            "Schedule 6-month process health check — review exception categories and update auto-match rules",
          ].map(r => (
            <li key={r} className="flex items-start gap-2.5">
              <Flag className="h-4 w-4 text-primary shrink-0 mt-0.5" />
              <span>{r}</span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}

const PHASE_CONTENT: Record<string, React.ReactNode> = {
  discovery: <DiscoveryContent />,
  capture: <CaptureContent />,
  diagnose: <DiagnoseContent />,
  design: <DesignContent />,
  plan: <PlanContent />,
  enable: <EnableContent />,
  implement: <ImplementContent />,
  measure: <MeasureContent />,
};

export default function ShowcasePage() {
  const [activePhase, setActivePhase] = useState(1);
  const phase = PHASES[activePhase - 1];
  const PhaseIcon = phase.icon;

  return (
    <div className="min-h-screen bg-background flex flex-col">
      {/* Demo mode banner */}
      <div className="bg-primary text-primary-foreground py-2 px-4 text-center text-xs font-medium flex items-center justify-center gap-2">
        <Play className="h-3 w-3 shrink-0" />
        This is an interactive demo — all data shown is illustrative. Each phase reflects a real client engagement journey.
        <a href="/portal/login" className="underline underline-offset-2 opacity-80 hover:opacity-100 ml-2">Sign in to your portal →</a>
      </div>

      {/* Header */}
      <header className="border-b bg-card/80 backdrop-blur-sm sticky top-0 z-30">
        <div className="max-w-6xl mx-auto px-4 py-3 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Logo className="h-7" />
            <div className="h-4 w-px bg-border hidden sm:block" />
            <p className="text-sm text-muted-foreground hidden sm:block">Process Intelligence Platform — Client Portal</p>
          </div>
          <div className="flex items-center gap-2">
            <Badge variant="outline" className="text-xs gap-1.5"><Building2 className="h-3 w-3" />Meridian Holdings</Badge>
            <Badge className="bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300 text-xs border-0 gap-1"><CheckCircle2 className="h-3 w-3" />All 8 phases complete</Badge>
          </div>
        </div>
      </header>

      <div className="max-w-6xl mx-auto px-4 py-6 w-full flex-1">
        {/* Engagement header */}
        <div className="mb-6">
          <h1 className="text-xl font-bold">Finance Purchase Order Process</h1>
          <p className="text-sm text-muted-foreground mt-0.5">Meridian Holdings · End-to-end process improvement programme · Completed</p>
        </div>

        {/* Phase progress bar */}
        <div className="mb-6">
          <Progress value={100} className="h-2" indicatorClassName="bg-emerald-500" />
          <p className="text-xs text-muted-foreground mt-1.5">All 8 phases complete — 13 weeks from kick-off to go-live</p>
        </div>

        {/* Phase navigation tabs */}
        <div className="flex gap-1 overflow-x-auto pb-1 mb-6">
          {PHASES.map(p => {
            const Icon = p.icon;
            const isActive = p.num === activePhase;
            return (
              <button
                key={p.key}
                onClick={() => setActivePhase(p.num)}
                className={cn(
                  "flex items-center gap-2 px-3 py-2 rounded-lg text-sm font-medium whitespace-nowrap transition-all shrink-0",
                  isActive
                    ? "bg-primary text-primary-foreground shadow-sm"
                    : "text-muted-foreground hover:text-foreground hover:bg-muted/60"
                )}
              >
                <span className={cn("h-5 w-5 rounded-full text-[10px] font-bold flex items-center justify-center shrink-0", isActive ? "bg-white/20 text-white" : "bg-muted")}>
                  {p.num}
                </span>
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span className="hidden sm:inline">{p.label}</span>
              </button>
            );
          })}
        </div>

        {/* Phase content */}
        <div className="space-y-2 mb-6">
          <div className="flex items-center gap-3">
            <div className={cn("h-10 w-10 rounded-xl flex items-center justify-center shrink-0", phase.colour)}>
              <PhaseIcon className="h-5 w-5 text-white" />
            </div>
            <div>
              <h2 className="text-lg font-semibold">Phase {phase.num}: {phase.label}</h2>
              <p className="text-sm text-muted-foreground">{phase.desc}</p>
            </div>
            <Badge className="ml-auto bg-emerald-100 text-emerald-800 dark:bg-emerald-500/20 dark:text-emerald-300 text-xs border-0 gap-1.5 shrink-0">
              <CheckCircle2 className="h-3.5 w-3.5" />Phase complete
            </Badge>
          </div>
        </div>

        {PHASE_CONTENT[phase.key]}

        {/* Phase navigation footer */}
        <div className="flex items-center justify-between mt-8 pt-6 border-t">
          <button
            onClick={() => setActivePhase(p => Math.max(1, p - 1))}
            disabled={activePhase === 1}
            className="flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground disabled:opacity-30 disabled:pointer-events-none transition-colors"
          >
            <ChevronRight className="h-4 w-4 rotate-180" />
            {activePhase > 1 ? `Phase ${activePhase - 1}: ${PHASES[activePhase - 2].label}` : "Previous"}
          </button>
          <button
            onClick={() => setActivePhase(p => Math.min(8, p + 1))}
            disabled={activePhase === 8}
            className="flex items-center gap-2 text-sm text-muted-foreground hover:text-foreground disabled:opacity-30 disabled:pointer-events-none transition-colors"
          >
            {activePhase < 8 ? `Phase ${activePhase + 1}: ${PHASES[activePhase].label}` : "Next"}
            <ChevronRight className="h-4 w-4" />
          </button>
        </div>
      </div>

      {/* CTA footer */}
      <footer className="border-t bg-slate-900 text-white py-10 px-4">
        <div className="max-w-2xl mx-auto text-center space-y-4">
          <div className="flex items-center justify-center gap-2 mb-2">
            <Star className="h-4 w-4 text-yellow-400" />
            <Star className="h-4 w-4 text-yellow-400" />
            <Star className="h-4 w-4 text-yellow-400" />
            <Star className="h-4 w-4 text-yellow-400" />
            <Star className="h-4 w-4 text-yellow-400" />
          </div>
          <h2 className="text-2xl font-bold">Ready to transform your processes?</h2>
          <p className="text-slate-300 text-sm leading-relaxed">
            This is what your engagement looks like — fully transparent, AI-assisted, and delivered end-to-end with measurable results. Get in touch to discuss your process improvement opportunity.
          </p>
          <div className="flex gap-3 justify-center flex-wrap pt-2">
            <Button asChild className="gap-2">
              <a href="/start">
                <Rocket className="h-4 w-4" />
                Start your engagement
              </a>
            </Button>
            <Button variant="outline" asChild className="gap-2 border-white/20 text-white hover:bg-white/10 hover:text-white">
              <a href="/guide">
                <BookOpen className="h-4 w-4" />
                How it works
              </a>
            </Button>
          </div>
        </div>
      </footer>
    </div>
  );
}
