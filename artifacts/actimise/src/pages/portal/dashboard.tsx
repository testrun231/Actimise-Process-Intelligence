import { useState, useEffect } from "react";
import { useLocation } from "wouter";
import { LegalFooter } from "@/components/LegalFooter";
import { useAuth } from "@/hooks/use-auth";
import { apiFetch } from "@/lib/api";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Progress } from "@/components/ui/progress";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { useToast } from "@/hooks/use-toast";
import {
  LogOut, Briefcase, ArrowRight, CheckCircle2, ChevronDown,
  Search, FileText, BarChart2, Lightbulb, Map, BookOpen,
  Rocket, TrendingUp, MessageCircle, Info, Lock, ShieldCheck, Eye,
  Plus, Building2, Loader2, AlertCircle, Sun, Moon, Send, Clock, XCircle, Settings,
} from "lucide-react";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import { useDarkMode } from "@/hooks/use-dark-mode";
import { Logo } from "@/components/Logo";

const PHASE_KEYS = ["", "discovery", "capture", "analysis", "design", "plan", "enable", "implement", "measure"];
const PHASE_NAMES = ["", "Discovery", "Capture", "Diagnose", "Design", "Plan", "Enable", "Implement", "Measure"];

function relativeTime(dateStr: string): string {
  const diff = Date.now() - new Date(dateStr).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return `${mins}m ago`;
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return `${hrs}h ago`;
  const days = Math.floor(hrs / 24);
  if (days < 7) return `${days} day${days === 1 ? "" : "s"} ago`;
  const weeks = Math.floor(days / 7);
  if (weeks < 5) return `${weeks} week${weeks === 1 ? "" : "s"} ago`;
  const months = Math.round(days / 30);
  return `${months} month${months === 1 ? "" : "s"} ago`;
}

const ACTIVITY_ICON_MAP: Record<string, { fallbackLabel: string; color: string }> = {
  phase_advanced:       { fallbackLabel: "Programme advanced",  color: "text-primary" },
  engagement_completed: { fallbackLabel: "Programme completed", color: "text-green-600 dark:text-green-400" },
  report_ready:         { fallbackLabel: "Report available",    color: "text-blue-600 dark:text-blue-400" },
  issue_resolved:       { fallbackLabel: "Issue resolved",      color: "text-green-600 dark:text-green-400" },
  sop_generated:        { fallbackLabel: "Procedures published",color: "text-amber-600 dark:text-amber-400" },
};

const STATUS_COLORS: Record<string, string> = {
  active: "bg-green-100 dark:bg-green-500/10 text-green-800 dark:text-green-300",
  complete: "bg-blue-100 dark:bg-blue-500/10 text-blue-800 dark:text-blue-300",
  paused: "bg-amber-100 dark:bg-amber-500/10 text-amber-800 dark:text-amber-300",
};

const SECTORS = [
  "Accounting & Finance", "Agriculture", "Construction", "Education",
  "Energy & Utilities", "Financial Services", "Government & Public Sector",
  "Healthcare & Life Sciences", "Hospitality & Tourism", "Insurance",
  "Legal", "Logistics & Supply Chain", "Manufacturing", "Media & Entertainment",
  "Non-profit", "Professional Services", "Real Estate", "Retail",
  "Technology", "Telecoms", "Transport", "Other",
];

const ORG_SIZES = [
  { value: "1-10", label: "1–10 employees" },
  { value: "11-50", label: "11–50 employees" },
  { value: "51-200", label: "51–200 employees" },
  { value: "201-500", label: "201–500 employees" },
  { value: "501-1000", label: "501–1,000 employees" },
  { value: "1000+", label: "1,000+ employees" },
];

const PHASE_NARRATIVES: Record<number, { headline: string; body: string; action: string }> = {
  1: {
    headline: "Getting started — defining the scope",
    body: "Your consultant is learning about your organisation and the process you want to improve. The Discovery questionnaire helps establish the context, stakeholders, and success criteria that will shape the entire programme.",
    action: "Check the Discovery questionnaire and complete any open questions.",
  },
  2: {
    headline: "Mapping your process in detail",
    body: "Capture sessions are underway, documenting every step, decision point, system, and handoff in your current process. Your participation in these sessions is the single most important contribution you can make at this stage.",
    action: "Attend scheduled Capture sessions and review mapped steps for accuracy.",
  },
  3: {
    headline: "Analysing what was captured",
    body: "Your process data has been recorded and is now being analysed. Actimise is identifying bottlenecks, inefficiencies, and root causes. You'll be notified when findings are ready for you to review and challenge.",
    action: "Review the Diagnose findings and confirm whether each root cause resonates.",
  },
  4: {
    headline: "Designing a better way of working",
    body: "The analysis is complete. Your consultant is now designing the future-state process — specific improvements, automation opportunities, and a visual map of how the work should flow once changes are in place.",
    action: "Review the proposed improvements in the Design tab and note any concerns.",
  },
  5: {
    headline: "Building the implementation roadmap",
    body: "A future-state design has been agreed. The Plan phase turns that design into a structured roadmap: sequencing changes, assigning ownership, and setting realistic timelines so the improvement can actually happen.",
    action: "Review the implementation plan and confirm resource availability.",
  },
  6: {
    headline: "Preparing your team for change",
    body: "The roadmap is ready. This phase focuses on everything needed before go-live: training, tool setup, updated documentation, and making sure the right people know what's coming and why.",
    action: "Review the enablement checklist and flag any gaps in readiness.",
  },
  7: {
    headline: "Rolling out the changes",
    body: "Preparation is complete and changes are now being implemented according to the agreed plan. Your consultant is monitoring progress, clearing blockers, and adjusting where needed to keep delivery on track.",
    action: "Track implementation progress and escalate any blockers promptly.",
  },
  8: {
    headline: "Measuring the impact",
    body: "The new process is live. This final phase validates whether the improvements are delivering the expected benefits — tracking KPIs, capturing feedback, and drawing out lessons for future improvement cycles.",
    action: "Review measurement results and confirm the benefits are being realised.",
  },
};

function isFinancialServices(eng: Engagement): boolean {
  const sector = (eng.organisationSector ?? "").toLowerCase();
  return /financial|wealth|invest|insurance|mortgage|bank|ifa|fund|asset|lending|fintech|broker/.test(sector);
}

const FS_PHASE_NARRATIVES: Record<number, { headline: string; body: string; action: string }> = {
  1: {
    headline: "Getting started — defining the scope",
    body: "Your consultant is learning about your organisation, the process you want to improve, and the regulatory context it operates in. For FCA-regulated firms, the Discovery questionnaire also establishes Consumer Duty obligations, SMCR accountability, and any compliance considerations that will shape the programme.",
    action: "Complete the Discovery questionnaire and flag any regulatory constraints or recent audit findings.",
  },
  2: {
    headline: "Mapping your process in detail",
    body: "Capture sessions are underway, documenting every step, decision point, system, and handoff. For regulated firms, this phase also surfaces where compliance obligations sit within the process — including approval gates, documentation requirements, and FCA-auditable decision points.",
    action: "Attend scheduled Capture sessions and confirm which steps have compliance or regulatory significance.",
  },
  3: {
    headline: "Analysing what was captured",
    body: "Your process data is being analysed. For regulated firms, Actimise's analysis includes a regulatory translation layer — each root cause is assessed not just for operational impact but for its implications under relevant FCA rules, including Consumer Duty, SMCR, and applicable sourcebooks.",
    action: "Review the Diagnose findings. For each root cause, confirm both the operational pain and whether the regulatory dimension resonates.",
  },
  4: {
    headline: "Designing a better way of working",
    body: "The analysis is complete. Your consultant is designing the future-state process — improvements that are both operationally efficient and compliant by design. For regulated firms, this means building audit trails, clear ownership, and defensible decision logic into the new process from the start.",
    action: "Review the proposed improvements and confirm they meet your compliance and operational requirements.",
  },
  5: {
    headline: "Building the implementation roadmap",
    body: "The future-state design has been agreed. The Plan phase sequences changes, assigns SMCR-aligned ownership, and sets timelines. For regulated firms, the roadmap includes compliance sign-off milestones and identifies any process changes that require regulatory notification or policy updates.",
    action: "Review the implementation plan. Confirm resource availability and identify any changes requiring Compliance approval.",
  },
  6: {
    headline: "Preparing your team for change",
    body: "The roadmap is ready. This phase covers training, tool setup, updated procedures, and governance documentation. For regulated firms, this includes updating any policies, T&Cs, or documented controls that reference the process being changed.",
    action: "Review the enablement checklist. Flag any procedure updates that require sign-off by your Compliance or Risk function.",
  },
  7: {
    headline: "Rolling out the changes",
    body: "Changes are being implemented according to the agreed plan. Your consultant is monitoring progress and clearing blockers. For regulated firms, the implementation log provides an auditable record of what changed, when, and who authorised it.",
    action: "Track implementation progress. Escalate blockers promptly and confirm that the implementation log is being maintained.",
  },
  8: {
    headline: "Measuring the impact",
    body: "The new process is live. This final phase validates whether improvements are delivering expected benefits — tracking KPIs, capturing feedback, and confirming that the process is operating within its compliance parameters. For regulated firms, the measurement outputs can be used to evidence good outcomes under Consumer Duty.",
    action: "Review measurement results. Confirm benefits are being realised and that the process is meeting its compliance obligations in its new form.",
  },
};

const PHASES = [
  {
    num: 1, key: "discovery", name: "Discovery",
    icon: <Search className="h-4 w-4" />,
    color: "bg-blue-100 dark:bg-blue-500/10 text-blue-600 dark:text-blue-400",
    desc: "We get to know your business, the process in question, and what success looks like for you.",
  },
  {
    num: 2, key: "capture", name: "Capture",
    icon: <FileText className="h-4 w-4" />,
    color: "bg-violet-100 dark:bg-violet-500/10 text-violet-600 dark:text-violet-400",
    desc: "We map exactly how your process works today — every step, every person involved, every system touched.",
  },
  {
    num: 3, key: "analysis", name: "Diagnose",
    icon: <BarChart2 className="h-4 w-4" />,
    color: "bg-rose-100 dark:bg-rose-500/10 text-rose-600 dark:text-rose-400",
    desc: "We identify where time is lost, where mistakes happen, and what's causing the biggest problems.",
  },
  {
    num: 4, key: "design", name: "Design",
    icon: <Lightbulb className="h-4 w-4" />,
    color: "bg-amber-100 dark:bg-amber-500/10 text-amber-600 dark:text-amber-400",
    desc: "We design a better future state — a new way of working that fixes the root causes we've found.",
  },
  {
    num: 5, key: "plan", name: "Plan",
    icon: <Map className="h-4 w-4" />,
    color: "bg-emerald-100 dark:bg-emerald-500/10 text-emerald-600 dark:text-emerald-400",
    desc: "We build a structured roadmap of everything needed to get from where you are to where you want to be.",
  },
  {
    num: 6, key: "enable", name: "Enable",
    icon: <BookOpen className="h-4 w-4" />,
    color: "bg-teal-100 dark:bg-teal-500/10 text-teal-600 dark:text-teal-400",
    desc: "We create the procedures, training materials and governance framework your team needs to succeed.",
  },
  {
    num: 7, key: "implement", name: "Implement",
    icon: <Rocket className="h-4 w-4" />,
    color: "bg-indigo-100 dark:bg-indigo-500/10 text-indigo-600 dark:text-indigo-400",
    desc: "The changes go live. We track progress, manage risks and keep the programme on course.",
  },
  {
    num: 8, key: "measure", name: "Measure",
    icon: <TrendingUp className="h-4 w-4" />,
    color: "bg-cyan-100 dark:bg-cyan-500/10 text-cyan-600 dark:text-cyan-400",
    desc: "We measure the results against your original goals and capture the value delivered.",
  },
];

interface Engagement {
  id: number;
  title: string;
  description: string | null;
  status: string;
  currentPhase: number;
  clientVisiblePhase: number;
  organisationName: string | null;
  organisationSector: string | null;
  leadConsultantName: string | null;
  completionSummary: string | null;
  parentEngagementId: number | null;
  clientCanAdvancePhase: boolean;
  isFreeTrialEngagement: boolean;
}

const MAX_ENGAGEMENTS = 10;

export default function PortalDashboard() {
  const [, setLocation] = useLocation();
  const { user, token, logout } = useAuth();
  const { toast } = useToast();
  const { isDark, toggle: toggleDark } = useDarkMode();
  const [engagements, setEngagements] = useState<Engagement[]>([]);
  const [loading, setLoading] = useState(true);
  const [showHowItWorks, setShowHowItWorks] = useState(false);
  const [activityMap, setActivityMap] = useState<Record<number, any[]>>({});

  // Request engagement dialog
  const [showRequest, setShowRequest] = useState(false);
  const [companyName, setCompanyName] = useState("");
  const [sector, setSector] = useState("none");
  const [orgSize, setOrgSize] = useState("none");
  const [engTitle, setEngTitle] = useState("");
  const [requestMessage, setRequestMessage] = useState("");
  const [requesting, setRequesting] = useState(false);
  const [requestError, setRequestError] = useState<string | null>(null);

  // Pending engagement requests
  const [myRequests, setMyRequests] = useState<any[]>([]);

  const loadEngagements = () => {
    apiFetch<Engagement[]>("/engagements", token)
      .then(engs => {
        setEngagements(engs);
        // Fetch activity for first 3 engagements to show compact timeline
        const toFetch = engs.slice(0, 3);
        toFetch.forEach(eng => {
          apiFetch<any[]>(`/engagements/${eng.id}/activity`, token)
            .then(entries => {
              const filtered = (entries ?? []).filter(e => ACTIVITY_ICON_MAP[e.action]);
              setActivityMap(prev => ({ ...prev, [eng.id]: filtered.slice(0, 5) }));
            })
            .catch(() => {});
        });
      })
      .catch(() => setEngagements([]))
      .finally(() => setLoading(false));
  };

  const loadRequests = () => {
    apiFetch<any[]>("/portal/engagement-requests", token)
      .then(reqs => setMyRequests(reqs ?? []))
      .catch(() => {});
  };

  useEffect(() => {
    // Redirect first-time users to the welcome/onboarding page
    if (user && !(user as any).onboarded) {
      setLocation("/portal/welcome");
      return;
    }
    loadEngagements();
    loadRequests();
  }, [token]);

  const handleLogout = () => {
    logout();
    setLocation("/portal/login");
  };

  const openEngagement = (eng: Engagement) => {
    const clientPhase = eng.clientVisiblePhase ?? eng.currentPhase;
    const phaseKey = PHASE_KEYS[clientPhase] ?? "discovery";
    setLocation(`/portal/engagement/${eng.id}/${phaseKey}`);
  };

  const openRequestDialog = () => {
    setCompanyName("");
    setSector("none");
    setOrgSize("none");
    setEngTitle("");
    setRequestMessage("");
    setRequestError(null);
    setShowRequest(true);
  };

  const handleRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!companyName.trim()) { setRequestError("Please enter your company name."); return; }
    setRequestError(null);
    setRequesting(true);
    try {
      const newRequest = await apiFetch<any>("/portal/engagement-requests", token, {
        method: "POST",
        body: JSON.stringify({
          companyName: companyName.trim(),
          sector: sector !== "none" ? sector : null,
          size: orgSize !== "none" ? orgSize : null,
          engagementTitle: engTitle.trim() || null,
          message: requestMessage.trim() || null,
        }),
      });
      setMyRequests(prev => [newRequest, ...prev]);
      setShowRequest(false);
      toast({
        title: "Request submitted",
        description: "Your consultant has been notified and will set up your engagement shortly.",
      });
    } catch (err: any) {
      setRequestError(err.message ?? "Something went wrong. Please try again.");
    } finally {
      setRequesting(false);
    }
  };

  const firstName = user?.name?.split(" ")[0] ?? "there";
  const isClient = user?.role === "client_owner" || user?.role === "client_viewer";
  const atLimit = engagements.length >= MAX_ENGAGEMENTS;
  const slotsRemaining = MAX_ENGAGEMENTS - engagements.length;

  return (
    <div className="min-h-screen bg-background">
      {/* ── Header ── */}
      <header className="border-b bg-card sticky top-0 z-40">
        <div className="flex items-center h-14 px-4 gap-4 max-w-5xl mx-auto">
          <div className="flex items-center gap-2.5">
            {/* Favicon icon — shown on mobile where the wordmark is too wide */}
            <img
              src={`${import.meta.env.BASE_URL}favicon.png`}
              alt="Actimise"
              className="h-7 w-7 object-contain rounded-md sm:hidden"
            />
            {/* Full wordmark — hidden on mobile */}
            <div className="hidden sm:block shrink-0">
              <Logo className="h-5 w-auto object-contain" />
            </div>
            <div className="hidden sm:block h-4 w-px bg-border mx-0.5" />
            <span className="text-muted-foreground text-sm hidden sm:block">Client Portal</span>
          </div>
          <div className="ml-auto flex items-center gap-2">
            <div className="text-right hidden sm:block">
              <p className="text-sm font-medium">{user?.name}</p>
              <p className="text-xs text-muted-foreground">{user?.email}</p>
            </div>
            <Button
              variant="ghost"
              size="sm"
              onClick={toggleDark}
              title={isDark ? "Switch to light mode" : "Switch to dark mode"}
              className="text-muted-foreground hover:text-foreground"
            >
              {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </Button>
            <Button
              variant="ghost" size="sm"
              onClick={() => setLocation("/portal/settings")}
              title="Account settings"
              className="text-muted-foreground hover:text-foreground"
            >
              <Settings className="h-4 w-4" />
            </Button>
            <Button variant="ghost" size="sm" onClick={handleLogout}>
              <LogOut className="h-4 w-4" />
            </Button>
          </div>
        </div>
      </header>

      <main className="max-w-5xl mx-auto p-4 md:p-6 space-y-8">

        {/* ── Welcome hero ── */}
        <div className="rounded-2xl bg-slate-900 text-white overflow-hidden">
          <div className="px-6 py-8 md:px-10 md:py-10">
            <p className="text-slate-400 text-sm font-medium uppercase tracking-widest mb-2">Welcome back</p>
            <h1 className="text-2xl md:text-3xl font-bold mb-3">Hello, {firstName}.</h1>
            <p className="text-slate-300 text-base leading-relaxed max-w-2xl mb-6">
              This is your dedicated space throughout your process improvement programme with Actimise.
              Everything your team needs — maps, analysis, procedures and progress — lives here and is kept up to date by your consultant.
            </p>
            <div className="flex flex-wrap gap-3">
              <div className="flex items-center gap-2 bg-white/15 rounded-lg px-3 py-2">
                <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                <span className="text-sm text-white">Transparent progress at every stage</span>
              </div>
              <div className="flex items-center gap-2 bg-white/15 rounded-lg px-3 py-2">
                <MessageCircle className="h-4 w-4 text-blue-400" />
                <span className="text-sm text-white">Actimise assistant available throughout</span>
              </div>
              <div className="flex items-center gap-2 bg-white/15 rounded-lg px-3 py-2">
                <Info className="h-4 w-4 text-amber-400" />
                <span className="text-sm text-white">All outputs reviewed and tailored to you</span>
              </div>
            </div>
          </div>
        </div>

        {/* ── How this works (collapsible) ── */}
        <div className="rounded-xl border bg-card overflow-hidden">
          <button
            className="w-full flex items-center justify-between px-6 py-4 hover:bg-muted/40 transition-colors"
            onClick={() => setShowHowItWorks(v => !v)}
          >
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-lg bg-primary/10 flex items-center justify-center">
                <Map className="h-4 w-4 text-primary" />
              </div>
              <div className="text-left">
                <p className="font-semibold text-sm">How this works</p>
                <p className="text-xs text-muted-foreground">Your 8-phase programme explained</p>
              </div>
            </div>
            <ChevronDown className={cn("h-4 w-4 text-muted-foreground transition-transform duration-200", showHowItWorks && "rotate-180")} />
          </button>

          {showHowItWorks && (
            <div className="border-t px-6 py-6 animate-in fade-in slide-in-from-top-2 duration-150">
              <p className="text-sm text-muted-foreground leading-relaxed mb-6 max-w-3xl">
                Your programme follows a structured eight-phase methodology. Each phase builds on the last, and you will be able to see and contribute to the outputs at every step. Your consultant controls the pace and will guide you through each phase — you can always see where you are and what comes next.
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {PHASES.map((phase) => (
                  <div key={phase.num} className="flex items-start gap-3 p-3.5 rounded-xl border bg-muted/40">
                    <div className={cn("w-8 h-8 rounded-lg flex items-center justify-center shrink-0 mt-0.5", phase.color)}>
                      {phase.icon}
                    </div>
                    <div>
                      <div className="flex items-center gap-2 mb-0.5">
                        <span className="text-[11px] font-bold text-muted-foreground uppercase tracking-widest">Phase {phase.num}</span>
                        <span className="font-semibold text-sm">{phase.name}</span>
                      </div>
                      <p className="text-xs text-muted-foreground leading-relaxed">{phase.desc}</p>
                    </div>
                  </div>
                ))}
              </div>

              <div className="mt-5 p-4 bg-amber-50 dark:bg-amber-500/10 border border-amber-100 rounded-xl">
                <p className="text-xs font-bold uppercase tracking-widest text-amber-700 dark:text-amber-400 mb-1">What to expect</p>
                <p className="text-sm text-amber-800 dark:text-amber-300 leading-relaxed">
                  Each phase unlocks new content and actions for you to review. You'll receive a notification when your consultant has updated your programme. You can always use the Actimise Assistant (available from every phase) to ask questions about the work, the methodology, or next steps. All outputs are tailored specifically to your organisation — nothing here is generic.
                </p>
              </div>
            </div>
          )}
        </div>

        {/* ── Engagements ── */}
        <div>
          <div className="flex items-center justify-between mb-4 gap-4">
            <div>
              <h2 className="text-lg font-bold">Your Engagements</h2>
              <p className="text-sm text-muted-foreground">Click an engagement to enter your programme workspace</p>
            </div>
            {isClient && !loading && (
              <div className="flex items-center gap-3 shrink-0">
                <Button
                  size="sm"
                  onClick={openRequestDialog}
                  className="gap-1.5 border-0 font-semibold"
                  style={{ background: "#ffd427", color: "#1c3967" }}
                >
                  <Plus className="h-4 w-4" />
                  Request Engagement
                </Button>
              </div>
            )}
          </div>

          {loading ? (
            <div className="space-y-4">{[1, 2].map(i => <Skeleton key={i} className="h-44 w-full" />)}</div>
          ) : engagements.length === 0 ? (
            <div className="text-center py-16 text-muted-foreground border rounded-xl bg-white dark:bg-card">
              <Briefcase className="h-10 w-10 mx-auto mb-3 opacity-40" />
              <p className="font-medium">No engagements yet</p>
              {isClient ? (
                <div className="mt-3">
                  <p className="text-sm mb-4">Request your first process improvement engagement and your consultant will set it up for you.</p>
                  <Button onClick={openRequestDialog} className="gap-2" style={{ background: "#ffd427", color: "#1c3967" }}>
                    <Send className="h-4 w-4" /> Request an engagement
                  </Button>
                </div>
              ) : (
                <p className="text-sm">Your Actimise consultant will add you to an engagement shortly.</p>
              )}
            </div>
          ) : (
            <div className="grid gap-4">
              {(() => {
                const parentEngs = engagements.filter(e => !e.parentEngagementId);
                const subEngs = engagements.filter(e => !!e.parentEngagementId);
                const renderEng = (eng: Engagement, isSubEng = false) => {
                const clientPhase = eng.clientVisiblePhase ?? eng.currentPhase;
                const progressPct = Math.round(((clientPhase - 1) / 7) * 100);
                const currentPhaseName = PHASE_NAMES[clientPhase] ?? "Discovery";
                const narratives = isFinancialServices(eng) ? FS_PHASE_NARRATIVES : PHASE_NARRATIVES;

                return (
                  <Card
                    key={eng.id}
                    className="hover:shadow-md transition-all cursor-pointer border-2 hover:border-primary/30"
                    onClick={() => openEngagement(eng)}
                  >
                    <CardContent className="pt-4 pb-4">
                      <div className="flex items-start justify-between mb-4 gap-4">
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center gap-2 mb-1 flex-wrap">
                            <h3 className="font-semibold text-lg">{eng.title}</h3>
                            <span className={cn("text-xs px-2 py-0.5 rounded-full font-medium capitalize", STATUS_COLORS[eng.status] ?? "bg-gray-100 dark:bg-gray-500/10 text-gray-800 dark:text-gray-300")}>
                              {eng.status}
                            </span>
                          </div>
                          {eng.description && <p className="text-sm text-muted-foreground">{eng.description}</p>}
                          {eng.organisationName && (
                            <div className="flex items-center gap-1.5 mt-1">
                              <Building2 className="h-3.5 w-3.5 text-muted-foreground" />
                              <p className="text-xs text-muted-foreground">{eng.organisationName}</p>
                            </div>
                          )}
                        </div>
                        <Button
                          size="sm"
                          className="shrink-0 gap-1.5 border-0 font-semibold"
                          style={{ background: "#ffd427", color: "#1c3967" }}
                          onClick={(e) => { e.stopPropagation(); openEngagement(eng); }}
                        >
                          {eng.status === "complete" ? "View" : "Enter"}
                          <ArrowRight className="h-3.5 w-3.5" />
                        </Button>
                      </div>

                      {eng.isFreeTrialEngagement ? (
                        <div className="mb-4 rounded-lg border border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-500/10 px-4 py-3 flex items-center justify-between gap-3">
                          <div>
                            <p className="text-xs font-semibold text-amber-900 dark:text-amber-200">Free Trial — Discovery Phase</p>
                            <p className="text-xs text-amber-700 dark:text-amber-400 mt-0.5">Complete your discovery interview to get your process health score</p>
                          </div>
                          <span className="shrink-0 text-[10px] font-bold px-2 py-1 rounded-full bg-amber-200 dark:bg-amber-500/30 text-amber-800 dark:text-amber-300">
                            FREE
                          </span>
                        </div>
                      ) : (
                        <div className="space-y-2 mb-4">
                          <div className="flex justify-between text-sm">
                            <span className="font-medium text-primary">Currently in: Phase {clientPhase} — {currentPhaseName}</span>
                            <span className="text-muted-foreground">{progressPct}%</span>
                          </div>
                          <Progress value={progressPct} className="h-2 [&>div]:bg-amber-400" />
                        </div>
                      )}

                      {/* Completion banner */}
                      {eng.status === "complete" && (
                        <div className="mb-4 rounded-xl border-2 border-green-200 dark:border-green-500/30 bg-green-50 dark:bg-green-500/5 px-4 py-3 space-y-2">
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-bold uppercase tracking-widest text-green-700 dark:text-green-400">Programme Complete</span>
                          </div>
                          {eng.completionSummary && (
                            <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">{eng.completionSummary}</p>
                          )}
                          <p className="text-xs text-slate-500 dark:text-slate-400">All reports and materials remain available below.</p>
                        </div>
                      )}

                      {/* Progress narrative */}
                      {narratives[clientPhase] && eng.status !== "complete" && (
                        <div className="mb-4 rounded-xl border bg-slate-50 dark:bg-muted/30 px-4 py-3 space-y-2">
                          <p className="text-xs font-bold uppercase tracking-widest text-slate-500 dark:text-slate-400">
                            {narratives[clientPhase].headline}
                          </p>
                          <p className="text-sm text-slate-700 dark:text-slate-300 leading-relaxed">
                            {narratives[clientPhase].body}
                          </p>
                          <div className="flex items-start gap-2 pt-1">
                            <div className="w-1.5 h-1.5 rounded-full bg-amber-400 shrink-0 mt-1.5" />
                            <p className="text-xs font-medium text-slate-600 dark:text-slate-400">
                              {narratives[clientPhase].action}
                            </p>
                          </div>
                        </div>
                      )}

                      {/* Phase chip timeline */}
                      <div className="flex gap-1 flex-wrap sm:flex-nowrap overflow-x-auto pb-1">
                        {PHASE_NAMES.slice(1).map((phaseName, idx) => {
                          const phaseNum = idx + 1;
                          const isDone = phaseNum < clientPhase;
                          const isCurrent = phaseNum === clientPhase;
                          const isUpcoming = phaseNum > clientPhase;
                          // Mobile: hide chips far from current phase
                          const isHiddenOnMobile = Math.abs(phaseNum - clientPhase) > 1;
                          return (
                            <button
                              key={phaseName}
                              onClick={(e) => {
                                e.stopPropagation();
                                if (!isUpcoming) {
                                  setLocation(`/portal/engagement/${eng.id}/${PHASE_KEYS[phaseNum]}`);
                                }
                              }}
                              disabled={isUpcoming}
                              className={cn(
                                "relative text-xs px-2.5 py-1 rounded-full flex items-center gap-1 shrink-0 transition-colors",
                                isDone && "bg-primary text-white hover:bg-primary/90 cursor-pointer",
                                isCurrent && "bg-amber-400 text-primary font-bold",
                                isUpcoming && "border border-muted text-muted-foreground cursor-not-allowed",
                                isHiddenOnMobile && "hidden sm:flex"
                              )}
                            >
                              {isDone && <CheckCircle2 className="h-3 w-3" />}
                              <span>{phaseNum}</span>
                              <span className="hidden md:inline">{phaseName}</span>
                            </button>
                          );
                        })}
                      </div>

                      {/* Now / Next narrative */}
                      {eng.status !== "complete" && (
                        <div className="flex gap-2 text-xs mt-1">
                          <div className="flex-[3] min-w-0">
                            <span className="font-medium text-foreground">Now: </span>
                            <span className="text-muted-foreground">{narratives[clientPhase]?.headline ?? "Programme in progress"}</span>
                          </div>
                          {narratives[clientPhase + 1] && (
                            <div className="flex-[2] min-w-0 text-right">
                              <span className="text-muted-foreground/60">Next: {narratives[clientPhase + 1].headline}</span>
                            </div>
                          )}
                          {!narratives[clientPhase + 1] && (
                            <div className="flex-[2] min-w-0 text-right">
                              <span className="text-muted-foreground/60">Next: Programme complete</span>
                            </div>
                          )}
                        </div>
                      )}

                      {/* Approve phase button — for phases 3, 4, 5 when client can advance */}
                      {eng.clientCanAdvancePhase && [3, 4, 5].includes(clientPhase) && eng.status === "active" && (() => {
                        const [approving, setApproving] = [false, () => {}]; // local ref workaround — use dataset
                        return (
                          <button
                            className="mt-2 text-xs px-3 py-1.5 rounded-lg font-semibold border-2 border-amber-400 text-primary bg-amber-50 dark:bg-amber-400/10 hover:bg-amber-100 dark:hover:bg-amber-400/20 transition-colors"
                            onClick={async (e) => {
                              e.stopPropagation();
                              const btn = e.currentTarget;
                              btn.disabled = true;
                              btn.textContent = "Approving...";
                              try {
                                await apiFetch(`/engagements/${eng.id}/approve-phase`, token, {
                                  method: "POST",
                                  body: JSON.stringify({ approvalNote: "Approved from dashboard" }),
                                });
                                btn.textContent = "Approved ✓";
                                setTimeout(() => window.location.reload(), 800);
                              } catch {
                                btn.disabled = false;
                                btn.textContent = `Approve Phase ${clientPhase}`;
                              }
                            }}
                          >
                            Approve Phase {clientPhase}
                          </button>
                        );
                      })()}

                      {/* Recent Activity (if loaded) */}
                      {activityMap[eng.id] && activityMap[eng.id].length > 0 && (
                        <div className="mt-4">
                          <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-2">Recent Activity</p>
                          <div className="space-y-1.5">
                            {activityMap[eng.id].map((entry: any, idx: number) => {
                              const cfg = ACTIVITY_ICON_MAP[entry.action];
                              if (!cfg) return null;
                              return (
                                <div key={idx} className="flex items-center gap-2">
                                  <div className={cn("shrink-0", cfg.color)}>
                                    {entry.action === "phase_advanced" && <ArrowRight className="h-3 w-3" />}
                                    {entry.action === "engagement_completed" && <CheckCircle2 className="h-3 w-3" />}
                                    {entry.action === "report_ready" && <FileText className="h-3 w-3" />}
                                    {entry.action === "issue_resolved" && <CheckCircle2 className="h-3 w-3" />}
                                    {entry.action === "sop_generated" && <BookOpen className="h-3 w-3" />}
                                  </div>
                                  <p className="text-xs text-muted-foreground flex-1 min-w-0 truncate">
                                    {entry.detail ?? cfg.fallbackLabel}
                                  </p>
                                  <span className="text-[10px] text-muted-foreground/60 shrink-0">
                                    {relativeTime(entry.createdAt)}
                                  </span>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {eng.leadConsultantName && (
                        <p className="text-xs text-muted-foreground mt-3">Lead consultant: {eng.leadConsultantName}</p>
                      )}
                    </CardContent>
                  </Card>
                );
                };

                // Group: parents first, then inline sub-engagements underneath
                if (parentEngs.length > 0) {
                  return parentEngs.map(parent => {
                    const children = subEngs.filter(s => s.parentEngagementId === parent.id);
                    return (
                      <div key={parent.id} className="space-y-2">
                        {renderEng(parent)}
                        {children.length > 0 && (
                          <div className="pl-4 space-y-2 border-l-2 border-primary/20 ml-4">
                            <p className="text-xs text-muted-foreground font-medium uppercase tracking-widest pl-1">Workstreams</p>
                            {children.map(child => renderEng(child, true))}
                          </div>
                        )}
                      </div>
                    );
                  });
                }
                // Fallback: flat list (all are sub-engagements, unusual edge case)
                return engagements.map(eng => renderEng(eng));
              })()}

              {/* At limit notice */}
              {isClient && atLimit && (
                <div className="flex items-start gap-3 p-4 rounded-xl bg-amber-50 dark:bg-amber-500/10 border border-amber-100 text-sm">
                  <AlertCircle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
                  <p className="text-amber-800 dark:text-amber-300">You've used all {MAX_ENGAGEMENTS} engagement slots. Contact your Actimise consultant to discuss additional programmes.</p>
                </div>
              )}
            </div>
          )}
        </div>

        {/* ── My Engagement Requests ── */}
        {isClient && myRequests.length > 0 && (
          <div>
            <h2 className="text-base font-bold mb-3">Engagement Requests</h2>
            <div className="space-y-3">
              {myRequests.map((req: any) => (
                <div key={req.id} className={cn(
                  "rounded-xl border px-4 py-3 flex items-start gap-3",
                  req.status === "approved" ? "bg-green-50 dark:bg-green-500/5 border-green-200 dark:border-green-500/20"
                    : req.status === "rejected" ? "bg-red-50 dark:bg-red-500/5 border-red-200 dark:border-red-500/20"
                    : "bg-amber-50 dark:bg-amber-500/5 border-amber-200 dark:border-amber-500/20"
                )}>
                  {req.status === "approved"
                    ? <CheckCircle2 className="h-4 w-4 text-green-600 shrink-0 mt-0.5" />
                    : req.status === "rejected"
                    ? <XCircle className="h-4 w-4 text-red-500 shrink-0 mt-0.5" />
                    : <Clock className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />}
                  <div className="flex-1 min-w-0">
                    <p className="font-medium text-sm">{req.engagementTitle || `${req.companyName} — Process Improvement Programme`}</p>
                    <p className="text-xs text-muted-foreground mt-0.5">
                      {req.status === "pending" && "Under review — your consultant has been notified and will set this up shortly."}
                      {req.status === "approved" && "Approved — your engagement workspace is ready above."}
                      {req.status === "rejected" && "Unable to proceed with this request at this time."}
                    </p>
                    {req.consultantNotes && (
                      <p className="text-xs mt-1 italic text-muted-foreground">Note: {req.consultantNotes}</p>
                    )}
                  </div>
                  <span className={cn(
                    "text-xs font-semibold px-2 py-0.5 rounded-full shrink-0 capitalize",
                    req.status === "approved" ? "bg-green-100 text-green-700"
                      : req.status === "rejected" ? "bg-red-100 text-red-700"
                      : "bg-amber-100 text-amber-700"
                  )}>
                    {req.status}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ── Security & Privacy trust bar ── */}
        <div className="rounded-xl border bg-slate-50 dark:bg-muted/30 px-5 py-4">
          <p className="text-xs font-semibold text-slate-600 uppercase tracking-wide mb-3">Your data is safe with us</p>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="flex items-start gap-2.5">
              <div className="h-7 w-7 rounded-md bg-green-100 flex items-center justify-center shrink-0 mt-0.5">
                <Lock className="h-3.5 w-3.5 text-green-700 dark:text-green-400" />
              </div>
              <div>
                <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">Encrypted in transit</p>
                <p className="text-xs text-slate-500 mt-0.5">All data exchanged between your browser and our servers is protected with TLS encryption.</p>
              </div>
            </div>
            <div className="flex items-start gap-2.5">
              <div className="h-7 w-7 rounded-md bg-blue-100 flex items-center justify-center shrink-0 mt-0.5">
                <ShieldCheck className="h-3.5 w-3.5 text-blue-700 dark:text-blue-400" />
              </div>
              <div>
                <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">Your data stays private</p>
                <p className="text-xs text-slate-500 mt-0.5">Any content you share is processed confidentially and never used to train models by any provider.</p>
              </div>
            </div>
            <div className="flex items-start gap-2.5">
              <div className="h-7 w-7 rounded-md bg-violet-100 flex items-center justify-center shrink-0 mt-0.5">
                <Eye className="h-3.5 w-3.5 text-violet-700" />
              </div>
              <div>
                <p className="text-xs font-semibold text-slate-700 dark:text-slate-300">Your data stays yours</p>
                <p className="text-xs text-slate-500 mt-0.5">Your business information is never shared with third parties or used outside of your engagement with Actimise.</p>
              </div>
            </div>
          </div>
        </div>

      </main>

      {/* ── Request Engagement Dialog ── */}
      <Dialog open={showRequest} onOpenChange={setShowRequest}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Send className="h-5 w-5 text-primary" />
              Request a New Engagement
            </DialogTitle>
            <DialogDescription>
              Tell us about your organisation and what you'd like to improve. Your consultant will review this and set up your programme workspace.
            </DialogDescription>
          </DialogHeader>

          <form onSubmit={handleRequest} className="space-y-4 pt-2">
            <div>
              <Label htmlFor="companyName">Company name <span className="text-red-500">*</span></Label>
              <Input
                id="companyName"
                placeholder="e.g. Acme Ltd"
                value={companyName}
                onChange={e => setCompanyName(e.target.value)}
                required
                className="mt-1"
              />
            </div>

            <div>
              <Label htmlFor="sector">Industry / Sector</Label>
              <Select value={sector} onValueChange={setSector}>
                <SelectTrigger className="mt-1">
                  <SelectValue placeholder="Select your sector (optional)" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Not specified</SelectItem>
                  {SECTORS.map(s => (
                    <SelectItem key={s} value={s}>{s}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div>
              <Label htmlFor="orgSize">Organisation size</Label>
              <Select value={orgSize} onValueChange={setOrgSize}>
                <SelectTrigger className="mt-1">
                  <SelectValue placeholder="Select size (optional)" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="none">Not specified</SelectItem>
                  {ORG_SIZES.map(s => (
                    <SelectItem key={s.value} value={s.value}>{s.label}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            <div>
              <Label htmlFor="engTitle">What would you like to improve? <span className="text-muted-foreground text-xs font-normal">(optional)</span></Label>
              <Input
                id="engTitle"
                placeholder="e.g. Sales Order Processing, Client Onboarding"
                value={engTitle}
                onChange={e => setEngTitle(e.target.value)}
                className="mt-1"
              />
            </div>

            <div>
              <Label htmlFor="requestMessage">Additional context <span className="text-muted-foreground text-xs font-normal">(optional)</span></Label>
              <Textarea
                id="requestMessage"
                placeholder="Describe the problem you're facing, any urgency, or anything else you'd like your consultant to know…"
                value={requestMessage}
                onChange={e => setRequestMessage(e.target.value)}
                className="mt-1 resize-none"
                rows={3}
              />
            </div>

            {requestError && (
              <div className="flex items-start gap-2 p-3 bg-red-50 dark:bg-red-500/10 border border-red-100 dark:border-red-500/20 rounded-lg text-sm text-red-700 dark:text-red-400">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                {requestError}
              </div>
            )}

            <DialogFooter className="pt-2">
              <Button type="button" variant="outline" onClick={() => setShowRequest(false)} disabled={requesting}>
                Cancel
              </Button>
              <Button type="submit" disabled={requesting || !companyName.trim()} className="gap-2">
                {requesting ? (
                  <><Loader2 className="h-4 w-4 animate-spin" />Submitting…</>
                ) : (
                  <><Send className="h-4 w-4" />Submit Request</>
                )}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      <LegalFooter />
    </div>
  );
}
