import { useState, useRef, useEffect, useCallback } from "react";
import { PortalEngagementLayout } from "@/components/PortalEngagementLayout";
import { PhaseGuide } from "@/components/PhaseGuide";
import { SmartNextStep } from "@/components/SmartNextStep";
import { AiDraftBanner } from "@/components/AiDraftBanner";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Badge } from "@/components/ui/badge";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Skeleton } from "@/components/ui/skeleton";
import {
  Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription
} from "@/components/ui/dialog";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle
} from "@/components/ui/alert-dialog";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/use-auth";
import { apiFetch, apiUrl } from "@/lib/api";
import {
  MessageSquare, Users, RefreshCw, Plus, Trash2,
  Mic, MicOff, Volume2, VolumeX, Send, Sparkles, CheckCircle2,
  Brain, Loader2, RotateCcw, Info, Paperclip, X, ImageIcon,
  ArrowRight, Lock, BarChart2, AlertTriangle,
} from "lucide-react";
import { cn } from "@/lib/utils";

interface Props { params: { engId: string } }

// ── Interview progress topics ─────────────────────────────────────────────

const TOPICS = [
  { key: "business", label: "Business Overview",  keywords: ["we are a", "we're a", "our company", "our firm", "our business", "we do", "we provide", "we offer", "financial services", "insurance", "wealth", "mortgage", "banking", "i manage", "i run", "i own", "i'm the founder", "i founded", "we operate", "i have a", "our team", "the business is", "we specialise", "we specialize", "short-term rental", "property management", "airbnb", "letting", "estate agent", "recruitment", "logistics", "manufacturing", "retail", "hospitality", "healthcare", "legal", "accounting", "tech company", "startup", "agency", "consultancy", "practice", "we're based", "i've been running", "our service"] },
  { key: "process",  label: "Target Process",     keywords: ["the process", "our process", "this process", "client onboarding", "onboarding process", "complaint handling", "kyc", "the workflow", "how we", "currently we", "at the moment we", "guest", "booking", "check-in", "check-out", "complaint", "property", "tenant", "claim", "ticket", "application", "case", "when someone", "when a client", "when a customer", "when a guest", "the first step", "it starts", "begins with", "we receive", "they come in", "comes through", "it goes to", "the steps", "what happens", "the journey", "end to end"] },
  { key: "problem",  label: "Problem Statement",  keywords: ["the problem is", "the issue is", "the challenge", "it's slow", "it takes too long", "we struggle", "we have a problem", "doesn't work", "pain point", "frustrating", "broken", "it drains", "costs cash", "costs us", "wastes time", "takes up", "eats up", "time-consuming", "falling through", "dropping the ball", "no visibility", "inconsistent", "not scalable", "still doing this manually", "it's a mess", "error prone", "too many errors", "we drop", "we miss", "we lose", "leaves a mark", "hurts", "bottleneck", "a lot of back and forth", "chasing", "nobody knows", "unclear", "ad hoc", "slow replies", "slow response", "slow to respond", "slow to reply", "takes up our time", "taking up our time", "taking up all", "hand holding", "handholding", "similar questions", "same questions", "repeated questions", "keeps asking", "keep asking", "too many messages", "drowning in", "overwhelmed", "can't keep up", "too much time", "spending too much time", "draining", "it's eating", "communication problem", "hard to keep track", "hard to manage", "hard to scale", "getting out of hand", "out of control"] },
  { key: "volume",   label: "Volume & Scale",     keywords: ["per month", "per week", "per year", "cases a month", "applications a", "about ", "roughly ", "around ", "approximately ", "hundred", "thousand", "a month", "a week", "a day", "per day", "in a month", "in a week", "i'd say", "roughly speaking", "on average", "usually around", "maybe ", "cases per", "requests per", "times a", "once a", "twice a", "daily", "weekly", "monthly", "annually", "volume", "scale", "how many", "number of"] },
  { key: "systems",  label: "Systems & Tools",    keywords: ["we use", "our system", "intelliflo", "salesforce", "xplan", "excel", "sharepoint", "crm", "email", "manually", "spreadsheet", "acturis", "smartsearch", "the platform", "whatsapp", "airtable", "notion", "monday", "asana", "trello", "hubspot", "pipedrive", "zendesk", "freshdesk", "google sheets", "google docs", "slack", "teams", "zoom", "booking.com", "the app", "our software", "our tool", "our portal", "our inbox", "messaging", "phone", "text message", "sms", "in app", "through the app", "on the platform", "the system", "no system", "nothing in place", "pen and paper", "post-it"] },
  { key: "people",   label: "Process Owner",      keywords: ["responsible for", "owns the process", "accountable", "it's managed by", "the manager", "our head of", "our director", "the team is", "who deals with", "it's me", "that's me", "i handle", "i deal with", "i do it", "i'm responsible", "we all", "the team handles", "my team", "no one owns", "falls on me", "usually me", "i'm the one", "i take care", "my property manager", "my staff", "my colleague", "between us", "shared", "it bounces", "whoever is available", "anyone who", "the two of us", "both of us", "me and my", "just the two", "we both", "the founders", "founders handle", "myself and", "my partner", "co-founder", "co founder", "split between", "spread between", "we manage", "i manage", "we run it", "i run it", "we sort it", "i sort it", "we cover it", "just us two", "the pair of us", "the two founders"] },
  { key: "constraints", label: "Constraints",     keywords: ["budget", "timeline", "we can't", "we're not able to", "restriction", "fca", "compliance", "regulated", "consumer duty", "smcr", "must not", "not allowed", "we don't have", "limited", "not much budget", "tight budget", "we're small", "small team", "just me", "can't afford", "time constraint", "resource", "limited capacity", "regulation", "gdpr", "data protection", "insurance requirement", "contractual", "platform rules", "we have to", "required by", "legally", "terms of service", "must keep"] },
  { key: "success",  label: "Success Criteria",   keywords: ["ideally", "success would", "we'd like to", "the goal is", "we want to", "reduce from", "down to", "improve", "faster", "what good looks like", "that would be great", "what i want", "what we want", "i want to", "i'd love to", "we need to", "more efficient", "automate", "less manual", "save time", "cut down", "reduce the", "not have to", "wouldn't have to", "wouldn't need to", "scale", "grow", "handle more", "better experience", "happier", "satisfaction", "target", "aim", "looking to", "hoping to", "expectation"] },
];

/**
 * Only scan user messages — Alex's questions contain these same phrases and
 * would cause false positives if scanned.
 * Also accepts extracted clientContext as a secondary authoritative signal:
 * if the AI has already extracted a field, the topic is definitively covered
 * regardless of whether a keyword was matched in the raw transcript.
 */
function detectCoveredTopics(
  messages: { role: string; content: string }[],
  context?: Record<string, any> | null,
): Set<string> {
  const userTranscript = messages
    .filter(m => m.role === "user")
    .map(m => m.content.toLowerCase())
    .join(" ");
  const covered = new Set<string>();
  for (const topic of TOPICS) {
    if (topic.keywords.some(kw => userTranscript.includes(kw.toLowerCase()))) {
      covered.add(topic.key);
    }
  }
  // Supplement with extracted context — the AI extraction is the authoritative
  // signal that a topic was properly covered, even if no keyword matched.
  if (context) {
    if (context.businessDescription || context.sector) covered.add("business");
    if (context.targetProcess) covered.add("process");
    if (context.problemStatement) covered.add("problem");
    if (context.processVolume || context.estimatedCycleTime) covered.add("volume");
    if (context.systemsInUse) covered.add("systems");
    if (context.accountableOwner) covered.add("people");
    if (context.constraints) covered.add("constraints");
    if (context.successCriteria) covered.add("success");
  }
  return covered;
}

// ── Safe field renderer (handles raw JSON values gracefully) ─────────────

function renderContextValue(value: string) {
  const trimmed = value.trim();
  // Try to parse as JSON array or object
  if ((trimmed.startsWith("[") && trimmed.endsWith("]")) ||
      (trimmed.startsWith("{") && trimmed.endsWith("}"))) {
    try {
      const parsed = JSON.parse(trimmed);
      if (Array.isArray(parsed)) {
        return (
          <ul className="space-y-1">
            {parsed.map((item: unknown, i: number) => (
              <li key={i} className="flex gap-2 items-start">
                <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-slate-400 shrink-0" />
                <span>{String(item)}</span>
              </li>
            ))}
          </ul>
        );
      }
      if (typeof parsed === "object" && parsed !== null) {
        return (
          <ul className="space-y-1">
            {Object.entries(parsed).map(([k, v]) => (
              <li key={k} className="flex gap-2 items-start">
                <span className="mt-1.5 w-1.5 h-1.5 rounded-full bg-slate-400 shrink-0" />
                <span><span className="font-medium capitalize">{k}:</span> {String(v)}</span>
              </li>
            ))}
          </ul>
        );
      }
    } catch {}
  }
  return <span className="leading-relaxed">{value}</span>;
}

// ── Markdown-lite renderer ────────────────────────────────────────────────

function renderMessage(text: string) {
  const lines = text.split("\n");
  return lines.map((line, i) => {
    const parsed = line.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
    if (line.match(/^[-•]\s/)) {
      return <li key={i} className="ml-4 list-disc" dangerouslySetInnerHTML={{ __html: parsed.replace(/^[-•]\s/, "") }} />;
    }
    if (!line.trim()) return <div key={i} className="h-2" />;
    return <p key={i} dangerouslySetInnerHTML={{ __html: parsed }} />;
  });
}

// ── Web Speech API hook (real-time, no server round-trip) ─────────────────

function useWebSpeech(onTranscript: (text: string, isFinal: boolean) => void) {
  const [isListening, setIsListening] = useState(false);
  const recognitionRef = useRef<any>(null);
  const supported = typeof window !== "undefined" &&
    !!(window as any).SpeechRecognition || !!(window as any).webkitSpeechRecognition;

  const startListening = useCallback(() => {
    const SR = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SR) throw new Error("Speech recognition not supported in this browser.");

    const recognition = new SR();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = "en-GB";
    recognition.maxAlternatives = 1;

    recognition.onresult = (e: any) => {
      let interim = "";
      let final = "";
      for (let i = e.resultIndex; i < e.results.length; i++) {
        const t = e.results[i][0].transcript;
        if (e.results[i].isFinal) final += t;
        else interim += t;
      }
      if (final) onTranscript(final, true);
      else if (interim) onTranscript(interim, false);
    };

    recognition.onerror = () => { setIsListening(false); };
    recognition.onend = () => { setIsListening(false); };

    recognitionRef.current = recognition;
    recognition.start();
    setIsListening(true);
  }, [onTranscript]);

  const stopListening = useCallback(() => {
    recognitionRef.current?.stop();
    recognitionRef.current = null;
    setIsListening(false);
  }, []);

  return { isListening, startListening, stopListening, supported };
}

// ── Component ─────────────────────────────────────────────────────────────

export default function PortalDiscoveryPage({ params }: Props) {
  const engId = parseInt(params.engId, 10);
  const { token } = useAuth();
  const { toast } = useToast();

  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");
  const [sending, setSending] = useState(false);
  const [streamedResponse, setStreamedResponse] = useState("");
  const [chatMessages, setChatMessages] = useState<{ role: string; content: string }[]>([]);
  const [extracting, setExtracting] = useState(false);
  const [extractingStakeholders, setExtractingStakeholders] = useState(false);
  const [voiceEnabled, setVoiceEnabled] = useState(false);
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [interimTranscript, setInterimTranscript] = useState("");
  const [activeTab, setActiveTab] = useState("interview");
  const [resetDialogOpen, setResetDialogOpen] = useState(false);
  const [resetting, setResetting] = useState(false);
  const [msgCountAtLastSave, setMsgCountAtLastSave] = useState<number | null>(null);
  const [attachedImages, setAttachedImages] = useState<{ dataUrl: string; name: string }[]>([]);
  const [newlyPopulatedFields, setNewlyPopulatedFields] = useState<string[]>([]);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const [isFreeTrialEngagement, setIsFreeTrialEngagement] = useState(false);
  const [trialBookingUrl, setTrialBookingUrl] = useState<string | null>(null);
  const [readinessScore, setReadinessScore] = useState<number | null>(null);
  const [ctaDismissed, setCtaDismissed] = useState(false);
  const [interviewComplete, setInterviewComplete] = useState(false);
  const [bookingEmailCopied, setBookingEmailCopied] = useState(false);

  const handleBookingClick = () => {
    if (trialBookingUrl) {
      window.open(trialBookingUrl, "_blank", "noopener,noreferrer");
    } else {
      navigator.clipboard.writeText("info@actimise.co.uk").then(() => {
        setBookingEmailCopied(true);
        setTimeout(() => setBookingEmailCopied(false), 2500);
      }).catch(() => {});
    }
  };

  // Metrics
  const [metricDialog, setMetricDialog] = useState(false);
  const [metricForm, setMetricForm] = useState({ metricName: "", currentValue: "", unit: "", notes: "" });

  // Stakeholder dialog
  const [stakeholderDialog, setStakeholderDialog] = useState(false);
  const [stakeholderForm, setStakeholderForm] = useState({
    name: "", role: "", influenceLevel: "medium", interestLevel: "medium", stance: "neutral"
  });

  const chatEndRef = useRef<HTMLDivElement>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioBlobUrlRef = useRef<string | null>(null);
  const accumulatedRef = useRef("");

  const handleSpeechTranscript = useCallback((text: string, isFinal: boolean) => {
    if (isFinal) {
      accumulatedRef.current += (accumulatedRef.current ? " " : "") + text;
      setMessage(accumulatedRef.current);
      setInterimTranscript("");
    } else {
      setInterimTranscript(text);
    }
  }, []);

  const { isListening: isRecording, startListening: startRecording, stopListening: stopRecording } = useWebSpeech(handleSpeechTranscript);

  const load = async () => {
    try {
      const [d, engData, brandData] = await Promise.all([
        apiFetch<any>(`/discovery/${engId}`, token),
        apiFetch<any>(`/engagements/${engId}`, token),
        apiFetch<any>("/settings/brand", null),
      ]);
      setData(d);
      if (d?.session?.messages) {
        setChatMessages(d.session.messages);
        if (d.clientContext) setMsgCountAtLastSave(d.session.messages.length);
      }
      if (engData?.isFreeTrialEngagement) {
        setIsFreeTrialEngagement(true);
        // Fetch readiness score for trial users
        apiFetch<{ total: number }>(`/discovery/${engId}/readiness-score`, token)
          .then(r => { if (r?.total !== undefined) setReadinessScore(r.total); })
          .catch(() => {});
      }
      if (brandData?.trialBookingUrl) setTrialBookingUrl(brandData.trialBookingUrl);
    } catch { } finally { setLoading(false); }
  };

  useEffect(() => { load(); }, [engId, token]);
  useEffect(() => { chatEndRef.current?.scrollIntoView({ behavior: "smooth" }); }, [chatMessages, streamedResponse]);

  const session = data?.session;
  const context = data?.clientContext;
  const stakeholders = data?.stakeholders ?? [];
  const covered = detectCoveredTopics(chatMessages, context);
  const progressPct = Math.round((covered.size / TOPICS.length) * 100);
  // True when messages have been added/changed since the summary was last saved
  const summaryStale = context != null && msgCountAtLastSave != null && chatMessages.length > msgCountAtLastSave;

  // ── TTS ───────────────────────────────────────────────────────────────────

  const stopSpeaking = useCallback(() => {
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.onended = null;
      audioRef.current.onerror = null;
      audioRef.current = null;
    }
    if (audioBlobUrlRef.current) {
      URL.revokeObjectURL(audioBlobUrlRef.current);
      audioBlobUrlRef.current = null;
    }
    setIsSpeaking(false);
  }, []);

  const playTTS = useCallback(async (text: string) => {
    if (!voiceEnabled || !text.trim()) return;
    // Always stop any currently-playing audio before starting a new one
    stopSpeaking();
    setIsSpeaking(true);
    try {
      const res = await fetch(apiUrl(`/discovery/${engId}/tts`), {
        method: "POST",
        headers: { "Content-Type": "application/json", "Authorization": `Bearer ${token}` },
        body: JSON.stringify({ text: text.slice(0, 600), voice: "nova" }),
      });
      if (!res.ok) { setIsSpeaking(false); return; }
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      audioBlobUrlRef.current = url;
      const audio = new Audio(url);
      audioRef.current = audio;
      audio.onended = () => {
        audioRef.current = null;
        if (audioBlobUrlRef.current === url) {
          URL.revokeObjectURL(url);
          audioBlobUrlRef.current = null;
        }
        setIsSpeaking(false);
      };
      audio.onerror = () => { stopSpeaking(); };
      await audio.play();
    } catch { setIsSpeaking(false); }
  }, [voiceEnabled, engId, token, stopSpeaking]);

  // ── Voice recording ───────────────────────────────────────────────────────

  const handleMicButton = () => {
    if (isRecording) {
      stopRecording();
      setInterimTranscript("");
    } else {
      // Stop any TTS before starting a new recording
      stopSpeaking();
      accumulatedRef.current = "";
      setMessage("");
      setInterimTranscript("");
      try { startRecording(); }
      catch { toast({ title: "Microphone access needed", description: "Please allow microphone access in your browser, or use Chrome / Edge for best results.", variant: "destructive" }); }
    }
  };

  // ── Send message ──────────────────────────────────────────────────────────

  const handleImageFiles = (files: FileList | null) => {
    if (!files) return;
    const allowed = Array.from(files).filter(f => f.type.startsWith("image/")).slice(0, 4 - attachedImages.length);
    allowed.forEach(file => {
      const reader = new FileReader();
      reader.onload = e => {
        const dataUrl = e.target?.result as string;
        if (dataUrl) setAttachedImages(prev => [...prev, { dataUrl, name: file.name }].slice(0, 4));
      };
      reader.readAsDataURL(file);
    });
  };

  const CONTEXT_FIELD_LABELS: Record<string, string> = {
    businessDescription: "Business Overview",
    sector: "Sector",
    companySize: "Company Size",
    geography: "Geography",
    targetProcess: "Target Process",
    problemStatement: "Problem Statement",
    systemsInUse: "Systems & Tools",
    previousAttempts: "Previous Attempts",
    constraints: "Constraints",
    successCriteria: "Success Criteria",
    painPoints: "Pain Points",
  };

  const sendMessageText = async (text: string, images?: { dataUrl: string; name: string }[]) => {
    if (!text.trim() && (!images || images.length === 0)) return;
    if (!session) return;
    stopSpeaking();
    setChatMessages(prev => [...prev, { role: "user", content: text, images: images?.map(i => i.dataUrl) } as any]);
    setSending(true);
    setStreamedResponse("");
    setAttachedImages([]);
    const prevCtx = data?.clientContext;
    try {
      const res = await fetch(apiUrl(`/discovery/${engId}/session/${session.id}/message`), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { "Authorization": `Bearer ${token}` } : {}),
        },
        credentials: "include",
        body: JSON.stringify({ content: text, images: images?.map(i => i.dataUrl) ?? [] }),
      });
      if (!res.ok) throw new Error("Failed to send");
      const reader = res.body!.getReader();
      const decoder = new TextDecoder();
      let full = "";
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        for (const line of decoder.decode(value).split("\n")) {
          if (line.startsWith("data: ")) {
            try {
              const d = JSON.parse(line.slice(6));
              if (d.content) { full += d.content; setStreamedResponse(full); }
              if (d.done) {
                setChatMessages(prev => [...prev, { role: "assistant", content: full }]);
                setStreamedResponse("");
                if (voiceEnabled) playTTS(full);
                // Silent re-fetch to detect newly captured context fields
                apiFetch<any>(`/discovery/${engId}`, token).then(fresh => {
                  if (!fresh) return;
                  setData(fresh);
                  const freshCtx = fresh.clientContext;
                  if (freshCtx) {
                    const newFields = Object.keys(CONTEXT_FIELD_LABELS).filter(
                      k => freshCtx[k] && !prevCtx?.[k]
                    ).map(k => CONTEXT_FIELD_LABELS[k]);
                    if (newFields.length > 0) {
                      setNewlyPopulatedFields(newFields);
                      setTimeout(() => setNewlyPopulatedFields([]), 8000);
                    }
                  }
                }).catch(() => {});

                // Auto-extract context + stakeholders at wrap-up or 12+ messages
                const totalMessages = chatMessages.length + 1;
                const isWrapUp = /i think we.ve got|let me.*(run through|summarise|summarize)|right.*solid picture|that.s a solid|we.ve covered|good picture now/i.test(full);
                const isLongEnough = totalMessages >= 12;

                if ((isWrapUp || isLongEnough) && !data?.clientContext?.targetProcess) {
                  apiFetch(`/discovery/${engId}/extract-context`, token, { method: "POST" })
                    .then(async () => {
                      const fresh = await apiFetch<any>(`/discovery/${engId}`, token);
                      if (fresh) setData(fresh);
                    })
                    .catch(() => {});
                } else if (isWrapUp && data?.clientContext?.targetProcess) {
                  apiFetch(`/discovery/${engId}/extract-context`, token, { method: "POST" })
                    .then(async () => {
                      const fresh = await apiFetch<any>(`/discovery/${engId}`, token);
                      if (fresh) setData(fresh);
                    })
                    .catch(() => {});
                }

                if (isWrapUp) {
                  setInterviewComplete(true);
                  setTimeout(() => setActiveTab("context"), 1200);
                }

                if (isWrapUp && stakeholders.length === 0) {
                  apiFetch<any>(`/discovery/${engId}/extract-stakeholders`, token, { method: "POST" })
                    .then(async (res) => {
                      if (res?.added > 0) {
                        const fresh = await apiFetch<any>(`/discovery/${engId}`, token);
                        if (fresh) setData(fresh);
                        toast({
                          title: `${res.added} ${res.added === 1 ? "person" : "people"} identified`,
                          description: "We've found the key people mentioned in your interview. Check the People tab to review them.",
                        });
                      }
                    })
                    .catch(() => {});
                }
              }
            } catch { }
          }
        }
      }
    } catch (err: any) {
      toast({ title: "Send failed", description: err.message, variant: "destructive" });
    } finally { setSending(false); }
  };

  const sendMessage = () => {
    if (!message.trim() && attachedImages.length === 0) return;
    if (!session) return;
    const text = message.trim();
    const imgs = attachedImages.length > 0 ? [...attachedImages] : undefined;
    setMessage("");
    accumulatedRef.current = "";
    setInterimTranscript("");
    sendMessageText(text, imgs);
  };

  // ── Extract context ────────────────────────────────────────────────────────

  const extractContext = async () => {
    setExtracting(true);
    try {
      await apiFetch(`/discovery/${engId}/extract-context`, token, { method: "POST" });
      setMsgCountAtLastSave(chatMessages.length);
      toast({ title: "Summary updated", description: "All corrections and updates have been captured." });
      await load();
    } catch (err: any) {
      toast({ title: "Extraction failed", description: err.message, variant: "destructive" });
    } finally { setExtracting(false); }
  };

  const extractStakeholders = async () => {
    setExtractingStakeholders(true);
    try {
      const res = await apiFetch<any>(`/discovery/${engId}/extract-stakeholders`, token, { method: "POST" });
      if (res.added > 0) {
        toast({ title: `${res.added} ${res.added === 1 ? "person" : "people"} found`, description: "Review and adjust their details on the People tab." });
        await load();
        setActiveTab("people");
      } else {
        toast({ title: "No new people found", description: "Try mentioning specific names, roles, or teams in your interview (e.g. 'our compliance team', 'the operations manager')." });
      }
    } catch {
      toast({ title: "Could not find people", variant: "destructive" });
    } finally { setExtractingStakeholders(false); }
  };

  // ── Reset session ──────────────────────────────────────────────────────────

  const resetSession = async () => {
    setResetting(true);
    try {
      await apiFetch(`/discovery/${engId}/session`, token, { method: "DELETE" });
      setChatMessages([]);
      setData((prev: any) => ({ ...prev, session: null }));
      setResetDialogOpen(false);
      toast({ title: "Interview reset", description: "You can start a fresh conversation with Alex." });
      await load();
    } catch (err: any) {
      toast({ title: "Reset failed", description: err.message, variant: "destructive" });
    } finally { setResetting(false); }
  };

  // ── Stakeholder ────────────────────────────────────────────────────────────

  const addStakeholder = async () => {
    if (!stakeholderForm.name.trim()) return;
    try {
      await apiFetch(`/discovery/${engId}/stakeholders`, token, {
        method: "POST", body: JSON.stringify(stakeholderForm),
      });
      setStakeholderDialog(false);
      setStakeholderForm({ name: "", role: "", influenceLevel: "medium", interestLevel: "medium", stance: "neutral" });
      await load();
    } catch (err: any) {
      toast({ title: "Failed to add", description: err.message, variant: "destructive" });
    }
  };

  const deleteStakeholder = async (id: number) => {
    await apiFetch(`/discovery/${engId}/stakeholders/${id}`, token, { method: "DELETE" });
    await load();
  };

  // ── Metric handlers ────────────────────────────────────────────────────────

  const addMetric = async () => {
    if (!metricForm.metricName.trim()) return;
    try {
      await apiFetch(`/discovery/${engId}/baseline-metrics`, token, {
        method: "POST",
        body: JSON.stringify(metricForm),
      });
      setMetricDialog(false);
      setMetricForm({ metricName: "", currentValue: "", unit: "", notes: "" });
      await load();
    } catch (err: any) {
      toast({ title: "Failed to save metric", description: err.message, variant: "destructive" });
    }
  };

  const deleteMetric = async (metricId: number) => {
    try {
      await apiFetch(`/discovery/${engId}/baseline-metrics/${metricId}`, token, { method: "DELETE" });
      await load();
    } catch (err: any) {
      toast({ title: "Failed to delete metric", description: err.message, variant: "destructive" });
    }
  };

  // ── Render ─────────────────────────────────────────────────────────────────

  if (loading) return (
    <PortalEngagementLayout engagementId={engId} phaseKey="discovery">
      <div className="space-y-4">{[1, 2].map(i => <Skeleton key={i} className="h-32 w-full" />)}</div>
    </PortalEngagementLayout>
  );

  return (
    <PortalEngagementLayout engagementId={engId} phaseKey="discovery">
      {/* ── Stakeholder dialog ───────────────────────────────────────────── */}
      <Dialog open={stakeholderDialog} onOpenChange={setStakeholderDialog}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Add a Person</DialogTitle>
            <DialogDescription>Add someone who is involved in or affected by this process.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div><Label>Name</Label><Input className="mt-1" placeholder="e.g. Sarah Johnson" value={stakeholderForm.name} onChange={e => setStakeholderForm(f => ({ ...f, name: e.target.value }))} /></div>
            <div><Label>Role / Title</Label><Input className="mt-1" placeholder="e.g. Finance Manager" value={stakeholderForm.role} onChange={e => setStakeholderForm(f => ({ ...f, role: e.target.value }))} /></div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Influence level</Label>
                <Select value={stakeholderForm.influenceLevel} onValueChange={v => setStakeholderForm(f => ({ ...f, influenceLevel: v }))}>
                  <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="high">High — key decision maker</SelectItem>
                    <SelectItem value="medium">Medium — significant input</SelectItem>
                    <SelectItem value="low">Low — peripheral involvement</SelectItem>
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label>Stance toward change</Label>
                <Select value={stakeholderForm.stance} onValueChange={v => setStakeholderForm(f => ({ ...f, stance: v }))}>
                  <SelectTrigger className="mt-1"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="champion">Champion — actively driving it</SelectItem>
                    <SelectItem value="supporter">Supporter — on board</SelectItem>
                    <SelectItem value="neutral">Neutral — undecided</SelectItem>
                    <SelectItem value="sceptic">Sceptic — has concerns</SelectItem>
                    <SelectItem value="blocker">Blocker — actively opposed</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setStakeholderDialog(false)}>Cancel</Button>
            <Button onClick={addStakeholder} disabled={!stakeholderForm.name.trim()}>Add Person</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Metric dialog ───────────────────────────────────────────────── */}
      <Dialog open={metricDialog} onOpenChange={setMetricDialog}>
        <DialogContent className="max-w-md">
          <DialogHeader>
            <DialogTitle>Add a baseline metric</DialogTitle>
            <DialogDescription>Add a number that describes how your process performs today. Examples: average cycle time, monthly volume, error rate, cost per case.</DialogDescription>
          </DialogHeader>
          <div className="space-y-4 py-2">
            <div>
              <Label>Metric name <span className="text-destructive">*</span></Label>
              <Input
                value={metricForm.metricName}
                onChange={e => setMetricForm(f => ({ ...f, metricName: e.target.value }))}
                placeholder="e.g. Average onboarding time, Monthly complaint volume"
                className="mt-1"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label>Current value</Label>
                <Input
                  value={metricForm.currentValue}
                  onChange={e => setMetricForm(f => ({ ...f, currentValue: e.target.value }))}
                  placeholder="e.g. 18, 150, 12%"
                  className="mt-1"
                />
              </div>
              <div>
                <Label>Unit</Label>
                <Input
                  value={metricForm.unit}
                  onChange={e => setMetricForm(f => ({ ...f, unit: e.target.value }))}
                  placeholder="e.g. days, per month, %"
                  className="mt-1"
                />
              </div>
            </div>
            <div>
              <Label>Notes <span className="text-muted-foreground font-normal text-xs">(optional)</span></Label>
              <Textarea
                value={metricForm.notes}
                onChange={e => setMetricForm(f => ({ ...f, notes: e.target.value }))}
                placeholder="Any context about this metric — where the data comes from, how confident you are in it"
                className="mt-1"
                rows={2}
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setMetricDialog(false)}>Cancel</Button>
            <Button onClick={addMetric} disabled={!metricForm.metricName.trim()}>Save Metric</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Reset confirmation ───────────────────────────────────────────── */}
      <AlertDialog open={resetDialogOpen} onOpenChange={setResetDialogOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Reset the interview?</AlertDialogTitle>
            <AlertDialogDescription>
              This will permanently delete all conversation messages and let you start fresh with Alex. Your saved summary, people, and metrics will not be affected.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Keep conversation</AlertDialogCancel>
            <AlertDialogAction onClick={resetSession} disabled={resetting} className="bg-red-600 hover:bg-red-700">
              {resetting ? "Resetting..." : "Yes, reset"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <div className="space-y-4">
        <PhaseGuide phaseKey="discovery" />
        <SmartNextStep
          phaseKey="portal-discovery"
          steps={[
            {
              id: "no-session",
              condition: !session,
              emoji: "💬",
              priority: "urgent",
              title: "Start by having a conversation with Alex",
              description: "Alex is your Actimise consultant — think of him as your guide. He'll ask you some questions about your organisation and the process you want to improve. There are no right or wrong answers — just be open and honest.",
              tip: "Click 'Start Discovery Interview' on the Interview tab below. The whole conversation takes about 15–20 minutes and you can pick up where you left off any time.",
            },
            {
              id: "few-messages",
              condition: !!session && chatMessages.length < 6,
              emoji: "🗣️",
              priority: "urgent",
              title: "Keep chatting with Alex",
              description: "The conversation has started — great! Keep answering Alex's questions as fully as you can. The more you share, the better he can understand your situation.",
              tip: "Imagine briefing a new colleague who knows nothing about your business. What would they need to understand to help you?",
            },
            {
              id: "add-stakeholders",
              condition: !!session && chatMessages.length >= 6 && stakeholders.length === 0,
              emoji: "👥",
              title: "Add the key people involved",
              description: "Good progress! Now switch to the People tab and add the colleagues who are involved in this process. Include anyone who does a step, approves something, or is affected by how it works.",
            },
            {
              id: "all-done-trial",
              condition: !!context && stakeholders.length > 0 && isFreeTrialEngagement,
              emoji: "✅",
              priority: "urgent" as const,
              title: "Your discovery is complete — book your consultation",
              description: "You've captured everything Alex needs to diagnose your process. Your process health score and gap analysis are ready. Book a consultation to unlock the full findings — root causes, business case, and a tailored improvement roadmap.",
              tip: "Most consultations take 30 minutes. You'll leave knowing exactly what's wrong, what it's costing you, and what to do about it.",
            },
            {
              id: "all-done",
              condition: !!context && stakeholders.length > 0 && !isFreeTrialEngagement,
              emoji: "✅",
              title: "Discovery is looking great!",
              description: "You've completed the discovery phase. Your consultant will review your answers and get started on the analysis. You can advance to the next phase when prompted.",
            },
          ]}
        />
        <div>
          <h1 className="text-2xl font-bold">Phase 1: Discovery</h1>
          <p className="text-muted-foreground mt-1">
            Help us understand your organisation and the process you want to improve. Alex, your Actimise consultant, will guide you through the conversation.
          </p>
        </div>

        {/* Interview progress */}
        {session && chatMessages.length > 0 && (
          <div className="bg-white dark:bg-card border rounded-xl p-4 shadow-sm">
            <div className="flex items-center justify-between mb-3">
              <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">Interview Progress</p>
              <span className="text-sm font-bold text-primary">{progressPct}%</span>
            </div>
            <div className="h-2 bg-slate-100 dark:bg-muted/50 rounded-full mb-3 overflow-hidden">
              <div className="h-2 bg-primary rounded-full transition-all duration-500" style={{ width: `${progressPct}%` }} />
            </div>
            <div className="flex flex-wrap gap-2">
              {TOPICS.map(t => (
                <span key={t.key} className={cn(
                  "text-xs px-2 py-1 rounded-full flex items-center gap-1 transition-colors",
                  covered.has(t.key)
                    ? "bg-green-100 text-green-700 dark:text-green-400 border border-green-200 dark:border-green-500/30"
                    : "bg-slate-100 dark:bg-muted/50 text-slate-400 border border-slate-200 dark:border-slate-700"
                )}>
                  {covered.has(t.key) && <CheckCircle2 className="h-3 w-3" />}
                  {t.label}
                </span>
              ))}
            </div>
          </div>
        )}

        {/* Free trial CTA banner — shown when interview is substantially complete (≥75% topics covered) */}
        {isFreeTrialEngagement && context && progressPct >= 75 && !ctaDismissed && (
          <div className="relative rounded-xl border border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-500/10 p-5">
            <button
              type="button"
              onClick={() => setCtaDismissed(true)}
              className="absolute top-3 right-3 text-amber-400 hover:text-amber-600 transition-colors"
              aria-label="Dismiss"
            >
              <X className="h-4 w-4" />
            </button>
            <div className="flex items-start gap-4">
              <div className="h-10 w-10 rounded-full bg-amber-100 dark:bg-amber-500/20 border border-amber-200 dark:border-amber-500/30 flex items-center justify-center shrink-0">
                <span className="font-bold text-amber-700 dark:text-amber-300 text-lg">A</span>
              </div>
              <div className="flex-1 min-w-0">
                <p className="font-semibold text-amber-900 dark:text-amber-200 text-base leading-tight">Your free diagnostic is complete!</p>
                <p className="text-sm text-amber-700 dark:text-amber-400 mt-1 leading-relaxed">
                  Book a consultation to unlock your full analysis — including Phase 2–8 results, root causes, and a tailored process improvement roadmap.
                </p>
                <div className="mt-3 flex items-center gap-3 flex-wrap">
                  <button
                    onClick={handleBookingClick}
                    className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-sm font-semibold transition-colors"
                  >
                    {bookingEmailCopied ? "Email copied!" : trialBookingUrl ? <><span>Book a consultation</span><ArrowRight className="h-3.5 w-3.5" /></> : "Get in touch →"}
                  </button>
                  {bookingEmailCopied && <span className="text-xs text-amber-700 dark:text-amber-400">info@actimise.co.uk</span>}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ── FREE TRIAL DIAGNOSTIC RESULTS ────────────────────────────── */}
        {isFreeTrialEngagement && context && readinessScore !== null && readinessScore !== undefined && (() => {
          const gaps: string[] = [];
          if (!context.accountableOwner) gaps.push("No named process owner identified");
          if (!context.regulatoryContext) gaps.push("Regulatory context not yet captured");
          if (!context.processVolume) gaps.push("Process volume unknown — needed for business case");
          if (!context.estimatedCycleTime) gaps.push("Cycle time not captured — key performance metric");
          if (!context.successCriteria) gaps.push("Success criteria not yet defined");
          const topGaps = gaps.slice(0, 3);

          const insights: { label: string; value: string }[] = [
            context.sector ? { label: "Sector", value: context.sector } : null,
            context.targetProcess ? { label: "Process analysed", value: context.targetProcess.split(" ").slice(0, 5).join(" ") + (context.targetProcess.split(" ").length > 5 ? "…" : "") } : null,
            context.companySize ? { label: "Organisation size", value: context.companySize } : null,
            context.systemsInUse ? { label: "Systems documented", value: context.systemsInUse.split(/,|and/)[0].trim() + (context.systemsInUse.includes(",") || context.systemsInUse.toLowerCase().includes(" and ") ? " + more" : "") } : null,
          ].filter(Boolean) as { label: string; value: string }[];
          const topInsights = insights.slice(0, 3);

          const scoreColour = readinessScore >= 70 ? "text-green-600" : readinessScore >= 40 ? "text-amber-500" : "text-red-500";
          const scoreLabel = readinessScore >= 70 ? "Good foundation — some gaps identified" : readinessScore >= 40 ? "Significant gaps identified" : "Critical gaps — immediate action needed";

          return (
            <div className="space-y-4">
              {/* Health score */}
              <div className="bg-white dark:bg-card border rounded-xl shadow-sm overflow-hidden">
                <div className="px-6 py-7 text-center">
                  <p className="text-xs font-semibold text-muted-foreground uppercase tracking-widest mb-3">Your Process Health Score</p>
                  <p className={cn("text-8xl font-bold leading-none", scoreColour)}>
                    {readinessScore}
                    <span className="text-4xl font-normal text-muted-foreground">/100</span>
                  </p>
                  <p className="text-sm text-muted-foreground mt-3">{scoreLabel}</p>
                </div>
                {topInsights.length > 0 && (
                  <div className={cn("grid divide-x border-t", `grid-cols-${topInsights.length}`)}>
                    {topInsights.map(ins => (
                      <div key={ins.label} className="px-4 py-3 text-center">
                        <p className="text-xs text-muted-foreground">{ins.label}</p>
                        <p className="text-sm font-semibold mt-0.5 truncate">{ins.value}</p>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* Focus areas */}
              {topGaps.length > 0 && (
                <div className="rounded-xl border border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-500/10 px-4 py-3">
                  <div className="flex items-center gap-2 mb-2">
                    <span className="inline-flex items-center justify-center h-5 min-w-5 rounded-full bg-amber-500 text-white text-[10px] font-bold px-1">{gaps.length}</span>
                    <p className="text-sm font-semibold text-amber-800 dark:text-amber-300">
                      Priority Focus Area{gaps.length !== 1 ? "s" : ""} Identified
                    </p>
                  </div>
                  <ul className="space-y-1.5">
                    {topGaps.map((gap, i) => (
                      <li key={i} className="flex items-start gap-2 text-xs text-amber-700 dark:text-amber-400">
                        <AlertTriangle className="h-3.5 w-3.5 shrink-0 mt-px" />
                        <span>{gap}</span>
                      </li>
                    ))}
                  </ul>
                  {gaps.length > 3 && (
                    <p className="text-xs text-amber-600 dark:text-amber-500 mt-1.5 pl-5 italic">+ {gaps.length - 3} more uncovered in the full analysis</p>
                  )}
                </div>
              )}

              {/* What a consultation unlocks */}
              <div className="bg-white dark:bg-card border rounded-xl p-4 shadow-sm">
                <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-3">What a consultation unlocks</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mb-4">
                  {[
                    { icon: "🔍", title: "Root cause analysis", desc: "Why this process breaks down and where the real bottlenecks sit" },
                    { icon: "💷", title: "Cost of inaction", desc: "What this is costing your business in time, resource, and missed revenue" },
                    { icon: "🗺️", title: "Improvement roadmap", desc: "A prioritised plan tailored to your organisation and constraints" },
                    { icon: "⚡", title: "Quick wins", desc: "Changes you can act on immediately — no large project required" },
                  ].map(item => (
                    <div key={item.title} className="flex gap-3 p-3 rounded-lg bg-slate-50 dark:bg-muted/30 border">
                      <span className="text-lg shrink-0 leading-none mt-0.5">{item.icon}</span>
                      <div>
                        <p className="text-sm font-semibold">{item.title}</p>
                        <p className="text-xs text-muted-foreground mt-0.5">{item.desc}</p>
                      </div>
                    </div>
                  ))}
                </div>
                <button
                  onClick={handleBookingClick}
                  className="w-full inline-flex items-center justify-center gap-2 px-5 py-3 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-sm font-semibold transition-colors"
                >
                  {bookingEmailCopied ? "Email copied! — info@actimise.co.uk" : trialBookingUrl ? <><span>Book a free consultation</span><ArrowRight className="h-4 w-4" /></> : "Get in touch →"}
                </button>
                {trialBookingUrl && (
                  <p className="text-center text-xs text-muted-foreground mt-2">30 minutes · No commitment · Completely free</p>
                )}
              </div>
            </div>
          );
        })()}

        <Tabs value={activeTab} onValueChange={setActiveTab}>
          <TabsList className="grid grid-cols-4">
            <TabsTrigger value="interview" className="gap-1.5">
              <MessageSquare className="h-4 w-4" />Interview
            </TabsTrigger>
            <TabsTrigger value="context" className="gap-1.5">
              <Brain className="h-4 w-4" />Summary
            </TabsTrigger>
            <TabsTrigger value="people" className="gap-1.5">
              <Users className="h-4 w-4" />People
              {stakeholders.length > 0 && <span className="ml-1 text-xs bg-primary/10 text-primary rounded-full px-1.5">{stakeholders.length}</span>}
            </TabsTrigger>
            <TabsTrigger value="metrics" className="gap-1.5">
              <BarChart2 className="h-4 w-4" />Metrics
              {(data?.baselineMetrics?.length ?? 0) > 0 && <span className="ml-1 text-xs bg-primary/10 text-primary rounded-full px-1.5">{data!.baselineMetrics.length}</span>}
            </TabsTrigger>
          </TabsList>

          {/* ── INTERVIEW ─────────────────────────────────────────────────── */}
          <TabsContent value="interview" className="mt-4">
            {/* Before your session preparation card */}
            {(!session || chatMessages.length < 4) && (
              <div className="mb-4 rounded-xl border border-blue-200 bg-blue-50 dark:bg-blue-950/30 dark:border-blue-800 p-5">
                <div className="mb-1">
                  <p className="font-semibold text-blue-900 dark:text-blue-200 text-base">Before your Discovery session</p>
                  <p className="text-sm text-blue-700 dark:text-blue-400 mt-0.5">Having these to hand will make your session faster and your analysis stronger</p>
                </div>
                <ul className="mt-3 space-y-2.5">
                  <li className="flex items-start gap-3 text-sm text-blue-900 dark:text-blue-200">
                    <span className="text-lg shrink-0 leading-none mt-0.5">📊</span>
                    <span><span className="font-medium">A rough number</span> — how many times does this process run per month?</span>
                  </li>
                  <li className="flex items-start gap-3 text-sm text-blue-900 dark:text-blue-200">
                    <span className="text-lg shrink-0 leading-none mt-0.5">⏱</span>
                    <span><span className="font-medium">A rough duration</span> — how long does one instance take, start to finish?</span>
                  </li>
                  <li className="flex items-start gap-3 text-sm text-blue-900 dark:text-blue-200">
                    <span className="text-lg shrink-0 leading-none mt-0.5">👤</span>
                    <span><span className="font-medium">The name of the person</span> formally responsible for this process</span>
                  </li>
                  <li className="flex items-start gap-3 text-sm text-blue-900 dark:text-blue-200">
                    <span className="text-lg shrink-0 leading-none mt-0.5">💻</span>
                    <span><span className="font-medium">A list of the systems and tools</span> your team uses in this process</span>
                  </li>
                </ul>
                <p className="mt-3 text-xs text-blue-600 dark:text-blue-400 italic">
                  You don't need exact figures — rough estimates are much better than nothing. The more context you share, the stronger your analysis will be.
                </p>
              </div>
            )}
            {!session ? (
              <div className="text-center py-16 bg-white dark:bg-card border rounded-xl shadow-sm">
                <div className="w-16 h-16 rounded-full bg-gradient-to-br from-blue-600 to-indigo-700 flex items-center justify-center mx-auto mb-4 shadow-lg">
                  <span className="text-white font-bold text-2xl">A</span>
                </div>
                <p className="font-bold text-xl mb-2">Ready to start your discovery?</p>
                <p className="text-sm text-muted-foreground mb-8 max-w-sm mx-auto">
                  Alex, your Actimise Business Analyst, will guide you through a structured interview covering your organisation, process, challenges, and goals. Usually takes 15–30 minutes.
                </p>
                <div className="flex flex-col sm:flex-row gap-3 justify-center items-center">
                  <Button size="lg" onClick={async () => {
                    const s = await apiFetch<any>(`/discovery/${engId}/session/start`, token, { method: "POST" });
                    setChatMessages(s.messages ?? []);
                    await load();
                    if (voiceEnabled && s.messages?.[0]) setTimeout(() => playTTS(s.messages[0].content), 300);
                  }}>
                    Begin Interview
                  </Button>
                  <Button variant="outline" size="lg" onClick={() => setVoiceEnabled(v => !v)} className="gap-2">
                    {voiceEnabled ? <Volume2 className="h-4 w-4 text-green-600" /> : <VolumeX className="h-4 w-4" />}
                    Voice {voiceEnabled ? "On" : "Off"}
                  </Button>
                </div>
                <p className="text-xs text-muted-foreground mt-4">Voice mode: Alex will speak responses aloud. You can reply by voice or text.</p>
              </div>
            ) : (
              <div className="bg-white dark:bg-slate-900 border rounded-xl shadow-sm overflow-hidden">
                {/* Chat header */}
                <div className="border-b px-5 py-3 flex items-center justify-between bg-slate-50 dark:bg-muted/30">
                  <div className="flex items-center gap-3">
                    <div className="w-9 h-9 rounded-full bg-gradient-to-br from-blue-600 to-indigo-700 flex items-center justify-center text-white text-sm font-bold shadow-sm">
                      A
                    </div>
                    <div>
                      <p className="font-semibold text-slate-800 dark:text-slate-200 text-sm">Alex — Actimise Business Analyst</p>
                      <p className="text-xs text-slate-400">{sending ? "Thinking..." : isSpeaking ? "Speaking..." : "Ready"}</p>
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    {isSpeaking && (
                      <Button size="sm" variant="ghost" onClick={stopSpeaking} className="text-xs gap-1">
                        <VolumeX className="h-3.5 w-3.5" /> Stop
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant={voiceEnabled ? "default" : "outline"}
                      onClick={() => setVoiceEnabled(v => !v)}
                      className="gap-1.5 text-xs h-8"
                    >
                      {voiceEnabled ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
                      {voiceEnabled ? "Voice On" : "Voice Off"}
                    </Button>
                    <Button
                      size="sm"
                      variant="ghost"
                      onClick={() => setResetDialogOpen(true)}
                      className="gap-1.5 text-xs h-8 text-muted-foreground hover:text-destructive"
                      title="Reset interview and start fresh"
                    >
                      <RotateCcw className="h-3.5 w-3.5" />
                      Reset
                    </Button>
                  </div>
                </div>

                {/* Messages */}
                <div className="h-[460px] overflow-y-auto px-5 py-5 space-y-5 bg-slate-50 dark:bg-slate-900/80">
                  {chatMessages.map((msg, i) => {
                    const msgAny = msg as any;
                    const msgImages: string[] = msgAny.images ?? [];
                    return (
                      <div key={i} className={cn("flex gap-3", msg.role === "user" ? "justify-end" : "justify-start")}>
                        {msg.role === "assistant" && (
                          <div className="w-8 h-8 rounded-full bg-gradient-to-br from-blue-600 to-indigo-700 flex items-center justify-center text-white text-xs font-bold shrink-0 mt-0.5 shadow-sm">
                            A
                          </div>
                        )}
                        <div className={cn(
                          "max-w-[78%] rounded-2xl px-4 py-3 text-sm leading-relaxed",
                          msg.role === "user"
                            ? "bg-primary text-primary-foreground rounded-tr-sm shadow-sm"
                            : "bg-white dark:bg-slate-800 border dark:border-slate-700 rounded-tl-sm shadow-sm text-slate-700 dark:text-slate-300"
                        )}>
                          {msg.role === "assistant" ? (
                            <div className="space-y-1">{renderMessage(msg.content)}</div>
                          ) : (
                            <div className="space-y-2">
                              {msgImages.length > 0 && (
                                <div className={cn("flex flex-wrap gap-1.5", msg.content.trim() && "mb-2")}>
                                  {msgImages.map((src, idx) => (
                                    <img
                                      key={idx}
                                      src={src}
                                      alt={`Attachment ${idx + 1}`}
                                      className="h-28 w-auto max-w-[160px] rounded-lg object-cover border border-white/20 shadow"
                                    />
                                  ))}
                                </div>
                              )}
                              {msg.content.trim() && <span>{msg.content}</span>}
                            </div>
                          )}
                        </div>
                        {msg.role === "user" && (
                          <div className="w-8 h-8 rounded-full bg-slate-200 dark:bg-slate-700 flex items-center justify-center text-slate-600 dark:text-slate-300 text-xs font-bold shrink-0 mt-0.5">
                            You
                          </div>
                        )}
                      </div>
                    );
                  })}

                  {streamedResponse && (
                    <div className="flex gap-3 justify-start">
                      <div className="w-8 h-8 rounded-full bg-gradient-to-br from-blue-600 to-indigo-700 flex items-center justify-center text-white text-xs font-bold shrink-0 mt-0.5 shadow-sm">A</div>
                      <div className="max-w-[78%] bg-white dark:bg-slate-800 border dark:border-slate-700 rounded-2xl rounded-tl-sm px-4 py-3 text-sm leading-relaxed text-slate-700 dark:text-slate-300 shadow-sm">
                        <div className="space-y-1">{renderMessage(streamedResponse)}</div>
                        <span className="inline-block w-1.5 h-4 bg-primary/60 ml-1 animate-pulse rounded-sm" />
                      </div>
                    </div>
                  )}

                  {sending && !streamedResponse && (
                    <div className="flex gap-3 justify-start">
                      <div className="w-8 h-8 rounded-full bg-gradient-to-br from-blue-600 to-indigo-700 flex items-center justify-center text-white text-xs font-bold shrink-0 shadow-sm">A</div>
                      <div className="bg-white dark:bg-slate-800 border dark:border-slate-700 rounded-2xl rounded-tl-sm px-4 py-3 shadow-sm flex items-center gap-2 text-slate-400 text-sm">
                        <Loader2 className="h-4 w-4 animate-spin" /> Thinking...
                      </div>
                    </div>
                  )}
                  <div ref={chatEndRef} />
                </div>

                {/* Confirmation pills — newly captured context fields */}
                {newlyPopulatedFields.length > 0 && (
                  <div className="px-4 py-2 bg-emerald-50 dark:bg-emerald-500/10 border-b border-emerald-200 dark:border-emerald-500/30 flex items-center gap-2 flex-wrap">
                    <span className="text-xs font-semibold text-emerald-700 dark:text-emerald-400 shrink-0">✓ Captured:</span>
                    {newlyPopulatedFields.map(f => (
                      <span key={f} className="text-xs px-2 py-0.5 rounded-full bg-emerald-100 dark:bg-emerald-500/20 text-emerald-800 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-500/30 font-medium">{f}</span>
                    ))}
                    <button onClick={() => setNewlyPopulatedFields([])} className="ml-auto text-emerald-600 dark:text-emerald-400 text-xs hover:text-emerald-800">×</button>
                  </div>
                )}

                {/* Interview complete banner */}
                {interviewComplete && !isFreeTrialEngagement && (
                  <div className="mx-4 mb-3 rounded-xl border border-emerald-200 dark:border-emerald-500/30 bg-emerald-50 dark:bg-emerald-500/10 p-4">
                    <div className="flex items-start gap-3">
                      <CheckCircle2 className="h-5 w-5 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
                      <div className="flex-1 min-w-0">
                        <p className="font-semibold text-emerald-900 dark:text-emerald-200 text-sm">Interview complete</p>
                        <p className="text-xs text-emerald-700 dark:text-emerald-400 mt-0.5 leading-relaxed">
                          Your discovery summary is being generated. Switch to the Summary tab to see what was captured — and check the People tab to review the key contacts we identified.
                        </p>
                        <div className="mt-2.5 flex gap-2">
                          <button
                            onClick={() => setActiveTab("context")}
                            className="text-xs font-semibold text-emerald-700 dark:text-emerald-300 underline underline-offset-2"
                          >
                            View Summary →
                          </button>
                          <button
                            onClick={() => setActiveTab("people")}
                            className="text-xs font-semibold text-emerald-700 dark:text-emerald-300 underline underline-offset-2"
                          >
                            View People →
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                )}
                {interviewComplete && isFreeTrialEngagement && (
                  <div className="mx-4 mb-3 rounded-xl border border-amber-200 dark:border-amber-500/30 bg-amber-50 dark:bg-amber-500/10 p-4">
                    <div className="flex items-start gap-3">
                      <CheckCircle2 className="h-5 w-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5" />
                      <div className="flex-1 min-w-0">
                        <p className="font-semibold text-amber-900 dark:text-amber-200 text-sm">Your free diagnostic is ready</p>
                        <p className="text-xs text-amber-700 dark:text-amber-400 mt-0.5 leading-relaxed">
                          Your process health score and gap analysis are being generated. Book a consultation to unlock the full root cause analysis and recommendations.
                        </p>
                        <div className="mt-2.5 flex items-center gap-3">
                          <button
                            onClick={handleBookingClick}
                            className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white transition-colors"
                          >
                            {bookingEmailCopied ? "Email copied!" : trialBookingUrl ? "Book a consultation →" : "Get in touch →"}
                          </button>
                          <button
                            onClick={() => setActiveTab("context")}
                            className="text-xs text-amber-700 dark:text-amber-400 underline underline-offset-2"
                          >
                            View summary
                          </button>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* Input area */}
                <div className="border-t dark:border-slate-700 px-4 py-3 bg-white dark:bg-slate-900">
                  {/* Image thumbnails strip */}
                  {attachedImages.length > 0 && (
                    <div className="flex flex-wrap gap-2 mb-2">
                      {attachedImages.map((img, idx) => (
                        <div key={idx} className="relative group">
                          <img
                            src={img.dataUrl}
                            alt={img.name}
                            className="h-16 w-auto max-w-[100px] rounded-lg object-cover border border-slate-200 dark:border-slate-700 shadow-sm"
                          />
                          <button
                            onClick={() => setAttachedImages(prev => prev.filter((_, i) => i !== idx))}
                            className="absolute -top-1.5 -right-1.5 bg-slate-700 text-white rounded-full w-4 h-4 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                          >
                            <X className="h-2.5 w-2.5" />
                          </button>
                        </div>
                      ))}
                      <p className="self-center text-xs text-muted-foreground">
                        {attachedImages.length}/4 image{attachedImages.length !== 1 ? "s" : ""} — Alex will see {attachedImages.length === 1 ? "this" : "these"}
                      </p>
                    </div>
                  )}

                  <div className="rounded-lg border bg-background focus-within:ring-1 focus-within:ring-ring overflow-hidden">
                    <div className="relative">
                      <Textarea
                        placeholder={isRecording ? "Listening — speak now..." : "Type your answer... (Enter to send)"}
                        value={isRecording && interimTranscript ? (message ? message + " " + interimTranscript : interimTranscript) : message}
                        onChange={e => { if (!isRecording) setMessage(e.target.value); }}
                        onKeyDown={e => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); sendMessage(); } }}
                        rows={3}
                        className={cn("resize-none text-sm w-full border-0 shadow-none focus-visible:ring-0 rounded-none px-3 pt-3 pb-2", isRecording && interimTranscript && "text-slate-400 italic")}
                        disabled={sending}
                        readOnly={isRecording}
                      />
                      {isRecording && (
                        <span className="absolute top-2 right-2 flex items-center gap-1 text-xs text-red-500 bg-background/90 rounded px-1.5 py-0.5">
                          <span className="w-1.5 h-1.5 rounded-full bg-red-500 animate-pulse" />
                          Live
                        </span>
                      )}
                    </div>
                    <div className="flex items-center justify-between px-2 pb-2 pt-1">
                      <div className="flex items-center gap-1">
                        <Button
                          size="icon"
                          variant="ghost"
                          onClick={() => fileInputRef.current?.click()}
                          disabled={sending || attachedImages.length >= 4}
                          title="Attach images (up to 4)"
                          className={cn("h-8 w-8 text-muted-foreground hover:text-foreground", attachedImages.length > 0 && "text-blue-600 dark:text-blue-400")}
                        >
                          <Paperclip className="h-4 w-4" />
                        </Button>
                        <Button
                          size="icon"
                          variant="ghost"
                          onClick={handleMicButton}
                          disabled={sending}
                          title={isRecording ? "Stop listening" : "Speak your answer"}
                          className={cn("h-8 w-8 text-muted-foreground hover:text-foreground", isRecording && "text-red-500 hover:text-red-600")}
                        >
                          {isRecording ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                        </Button>
                        {isRecording && (
                          <span className="text-xs text-red-500 flex items-center gap-1 ml-1">
                            <span className="w-1.5 h-1.5 rounded-full bg-red-500 animate-pulse" />
                            Tap mic to stop
                          </span>
                        )}
                        {!isRecording && attachedImages.length === 0 && (
                          <span className="text-xs text-muted-foreground ml-1 hidden sm:inline">
                            Attach screenshots or diagrams
                          </span>
                        )}
                        {attachedImages.length > 0 && (
                          <span className="text-xs text-blue-600 dark:text-blue-400 ml-1">
                            {attachedImages.length}/4 attached
                          </span>
                        )}
                      </div>
                      <Button
                        size="sm"
                        onClick={sendMessage}
                        disabled={sending || (!message.trim() && attachedImages.length === 0)}
                        className="h-8 gap-1.5"
                      >
                        <Send className="h-3.5 w-3.5" />
                        Send
                      </Button>
                    </div>
                  </div>
                </div>

                {/* Hidden file input */}
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  multiple
                  className="hidden"
                  onChange={e => { handleImageFiles(e.target.files); e.target.value = ""; }}
                />

                {/* Action bar */}
                {chatMessages.length > 4 && (
                  <div className="border-t px-4 py-3 bg-slate-50 dark:bg-muted/30 space-y-2">
                    {summaryStale && (
                      <div className="flex items-center gap-2 text-xs text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 rounded-lg px-3 py-2">
                        <RefreshCw className="h-3.5 w-3.5 shrink-0 text-amber-500" />
                        <span>Your conversation has changed since the last summary. Click <strong>Update Summary</strong> to reflect any corrections.</span>
                      </div>
                    )}
                    <div className="flex flex-wrap gap-2">
                      <Button
                        variant={summaryStale ? "default" : "outline"}
                        size="sm"
                        onClick={extractContext}
                        disabled={extracting}
                        className="gap-1.5"
                      >
                        <RefreshCw className={cn("h-3.5 w-3.5", extracting && "animate-spin")} />
                        {extracting ? "Updating..." : summaryStale ? "Update Summary" : "Save Summary"}
                      </Button>
                      <Button variant="outline" size="sm" onClick={extractStakeholders} disabled={extractingStakeholders} className="gap-1.5">
                        <Users className={cn("h-3.5 w-3.5", extractingStakeholders && "animate-spin")} />
                        {extractingStakeholders ? "Finding..." : "Find People from Conversation"}
                      </Button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </TabsContent>

          {/* ── SUMMARY ───────────────────────────────────────────────────── */}
          <TabsContent value="context" className="mt-4">
            <Card className="overflow-hidden">
              <CardHeader className="flex flex-row items-center justify-between space-y-0">
                <div>
                  <CardTitle className="flex items-center gap-2"><Brain className="h-5 w-5 text-primary" /> Discovery Summary</CardTitle>
                  <CardDescription>What we know about your organisation and process so far</CardDescription>
                </div>
                {session && (
                  <Button variant="outline" size="sm" onClick={extractContext} disabled={extracting}>
                    <RefreshCw className={cn("h-4 w-4 mr-2", extracting && "animate-spin")} />Refresh
                  </Button>
                )}
              </CardHeader>

              <CardContent className="relative">
                {!context ? (
                  <div className="text-center py-8 text-muted-foreground">
                    <Brain className="h-10 w-10 mx-auto mb-3 opacity-30" />
                    <p className="font-medium">No summary yet</p>
                    <p className="text-sm mb-4">Complete the interview then click "Save Summary" to capture what was discussed.</p>
                    {session && (
                      <Button variant="outline" onClick={extractContext} disabled={extracting}>
                        <RefreshCw className={cn("h-4 w-4 mr-2", extracting && "animate-spin")} />Generate Now
                      </Button>
                    )}
                  </div>
                ) : (
                  <div className="space-y-3">
                    {summaryStale && (
                      <div className="flex items-center justify-between gap-3 p-3 bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 rounded-lg">
                        <div className="flex items-center gap-2 text-sm text-amber-700 dark:text-amber-400">
                          <RefreshCw className="h-4 w-4 shrink-0 text-amber-500" />
                          <span>This summary may not reflect recent corrections or updates from your conversation.</span>
                        </div>
                        <Button size="sm" onClick={extractContext} disabled={extracting} className="shrink-0 gap-1.5">
                          <RefreshCw className={cn("h-3.5 w-3.5", extracting && "animate-spin")} />
                          {extracting ? "Updating..." : "Update Now"}
                        </Button>
                      </div>
                    )}
                    <AiDraftBanner clientFacing />
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-3 mt-2">
                      {[
                        ["Business Overview", context.businessDescription],
                        ["Sector", context.sector],
                        ["Company Size", context.companySize],
                        ["Geography", context.geography],
                        ["Target Process", context.targetProcess],
                        ["Problem Statement", context.problemStatement],
                        ["Systems & Tools", context.systemsInUse],
                        ["Previous Attempts", context.previousAttempts],
                        ["Constraints", context.constraints],
                        ["Success Criteria", context.successCriteria],
                        ["Pain Points", context.painPoints],
                      ].filter(([, v]) => v).map(([label, value]) => (
                        <div key={label as string} className="p-3 bg-slate-50 dark:bg-muted/30 rounded-lg border space-y-1">
                          <p className="text-xs font-bold text-slate-400 uppercase tracking-wider">{label}</p>
                          <div className="text-sm text-slate-700 dark:text-slate-300">{renderContextValue(value as string)}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
                {/* Free trial blur overlay — locks detailed summary content */}
                {isFreeTrialEngagement && context && (
                  <div className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-4 rounded-b-lg bg-white/70 dark:bg-card/70 backdrop-blur-sm px-6 py-10 text-center">
                    <div className="h-12 w-12 rounded-full bg-amber-100 dark:bg-amber-500/20 border border-amber-200 dark:border-amber-500/30 flex items-center justify-center">
                      <Lock className="h-5 w-5 text-amber-600 dark:text-amber-400" />
                    </div>
                    <div>
                      <p className="font-semibold text-base">Unlock your full diagnostic summary</p>
                      <p className="text-sm text-muted-foreground mt-1 max-w-xs mx-auto">
                        Your consultant will provide a detailed review of your discovery responses, including process insights and next steps, after you book a consultation.
                      </p>
                    </div>
                    <button
                      onClick={handleBookingClick}
                      className="inline-flex items-center gap-2 px-5 py-2.5 rounded-lg bg-amber-600 hover:bg-amber-700 text-white text-sm font-semibold transition-colors"
                    >
                      {bookingEmailCopied ? "Email copied! — info@actimise.co.uk" : trialBookingUrl ? <><span>Book a consultation</span><ArrowRight className="h-3.5 w-3.5" /></> : "Get in touch →"}
                    </button>
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          {/* ── PEOPLE ────────────────────────────────────────────────────── */}
          <TabsContent value="people" className="mt-4">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0">
                <div>
                  <CardTitle className="flex items-center gap-2"><Users className="h-5 w-5 text-primary" /> Key People</CardTitle>
                  <CardDescription>Everyone involved in or affected by this process</CardDescription>
                </div>
                <div className="flex gap-2">
                  {session && chatMessages.length > 3 && (
                    <Button size="sm" variant="outline" onClick={extractStakeholders} disabled={extractingStakeholders} className="gap-1.5">
                      <Sparkles className={cn("h-3.5 w-3.5", extractingStakeholders && "animate-spin")} />
                      Find from Interview
                    </Button>
                  )}
                  <Button size="sm" onClick={() => setStakeholderDialog(true)}>
                    <Plus className="h-4 w-4 mr-1" /> Add Person
                  </Button>
                </div>
              </CardHeader>
              <CardContent>
                {/* Explanation of AI assessment */}
                {stakeholders.length > 0 && (
                  <div className="flex gap-2 p-3 bg-blue-50 dark:bg-blue-500/10 border border-blue-100 dark:border-blue-500/20 rounded-lg mb-4 text-sm text-blue-700 dark:text-blue-400">
                    <Info className="h-4 w-4 mt-0.5 shrink-0 text-blue-500" />
                    <p>
                      <span className="font-semibold">About influence and stance: </span>
                      These are read from the conversation — based on how you described each person's role, involvement, and attitude toward change. They're a starting point. You can add or remove people manually, and the consultant will refine them with you.
                    </p>
                  </div>
                )}
                {stakeholders.length === 0 ? (
                  <div className="text-center py-10 text-muted-foreground">
                    <Users className="h-10 w-10 mx-auto mb-3 opacity-40" />
                    <p className="font-medium">No people added yet</p>
                    <p className="text-sm mb-4">
                      Mention people in your interview — by name, role, or team (e.g. "the compliance manager", "our IT team") — then click <span className="font-medium">"Find from Interview"</span> to pull them in automatically.
                    </p>
                    <Button variant="outline" onClick={() => setStakeholderDialog(true)}>
                      <Plus className="h-4 w-4 mr-2" /> Add First Person
                    </Button>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {stakeholders.map((s: any) => (
                      <div key={s.id} className="flex items-center justify-between p-3 border rounded-lg bg-white dark:bg-card hover:bg-slate-50 dark:hover:bg-muted/30 dark:bg-muted/30 transition-colors">
                        <div className="flex items-center gap-3">
                          <div className="w-9 h-9 rounded-full bg-slate-100 dark:bg-muted/50 border flex items-center justify-center text-slate-600 font-bold text-sm shrink-0">
                            {s.name.charAt(0).toUpperCase()}
                          </div>
                          <div>
                            <p className="font-medium text-slate-800 dark:text-slate-200">{s.name}</p>
                            <p className="text-sm text-muted-foreground">{s.role}</p>
                          </div>
                        </div>
                        <div className="flex items-center gap-2">
                          <Badge variant="outline" className={cn("capitalize text-xs",
                            s.stance === "champion" ? "border-green-400 text-green-700 dark:text-green-400 bg-green-50 dark:bg-green-500/10" :
                            s.stance === "blocker" ? "border-red-400 text-red-700 dark:text-red-400 bg-red-50 dark:bg-red-500/10" :
                            s.stance === "sceptic" ? "border-amber-400 text-amber-700 dark:text-amber-400 bg-amber-50 dark:bg-amber-500/10" :
                            s.stance === "supporter" ? "border-blue-400 text-blue-700 dark:text-blue-400 bg-blue-50 dark:bg-blue-500/10" : ""
                          )}>
                            {s.stance}
                          </Badge>
                          <Badge variant="outline" className="capitalize text-xs">
                            {s.influenceLevel} influence
                          </Badge>
                          <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => deleteStakeholder(s.id)}>
                            <Trash2 className="h-3.5 w-3.5 text-muted-foreground" />
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>

          {/* ── METRICS ──────────────────────────────────────────────────────── */}
          <TabsContent value="metrics" className="mt-4">
            <Card>
              <CardHeader className="flex flex-row items-center justify-between space-y-0">
                <div>
                  <CardTitle className="flex items-center gap-2"><BarChart2 className="h-5 w-5 text-primary" /> Baseline Metrics</CardTitle>
                  <CardDescription>Key numbers about your process today — used to measure improvement later</CardDescription>
                </div>
                <Button size="sm" onClick={() => setMetricDialog(true)}>
                  <Plus className="h-4 w-4 mr-1" /> Add Metric
                </Button>
              </CardHeader>
              <CardContent>
                {(data?.baselineMetrics?.length ?? 0) === 0 ? (
                  <div className="text-center py-10 text-muted-foreground">
                    <BarChart2 className="h-10 w-10 mx-auto mb-3 opacity-40" />
                    <p className="font-medium">No metrics added yet</p>
                    <p className="text-sm mb-4">Add the key numbers that describe how your process performs today — cycle time, volume, error rate, cost.</p>
                    <Button variant="outline" onClick={() => setMetricDialog(true)}>
                      <Plus className="h-4 w-4 mr-2" />Add First Metric
                    </Button>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {(data?.baselineMetrics ?? []).map((m: any) => (
                      <div key={m.id} className="flex items-center justify-between p-3 border rounded-lg bg-white dark:bg-card">
                        <div>
                          <p className="font-medium text-sm">{m.metricName}</p>
                          {m.currentValue && <p className="text-xs text-muted-foreground mt-0.5">Current: {m.currentValue}{m.unit ? ` ${m.unit}` : ""}</p>}
                          {m.notes && <p className="text-xs text-muted-foreground">{m.notes}</p>}
                        </div>
                        <Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => deleteMetric(m.id)}>
                          <Trash2 className="h-3.5 w-3.5 text-muted-foreground" />
                        </Button>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          </TabsContent>
        </Tabs>
      </div>
    </PortalEngagementLayout>
  );
}
