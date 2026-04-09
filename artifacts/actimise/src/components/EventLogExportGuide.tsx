import { useState } from "react";
import {
  ChevronDown, ChevronRight, Database, FileSpreadsheet,
  Lightbulb, Monitor, BarChart3, HelpCircle,
} from "lucide-react";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";

interface SystemGuide {
  name: string;
  icon?: string;
  badge?: string;
  where: string;
  steps: string[];
  tip?: string;
  columns?: string;
}

const SYSTEMS: SystemGuide[] = [
  {
    name: "SAP (ERP / S/4HANA)",
    icon: "⚙️",
    badge: "Common",
    where: "Use transaction codes to export activity tables",
    steps: [
      "For purchase orders: use transaction ME2M or ME2L → Export list → Spreadsheet",
      "For workflow history: transaction SWI1 → set date range → export to Excel",
      "For general document change history: SE16 → table CDHDR or CDPOS → download",
      "Alternatively, ask your SAP basis team to run a query on CDHDR (Change Header) — it contains Case ID, Activity, Timestamp, and User for every document change",
    ],
    columns: "Object value (Case ID), Change type (Activity), Changed at (Timestamp), Username (Resource)",
    tip: "Even a basic SAP export from CDHDR with 'Object value', 'Change type', 'Changed at', and 'Username' gives us everything we need.",
  },
  {
    name: "Salesforce / Salesforce CRM",
    icon: "☁️",
    badge: "Common",
    where: "Use Reports or the Data Loader to pull activity history",
    steps: [
      "Go to Reports → New Report → select 'Activities' or 'Cases with History'",
      "Add columns: Case ID / Record ID, Subject or Stage (Activity), Created Date, Owner",
      "For field history: Reports → choose 'Field History' object (e.g. Opportunity Field History)",
      "Export as CSV using the 'Export Details' option at the top of the report",
      "For large volumes, use Data Loader (dataloader.salesforce.com) → Export → select the History object",
    ],
    columns: "RecordId (Case ID), Field (Activity), CreatedDate (Timestamp), CreatedById (Resource)",
    tip: "Salesforce Field History tables are ideal — every status change is logged automatically.",
  },
  {
    name: "ServiceNow",
    icon: "🔧",
    where: "Use the Activity Formatter or sys_audit tables",
    steps: [
      "Navigate to any task/incident list → right-click column header → Export to CSV",
      "For full audit trail: navigate to sys_audit.list in the URL bar",
      "Filter by table name (e.g. incident) and date range → Export",
      "Alternatively: Reports → New → select 'Audit' as data source",
    ],
    columns: "documentkey (Case ID), fieldname (Activity), sys_created_on (Timestamp), user (Resource)",
    tip: "The sys_audit table in ServiceNow contains every field change ever made — it's one of the best sources for process mining.",
  },
  {
    name: "Microsoft Dynamics 365",
    icon: "🪟",
    where: "Use Advanced Find or the Audit History feature",
    steps: [
      "Open Advanced Find → select an entity (e.g. Cases, Opportunities)",
      "Add columns: Record ID, Status Reason, Modified On, Owner",
      "Click 'Download File' → Excel",
      "For audit logs: Settings → Auditing → Audit Summary View → export",
    ],
    columns: "Record ID (Case ID), Old Value/Action (Activity), Event Date (Timestamp), User Login (Resource)",
    tip: "The Dynamics Audit History tracks every status transition — ask your Dynamics admin to enable auditing on the relevant entity if it isn't already on.",
  },
  {
    name: "Jira / Jira Service Management",
    icon: "📋",
    where: "Use JQL to export issue history or use the changelog API",
    steps: [
      "Go to Issues → Advanced Search (JQL)",
      "Enter a query like: project = YOUR_PROJECT AND updated >= -90d",
      "Click 'Export' → Export Issues (CSV - All fields) or use Excel CSV",
      "For status transitions specifically: use a plugin like 'Better Excel Exporter' or ask your Jira admin for a changelog export",
    ],
    columns: "Issue Key (Case ID), Status (Activity), Updated (Timestamp), Assignee (Resource)",
    tip: "A basic Jira CSV of issues with Status and Updated gives good results. For deeper accuracy, ask your admin for the changelog which shows every status transition.",
  },
  {
    name: "HubSpot",
    icon: "🟠",
    where: "Use the Export feature from Contacts, Deals, or Tickets",
    steps: [
      "Go to CRM → Deals / Tickets / Contacts → click Actions → Export",
      "Include properties: Record ID, Deal Stage, Create Date, Last Modified Date, Owner",
      "For activity log: use HubSpot's Engagement API or go to individual records and export Activity Feed",
    ],
    columns: "Record ID (Case ID), Deal Stage (Activity), Date (Timestamp), Owner (Resource)",
  },
  {
    name: "NetSuite",
    icon: "🔶",
    where: "Use Saved Searches to export transaction history",
    steps: [
      "Go to Reports → New Saved Search → select Transaction or Activity",
      "Add fields: Transaction ID, Transaction Type, Date, Assigned To / User",
      "Run the search and use the Export button (CSV or Excel)",
    ],
    columns: "Internal ID (Case ID), Transaction Type (Activity), Date (Timestamp), Employee (Resource)",
  },
  {
    name: "Oracle ERP / Fusion",
    icon: "🔴",
    where: "Use OTBI (Oracle Transactional Business Intelligence) or data export tools",
    steps: [
      "Log into Oracle Fusion → Navigator → Reports & Analytics",
      "Create a new analysis from 'Subject Areas' — look for Procurement or Financials Activity",
      "Alternatively, ask your Oracle DBA to query the WF_ITEMS or XLA_EVENTS tables",
      "Export the report to Excel",
    ],
    columns: "TRANSACTION_ID (Case ID), ACTIVITY_NAME (Activity), LAST_UPDATE_DATE (Timestamp), LAST_UPDATED_BY (Resource)",
    tip: "If direct Oracle access is available, a SQL query on WF_ITEMS with STATUS_CODE, BEGIN_DATE, and OWNER is the fastest route.",
  },
  {
    name: "Any system / Generic approach",
    icon: "📄",
    where: "Most business systems have an activity log or audit trail",
    steps: [
      "Look for an 'Activity Log', 'Audit Trail', 'History', or 'Timeline' section in your system",
      "If your system has a reporting or export module, look for reports labelled: task history, workflow history, transaction log, or event log",
      "Export as CSV or Excel — even a simple export with a row per event is enough",
      "If your IT team manages the system, ask them to export the activity/status-change table directly from the database",
    ],
    tip: "If you can't find an export option, a simple spreadsheet where each row is one action (e.g. one invoice processed, one approval given) works just as well — even if it's manually compiled.",
  },
];

export function EventLogExportGuide() {
  const [open, setOpen] = useState(false);
  const [expandedSystem, setExpandedSystem] = useState<string | null>(null);

  return (
    <div className="rounded-xl border-2 border-emerald-200 dark:border-emerald-700 bg-emerald-50 dark:bg-emerald-950/20 overflow-hidden">
      <button
        onClick={() => setOpen(!open)}
        className="w-full flex items-start justify-between gap-4 p-4 text-left hover:brightness-95 transition-all"
      >
        <div className="flex items-start gap-3">
          <Database className="h-5 w-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
          <div>
            <p className="font-semibold text-sm text-foreground">How to export your event log</p>
            <p className="text-sm text-muted-foreground mt-0.5">
              Step-by-step guides for SAP, Salesforce, ServiceNow, Dynamics, Jira, and more
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2 shrink-0">
          <span className="text-xs text-muted-foreground font-medium hidden sm:block">
            {open ? "Hide guide" : "Show export guide"}
          </span>
          <ChevronDown className={cn("h-4 w-4 text-muted-foreground transition-transform", open && "rotate-180")} />
        </div>
      </button>

      {open && (
        <div className="border-t border-emerald-200 dark:border-emerald-700 bg-white/50 dark:bg-black/20 space-y-5 p-4">

          {/* Why event logs section */}
          <div className="rounded-lg border border-emerald-200 dark:border-emerald-600/40 bg-emerald-50 dark:bg-emerald-900/20 p-4 space-y-3">
            <div className="flex items-center gap-2">
              <Lightbulb className="h-4 w-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
              <p className="text-sm font-semibold text-emerald-800 dark:text-emerald-300">
                Why event logs are the most accurate source
              </p>
            </div>
            <p className="text-sm text-foreground leading-relaxed">
              When people describe their process from memory, they describe how it <em>should</em> work — not how it <em>actually</em> works. Event logs capture every action that really happened: who did what, in what order, and when. This makes them far more accurate than interviews or walkthroughs.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="bg-white dark:bg-white/5 rounded-lg p-3 border border-emerald-100 dark:border-emerald-700/40">
                <div className="flex items-center gap-1.5 mb-1">
                  <BarChart3 className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                  <p className="text-xs font-semibold text-emerald-800 dark:text-emerald-300">Real data</p>
                </div>
                <p className="text-xs text-muted-foreground">Shows the actual frequency of steps, not estimates</p>
              </div>
              <div className="bg-white dark:bg-white/5 rounded-lg p-3 border border-emerald-100 dark:border-emerald-700/40">
                <div className="flex items-center gap-1.5 mb-1">
                  <Monitor className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                  <p className="text-xs font-semibold text-emerald-800 dark:text-emerald-300">Hidden variants</p>
                </div>
                <p className="text-xs text-muted-foreground">Reveals rework loops and exceptions that people forget to mention</p>
              </div>
              <div className="bg-white dark:bg-white/5 rounded-lg p-3 border border-emerald-100 dark:border-emerald-700/40">
                <div className="flex items-center gap-1.5 mb-1">
                  <HelpCircle className="h-3.5 w-3.5 text-emerald-600 dark:text-emerald-400" />
                  <p className="text-xs font-semibold text-emerald-800 dark:text-emerald-300">No effort</p>
                </div>
                <p className="text-xs text-muted-foreground">Your system already recorded it — no manual work needed</p>
              </div>
            </div>
          </div>

          {/* What a good export looks like */}
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-2">
              What a good export looks like
            </p>
            <p className="text-sm text-muted-foreground mb-2">
              Any log where each row represents one action works well. The AI will automatically detect your column names — you don't need to rename them. Ideal columns are:
            </p>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 mb-3">
              {[
                { label: "Case / Record ID", desc: "Groups related events together (e.g. invoice number, ticket ID, order number)" },
                { label: "Activity / Event", desc: "What happened (e.g. 'Submitted', 'Approved', 'Rejected')" },
                { label: "Timestamp", desc: "When it happened — even just a date is fine" },
                { label: "Resource / User", desc: "Who did it (optional but helpful for identifying ownership)" },
              ].map(col => (
                <div key={col.label} className="bg-background rounded-lg border p-2.5">
                  <p className="text-xs font-semibold text-foreground">{col.label}</p>
                  <p className="text-xs text-muted-foreground mt-0.5 leading-snug">{col.desc}</p>
                </div>
              ))}
            </div>
            <div className="rounded-lg border bg-muted/20 p-3">
              <p className="text-xs font-semibold text-muted-foreground mb-1.5">Example</p>
              <p className="text-xs font-mono text-muted-foreground leading-relaxed">
                CaseID, Activity, Timestamp, User<br />
                INV-2024-001, Invoice Received, 2024-03-01 09:00, accounts@company.com<br />
                INV-2024-001, Assigned to Approver, 2024-03-01 09:15, system<br />
                INV-2024-001, Manager Approved, 2024-03-02 14:30, j.smith@company.com
              </p>
            </div>
          </div>

          {/* System-by-system guides */}
          <div>
            <p className="text-xs font-bold uppercase tracking-wider text-muted-foreground mb-3">
              Export instructions by system
            </p>
            <div className="space-y-2">
              {SYSTEMS.map((sys) => {
                const isOpen = expandedSystem === sys.name;
                return (
                  <div
                    key={sys.name}
                    className={cn(
                      "rounded-lg border bg-background overflow-hidden transition-all",
                      isOpen && "shadow-sm"
                    )}
                  >
                    <button
                      onClick={() => setExpandedSystem(isOpen ? null : sys.name)}
                      className="w-full flex items-center justify-between gap-3 p-3 text-left hover:bg-muted/30 transition-colors"
                    >
                      <div className="flex items-center gap-2.5 min-w-0">
                        {sys.icon && <span className="text-base shrink-0">{sys.icon}</span>}
                        <p className="text-sm font-medium truncate">{sys.name}</p>
                        {sys.badge && (
                          <Badge variant="secondary" className="text-xs shrink-0">{sys.badge}</Badge>
                        )}
                      </div>
                      <ChevronRight
                        className={cn(
                          "h-4 w-4 text-muted-foreground shrink-0 transition-transform",
                          isOpen && "rotate-90"
                        )}
                      />
                    </button>

                    {isOpen && (
                      <div className="px-4 pb-4 border-t space-y-3 pt-3">
                        <p className="text-xs text-muted-foreground italic">{sys.where}</p>

                        <div>
                          <p className="text-xs font-semibold text-foreground mb-1.5">Steps</p>
                          <ol className="space-y-1.5">
                            {sys.steps.map((step, i) => (
                              <li key={i} className="flex items-start gap-2 text-sm text-foreground">
                                <span className="h-5 w-5 rounded-full bg-primary/10 text-primary text-xs font-bold flex items-center justify-center shrink-0 mt-0.5">
                                  {i + 1}
                                </span>
                                {step}
                              </li>
                            ))}
                          </ol>
                        </div>

                        {sys.columns && (
                          <div className="rounded-md bg-muted/30 border p-2.5">
                            <p className="text-xs font-semibold text-muted-foreground mb-1">Columns to look for</p>
                            <p className="text-xs font-mono text-foreground leading-relaxed">{sys.columns}</p>
                          </div>
                        )}

                        {sys.tip && (
                          <div className="flex items-start gap-2 p-2.5 rounded-md bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30">
                            <Lightbulb className="h-3.5 w-3.5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                            <p className="text-xs text-amber-800 dark:text-amber-300">{sys.tip}</p>
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {/* Can't export tip */}
          <div className="flex items-start gap-2 p-3 rounded-lg bg-blue-50 dark:bg-blue-500/10 border border-blue-200 dark:border-blue-500/20">
            <FileSpreadsheet className="h-4 w-4 text-blue-600 dark:text-blue-400 shrink-0 mt-0.5" />
            <div>
              <p className="text-xs font-semibold text-blue-800 dark:text-blue-300 mb-0.5">Can't find an export?</p>
              <p className="text-xs text-blue-700 dark:text-blue-400">
                Don't worry — you can also record your screen while walking through the process, or add steps manually on the Steps tab. The import route is the most accurate, but all methods produce a useful result.
              </p>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
