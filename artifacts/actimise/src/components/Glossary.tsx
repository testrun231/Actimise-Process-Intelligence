import { useState, useMemo, useEffect } from "react";
import { BookMarked, X, Search, ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

const GLOSSARY_EVENT = "actimise:open-glossary";

interface Term {
  term: string;
  definition: string;
  category: string;
}

const TERMS: Term[] = [
  // Process & Methodology
  { category: "Process & Methodology", term: "AS-IS Process", definition: "A map or description of how a process currently works — before any improvements are made. Captures the reality of day-to-day operations, including inefficiencies." },
  { category: "Process & Methodology", term: "TO-BE Process", definition: "The future-state design of a process after improvements have been applied. Describes the ideal workflow the team is working towards." },
  { category: "Process & Methodology", term: "RACI Matrix", definition: "A responsibility assignment chart. Each task is assigned to someone who is: Responsible (does the work), Accountable (owns the outcome), Consulted (provides input), or Informed (kept up to date)." },
  { category: "Process & Methodology", term: "SIPOC", definition: "A high-level process map covering Suppliers → Inputs → Process → Outputs → Customers. Used in the early stages to frame the scope of a process improvement project." },
  { category: "Process & Methodology", term: "Swimlane Diagram", definition: "A process map divided into horizontal or vertical lanes, each representing a person, team, or system. Makes it easy to see who does what and where handoffs occur." },
  { category: "Process & Methodology", term: "BPMN", definition: "Business Process Model and Notation. A standardised graphical notation for drawing process maps. Uses shapes like rectangles (tasks), diamonds (decisions), and circles (events)." },
  { category: "Process & Methodology", term: "Root Cause Analysis (RCA)", definition: "A structured method for identifying the underlying cause of a problem, rather than treating symptoms. Common techniques include the 5 Whys and Fishbone Diagram." },
  { category: "Process & Methodology", term: "5 Whys", definition: "An RCA technique where you ask 'Why?' up to five times in sequence to drill down from a symptom to its root cause. Simple but powerful for process problems." },
  { category: "Process & Methodology", term: "Fishbone Diagram", definition: "Also called a Cause-and-Effect or Ishikawa diagram. A visual tool for brainstorming the causes of a problem, grouped into categories such as People, Process, Technology, and Environment." },
  { category: "Process & Methodology", term: "Process Mining", definition: "Using event log data from IT systems (e.g. CRM, ERP) to automatically reconstruct and analyse how a process actually runs — revealing deviations, bottlenecks, and rework loops." },
  { category: "Process & Methodology", term: "Bottleneck", definition: "A point in a process where demand exceeds capacity, causing queues and delays. Removing the bottleneck is often the fastest way to improve end-to-end throughput." },
  { category: "Process & Methodology", term: "Rework", definition: "Work that must be repeated because it was done incorrectly or incompletely the first time. A significant hidden cost in most business processes." },
  { category: "Process & Methodology", term: "Handoff", definition: "The transfer of work, responsibility, or information from one person or team to another. Handoffs are common sites of delay, miscommunication, and quality loss." },
  { category: "Process & Methodology", term: "SOP (Standard Operating Procedure)", definition: "A documented, step-by-step set of instructions for how a task must be performed. SOPs ensure consistency, quality, and compliance across a team." },
  { category: "Process & Methodology", term: "Business Process Reengineering (BPR)", definition: "A radical redesign of core business processes to achieve dramatic improvements in performance. More transformational than incremental process improvement." },
  { category: "Process & Methodology", term: "Lean", definition: "A management philosophy focused on eliminating waste (non-value-adding activities) to improve efficiency and quality. Originally from Toyota's production system." },
  { category: "Process & Methodology", term: "Six Sigma", definition: "A data-driven approach to eliminating defects and reducing process variation. Uses statistical tools and the DMAIC framework (Define, Measure, Analyse, Improve, Control)." },
  { category: "Process & Methodology", term: "PDCA Cycle", definition: "Plan–Do–Check–Act. A four-stage iterative improvement cycle used to test changes, evaluate results, and embed or adjust as needed." },
  { category: "Process & Methodology", term: "Kaizen", definition: "Japanese for 'continuous improvement.' A philosophy of making small, incremental changes regularly, involving everyone at every level of the organisation." },
  { category: "Process & Methodology", term: "Value Stream Mapping", definition: "A lean tool that maps all steps in delivering a product or service, including both value-adding and non-value-adding steps, to identify and eliminate waste." },
  { category: "Process & Methodology", term: "MoSCoW Prioritisation", definition: "A technique for prioritising requirements or tasks: Must have, Should have, Could have, Won't have. Used to agree scope and manage stakeholder expectations." },

  // Governance & Oversight
  { category: "Governance & Oversight", term: "Governance Framework", definition: "The structures, policies, and processes by which a process or programme is directed, monitored, and controlled. Defines who makes decisions, how, and when." },
  { category: "Governance & Oversight", term: "Steering Committee", definition: "A senior leadership group that provides strategic direction, oversight, and decision-making authority for a project or programme. Typically meets monthly." },
  { category: "Governance & Oversight", term: "Working Group", definition: "A smaller, operational team responsible for executing specific tasks or workstreams within a larger programme. Feeds into the steering committee." },
  { category: "Governance & Oversight", term: "Escalation Path", definition: "A defined route for raising issues or decisions that cannot be resolved at the current level of authority, up through the governance hierarchy." },
  { category: "Governance & Oversight", term: "Quorum", definition: "The minimum number of members required to be present at a meeting for decisions to be valid and binding. Defined in governance terms of reference." },
  { category: "Governance & Oversight", term: "Stage Gate", definition: "A decision point in a process or project where progress is reviewed against defined criteria before moving to the next phase. Prevents poor work from advancing." },
  { category: "Governance & Oversight", term: "Change Control", definition: "A formal process for proposing, evaluating, approving, and implementing changes to a process, system, or project, ensuring that changes are made in a controlled way." },
  { category: "Governance & Oversight", term: "Audit Trail", definition: "A chronological record of activities and events that provides documentary evidence of the sequence of operations and who performed them. Critical for compliance." },

  // Performance & Measurement
  { category: "Performance & Measurement", term: "KPI (Key Performance Indicator)", definition: "A measurable value that demonstrates how effectively a process or organisation is achieving its objectives. KPIs are specific, measurable, and time-bound." },
  { category: "Performance & Measurement", term: "SLA (Service Level Agreement)", definition: "A formal commitment to deliver a service within defined parameters — typically speed, accuracy, or availability. Breach of SLA usually triggers an escalation." },
  { category: "Performance & Measurement", term: "OKR (Objectives and Key Results)", definition: "A goal-setting framework. The Objective defines what you want to achieve; Key Results are measurable outcomes that show you've reached it." },
  { category: "Performance & Measurement", term: "Baseline", definition: "The current measured level of performance before improvements are made. Used as the reference point against which to track and demonstrate progress." },
  { category: "Performance & Measurement", term: "Benchmark", definition: "A standard or point of reference against which performance is measured — often drawn from industry peers, best-in-class organisations, or regulatory expectations." },
  { category: "Performance & Measurement", term: "NPS (Net Promoter Score)", definition: "A measure of customer loyalty: customers rate their likelihood to recommend (0–10). Promoters (9–10) minus Detractors (0–6) gives the NPS." },
  { category: "Performance & Measurement", term: "CSAT (Customer Satisfaction Score)", definition: "A simple, direct measure of customer satisfaction with a specific interaction or transaction, usually rated on a 1–5 scale." },
  { category: "Performance & Measurement", term: "Cycle Time", definition: "The total elapsed time from when a process starts to when it ends. Reducing cycle time is a key goal of most process improvement programmes." },
  { category: "Performance & Measurement", term: "Throughput", definition: "The number of units a process produces or handles in a given period. Increasing throughput without increasing errors is a core operational objective." },
  { category: "Performance & Measurement", term: "First-Time Right (FTR)", definition: "The percentage of items processed correctly without requiring rework or correction. A high FTR indicates a well-controlled, low-defect process." },
  { category: "Performance & Measurement", term: "ROI (Return on Investment)", definition: "A measure of the financial return from an investment relative to its cost. Calculated as (Gain – Cost) ÷ Cost × 100. Used to justify and prioritise improvement projects." },
  { category: "Performance & Measurement", term: "FTE (Full-Time Equivalent)", definition: "A unit of measure representing the workload of one full-time employee. Used to quantify staffing effort, often as a benefit of automation or process improvement." },

  // Change & People
  { category: "Change & People", term: "Change Management", definition: "The structured approach to transitioning individuals, teams, and organisations from a current state to a desired future state. Focuses on the human side of change." },
  { category: "Change & People", term: "Stakeholder", definition: "Any individual, group, or organisation that has an interest in or is affected by a process, project, or decision. Stakeholder management is critical to successful change." },
  { category: "Change & People", term: "Change Impact Assessment", definition: "An analysis of how a proposed change will affect different roles, teams, systems, and processes. Used to plan communications, training, and transition support." },
  { category: "Change & People", term: "Training Needs Analysis (TNA)", definition: "An assessment of the skills and knowledge gaps that exist in the current team compared to what is required to operate the future-state process." },
  { category: "Change & People", term: "BAU (Business As Usual)", definition: "Day-to-day operations running at the normal, steady-state level — as distinct from project or improvement work happening alongside it." },
  { category: "Change & People", term: "Quick Win", definition: "An improvement that can be implemented quickly, at low cost, and with immediate visible results. Quick wins build momentum and stakeholder confidence in a programme." },
  { category: "Change & People", term: "MVP (Minimum Viable Process)", definition: "The simplest version of a new or improved process that delivers value and can be tested in the real world. Avoids over-engineering before validation." },

  // Compliance & Risk
  { category: "Compliance & Risk", term: "AML (Anti-Money Laundering)", definition: "A set of laws, regulations, and procedures designed to prevent the proceeds of crime being disguised as legitimate income. Regulated firms must have AML controls." },
  { category: "Compliance & Risk", term: "KYC (Know Your Client/Customer)", definition: "The process of verifying the identity of a client, understanding the nature of their activities, and assessing associated risk. A core AML obligation." },
  { category: "Compliance & Risk", term: "CDD (Customer Due Diligence)", definition: "Standard checks carried out on clients to verify identity and assess risk. Required for all clients; enhanced due diligence (EDD) applies to higher-risk cases." },
  { category: "Compliance & Risk", term: "EDD (Enhanced Due Diligence)", definition: "Deeper scrutiny applied to higher-risk clients (e.g. PEPs, high-risk jurisdictions, complex ownership structures) beyond standard CDD requirements." },
  { category: "Compliance & Risk", term: "PEP (Politically Exposed Person)", definition: "An individual who holds or has held a prominent public position (e.g. government minister, senior official) and is therefore considered higher risk for bribery and corruption." },
  { category: "Compliance & Risk", term: "UBO (Ultimate Beneficial Owner)", definition: "The natural person who ultimately owns or controls a legal entity (typically defined as holding 25%+ of shares or voting rights). Must be identified in KYC processes." },
  { category: "Compliance & Risk", term: "SAR (Suspicious Activity Report)", definition: "A report filed with financial intelligence authorities (e.g. the UK's National Crime Agency) when a firm suspects that a client or transaction is linked to money laundering." },
  { category: "Compliance & Risk", term: "MLRO (Money Laundering Reporting Officer)", definition: "The designated person within a regulated firm responsible for receiving internal suspicious activity disclosures and deciding whether to submit a SAR." },
  { category: "Compliance & Risk", term: "FCA (Financial Conduct Authority)", definition: "The UK regulator for financial services firms. Sets conduct standards, including AML, KYC, and client money rules. Firms must comply with FCA rules and guidance." },
  { category: "Compliance & Risk", term: "GDPR", definition: "General Data Protection Regulation. EU/UK law governing how personal data must be collected, stored, processed, and protected. Non-compliance carries significant fines." },
  { category: "Compliance & Risk", term: "SOX (Sarbanes-Oxley Act)", definition: "US legislation setting standards for financial reporting and internal controls for public companies. Relevant to UK firms listed on US exchanges or with US parent companies." },
  { category: "Compliance & Risk", term: "Risk Appetite", definition: "The level and type of risk an organisation is willing to accept in pursuit of its objectives. Defined by the board and embedded in governance frameworks." },
  { category: "Compliance & Risk", term: "Control", definition: "A measure or mechanism designed to prevent, detect, or correct risks. Controls can be preventive (stop errors happening) or detective (identify errors after the fact)." },
];

const CATEGORIES = [...new Set(TERMS.map(t => t.category))];

/** Sidebar button — place inside the nav sidebar */
export function GlossarySidebarTrigger() {
  return (
    <button
      onClick={() => window.dispatchEvent(new CustomEvent(GLOSSARY_EVENT))}
      className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-left transition-colors text-sm hover:bg-muted cursor-pointer text-foreground"
    >
      <BookMarked className="h-4 w-4 shrink-0 text-amber-600" />
      <div>
        <p className="font-medium leading-tight">Glossary</p>
        <p className="text-xs leading-tight mt-0.5 text-muted-foreground">
          Terms &amp; definitions explained
        </p>
      </div>
    </button>
  );
}

export function Glossary() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [expandedCats, setExpandedCats] = useState<Set<string>>(new Set(CATEGORIES));

  useEffect(() => {
    const handler = () => setOpen(true);
    window.addEventListener(GLOSSARY_EVENT, handler);
    return () => window.removeEventListener(GLOSSARY_EVENT, handler);
  }, []);

  const filtered = useMemo(() => {
    const q = query.toLowerCase().trim();
    if (!q) return TERMS;
    return TERMS.filter(t =>
      t.term.toLowerCase().includes(q) || t.definition.toLowerCase().includes(q)
    );
  }, [query]);

  const grouped = useMemo(() => {
    const map: Record<string, Term[]> = {};
    for (const t of filtered) {
      if (!map[t.category]) map[t.category] = [];
      map[t.category].push(t);
    }
    return map;
  }, [filtered]);

  const toggleCat = (cat: string) => {
    setExpandedCats(prev => {
      const next = new Set(prev);
      if (next.has(cat)) next.delete(cat);
      else next.add(cat);
      return next;
    });
  };

  return (
    <>
      {/* Slide-in panel */}
      {open && (
        <>
          {/* Backdrop */}
          <div
            className="fixed inset-0 z-40 bg-black/20 backdrop-blur-sm"
            onClick={() => setOpen(false)}
          />
          {/* Panel */}
          <aside className="fixed right-0 top-0 h-full z-50 w-[380px] max-w-[calc(100vw-2rem)] bg-white dark:bg-card shadow-2xl flex flex-col animate-in slide-in-from-right duration-200">
            {/* Header */}
            <div className="flex items-center justify-between px-5 py-4 border-b bg-slate-900 text-white shrink-0">
              <div className="flex items-center gap-2.5">
                <BookMarked className="h-4 w-4 text-white/70" />
                <div>
                  <p className="font-semibold text-sm">Glossary</p>
                  <p className="text-[11px] text-white/50">{TERMS.length} terms explained</p>
                </div>
              </div>
              <button
                onClick={() => setOpen(false)}
                className="w-7 h-7 rounded-full bg-white dark:bg-card/10 hover:bg-white dark:bg-card/20 flex items-center justify-center transition-colors"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Search */}
            <div className="px-4 py-3 border-b shrink-0">
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-muted-foreground" />
                <input
                  type="text"
                  placeholder="Search terms…"
                  value={query}
                  onChange={e => setQuery(e.target.value)}
                  className="w-full pl-9 pr-3 py-2 text-sm rounded-lg border bg-slate-50 dark:bg-muted/30 focus:outline-none focus:ring-2 focus:ring-primary/30 focus:border-primary/40"
                />
                {query && (
                  <button onClick={() => setQuery("")} className="absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground">
                    <X className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
              {query && (
                <p className="text-xs text-muted-foreground mt-1.5 pl-1">
                  {filtered.length} result{filtered.length !== 1 ? "s" : ""}
                </p>
              )}
            </div>

            {/* Terms list */}
            <div className="flex-1 overflow-y-auto">
              {filtered.length === 0 ? (
                <div className="flex flex-col items-center justify-center py-16 text-muted-foreground">
                  <Search className="h-8 w-8 mb-3 opacity-30" />
                  <p className="text-sm">No terms match "{query}"</p>
                </div>
              ) : query ? (
                // Flat list when searching
                <div className="divide-y">
                  {filtered.map(term => (
                    <TermRow key={term.term} term={term} showCategory />
                  ))}
                </div>
              ) : (
                // Grouped by category
                <div>
                  {Object.entries(grouped).map(([cat, terms]) => (
                    <div key={cat}>
                      <button
                        onClick={() => toggleCat(cat)}
                        className="w-full flex items-center justify-between px-5 py-2.5 bg-slate-50 dark:bg-muted/30 border-b hover:bg-slate-100 dark:bg-muted/50 transition-colors sticky top-0 z-10"
                      >
                        <span className="text-[11px] font-bold uppercase tracking-widest text-slate-500">{cat}</span>
                        <div className="flex items-center gap-2">
                          <span className="text-[10px] text-muted-foreground">{terms.length}</span>
                          <ChevronDown className={cn("h-3.5 w-3.5 text-muted-foreground transition-transform duration-150", expandedCats.has(cat) && "rotate-180")} />
                        </div>
                      </button>
                      {expandedCats.has(cat) && (
                        <div className="divide-y">
                          {terms.map(term => (
                            <TermRow key={term.term} term={term} />
                          ))}
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Footer */}
            <div className="px-5 py-3 border-t bg-slate-50 dark:bg-muted/30 shrink-0">
              <p className="text-[10px] text-muted-foreground text-center">
                Definitions based on standard BA and management consulting practice.
              </p>
            </div>
          </aside>
        </>
      )}
    </>
  );
}

function TermRow({ term, showCategory }: { term: Term; showCategory?: boolean }) {
  const [expanded, setExpanded] = useState(false);
  return (
    <button
      onClick={() => setExpanded(e => !e)}
      className="w-full text-left px-5 py-3.5 hover:bg-slate-50 dark:hover:bg-muted/30 dark:bg-muted/30 transition-colors"
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <p className="font-semibold text-sm text-slate-800 dark:text-slate-200">{term.term}</p>
          {showCategory && (
            <span className="inline-block mt-0.5 text-[10px] font-medium text-muted-foreground bg-slate-100 dark:bg-muted/50 px-1.5 py-0.5 rounded">
              {term.category}
            </span>
          )}
          <p className={cn("text-xs text-slate-500 leading-relaxed mt-1 transition-all", expanded ? "" : "line-clamp-2")}>
            {term.definition}
          </p>
        </div>
        <ChevronDown className={cn("h-3.5 w-3.5 text-muted-foreground shrink-0 mt-1 transition-transform duration-150", expanded && "rotate-180")} />
      </div>
    </button>
  );
}
