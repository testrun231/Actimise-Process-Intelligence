import { useState, useRef, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { useToast } from "@/hooks/use-toast";
import { apiFetch } from "@/lib/api";
import { cn } from "@/lib/utils";
import { BotMessageSquare, X, Send, Loader2, ChevronDown, Lightbulb, HelpCircle, ClipboardList } from "lucide-react";

interface Message {
  role: "user" | "assistant";
  content: string;
}

interface ConsultantAssistPanelProps {
  engId: number;
  token: string | null;
  engagementName?: string;
  currentPhase?: "discovery" | "capture" | "analyse" | "design" | "enable";
}

const QUICK_PROMPTS_DEFAULT = [
  { label: "What's missing?", prompt: "Review the engagement data and tell me what key information is still missing. Be specific about what gaps would most impact the quality of the analysis." },
  { label: "Questions to ask", prompt: "Based on the current data, what specific questions should I go back and ask the client? Give me a prioritised list." },
  { label: "Data quality check", prompt: "Give me a data quality summary — what's well captured, what's inferred or uncertain, and what conflicts or inconsistencies should I resolve?" },
];

const QUICK_PROMPTS_DISCOVERY = [
  { label: "Pre-session checklist", prompt: "What should I know and prepare before meeting this client? Give me a practical checklist covering process context, stakeholder dynamics, and the questions I must get answered in this session." },
  { label: "What's still missing?", prompt: "Review all the discovery data captured so far and tell me the most critical gaps. Which missing fields would most damage the quality of the diagnostic report if not filled?" },
  { label: "Questions to ask client", prompt: "Based on what's captured and what's missing, give me a prioritised list of specific questions I should ask the client in the discovery session. Focus on volume, cost, and governance gaps first." },
  { label: "Sponsor risk check", prompt: "Assess the programme governance data. Is there a clear sponsor and accountable owner? If not, what is the risk, and what should I do before advancing to Capture?" },
  { label: "Research validation", prompt: "Based on the market research generated for this engagement, what should I validate or challenge before using it in a client presentation? What are the most likely inaccuracies for this sector and process type?" },
];

function renderContent(content: string) {
  const lines = content.split("\n");
  return lines.map((line, i) => {
    if (line.startsWith("**ASK:**")) {
      const question = line.replace(/^\*\*ASK:\*\*\s*/, "");
      return (
        <div key={i} className="my-1 flex items-start gap-2 bg-blue-50 dark:bg-blue-500/10 border border-blue-200 dark:border-blue-500/30 rounded-md px-2.5 py-1.5">
          <HelpCircle className="h-3.5 w-3.5 text-blue-500 mt-0.5 shrink-0" />
          <span className="text-blue-800 dark:text-blue-200 text-xs italic">{question}</span>
        </div>
      );
    }
    if (line.match(/^\*\*UPDATE .+:\*\*/)) {
      const rest = line.replace(/^\*\*UPDATE .+:\*\*\s*/, "");
      const fieldMatch = line.match(/^\*\*UPDATE (.+):\*\*/);
      const field = fieldMatch ? fieldMatch[1] : "field";
      return (
        <div key={i} className="my-1 flex items-start gap-2 bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 rounded-md px-2.5 py-1.5">
          <ClipboardList className="h-3.5 w-3.5 text-amber-600 mt-0.5 shrink-0" />
          <span className="text-xs"><span className="font-semibold text-amber-800 dark:text-amber-300">{field}:</span> <span className="text-amber-900 dark:text-amber-200">{rest}</span></span>
        </div>
      );
    }
    const bold = line.replace(/\*\*(.+?)\*\*/g, "<strong>$1</strong>");
    if (line.startsWith("- ") || line.startsWith("• ")) {
      return <li key={i} className="ml-3 text-xs leading-relaxed" dangerouslySetInnerHTML={{ __html: bold.replace(/^[-•]\s/, "") }} />;
    }
    if (line.trim() === "") return <div key={i} className="h-2" />;
    return <p key={i} className="text-xs leading-relaxed" dangerouslySetInnerHTML={{ __html: bold }} />;
  });
}

export function ConsultantAssistPanel({ engId, token, engagementName, currentPhase }: ConsultantAssistPanelProps) {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [showQuickPrompts, setShowQuickPrompts] = useState(true);
  const bottomRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const { toast } = useToast();

  useEffect(() => {
    if (open) {
      setTimeout(() => inputRef.current?.focus(), 300);
    }
  }, [open]);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const send = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || loading) return;

    const userMsg: Message = { role: "user", content: trimmed };
    setMessages(prev => [...prev, userMsg]);
    setInput("");
    setLoading(true);
    setShowQuickPrompts(false);

    try {
      const history = messages.slice(-10);
      const result = await apiFetch<{ reply: string }>(
        `/consultant-assist/${engId}`,
        token,
        { method: "POST", body: JSON.stringify({ message: trimmed, history }) }
      );
      setMessages(prev => [...prev, { role: "assistant", content: result.reply }]);
    } catch (err: any) {
      toast({ title: "AI assistant error", description: err.message, variant: "destructive" });
      setMessages(prev => prev.slice(0, -1));
    } finally {
      setLoading(false);
    }
  };

  const handleKey = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      send(input);
    }
  };

  return (
    <>
      {/* Floating button */}
      <button
        onClick={() => setOpen(o => !o)}
        className={cn(
          "fixed bottom-20 right-6 z-50 flex items-center gap-2 rounded-full shadow-lg px-4 py-2.5 text-sm font-medium transition-all",
          open
            ? "bg-slate-700 text-white hover:bg-slate-600"
            : "bg-primary text-primary-foreground hover:opacity-90"
        )}
        title="Consultant AI Assistant"
      >
        <BotMessageSquare className="h-4 w-4" />
        <span>Consultant AI</span>
      </button>

      {/* Sliding panel */}
      <div
        className={cn(
          "fixed bottom-0 right-0 z-40 flex flex-col bg-background border-l border-t shadow-2xl transition-all duration-300 ease-in-out",
          open ? "translate-x-0" : "translate-x-full",
          "w-[380px] max-w-[95vw]",
          "h-[600px] max-h-[85vh]",
          "rounded-tl-xl"
        )}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 py-3 border-b bg-slate-50 dark:bg-muted/30 rounded-tl-xl shrink-0">
          <div className="flex items-center gap-2">
            <div className="w-7 h-7 rounded-lg bg-primary/10 flex items-center justify-center">
              <BotMessageSquare className="h-4 w-4 text-primary" />
            </div>
            <div>
              <p className="text-sm font-semibold leading-tight">Consultant AI</p>
              {engagementName && <p className="text-xs text-muted-foreground leading-tight truncate max-w-[200px]">{engagementName}</p>}
            </div>
          </div>
          <button onClick={() => setOpen(false)} className="p-1 hover:text-foreground text-muted-foreground transition-colors">
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Messages */}
        <div className="flex-1 overflow-y-auto px-4 py-3 space-y-3 min-h-0">
          {messages.length === 0 && showQuickPrompts && (
            <div className="space-y-3">
              <div className="text-center py-2">
                <Lightbulb className="h-6 w-6 mx-auto mb-1.5 text-amber-500 opacity-70" />
                <p className="text-xs text-muted-foreground">Ask me anything about this engagement, or try a quick prompt below.</p>
              </div>
              <div className="space-y-1.5">
                {(currentPhase === "discovery" ? QUICK_PROMPTS_DISCOVERY : QUICK_PROMPTS_DEFAULT).map(qp => (
                  <button
                    key={qp.label}
                    onClick={() => send(qp.prompt)}
                    className="w-full text-left text-xs px-3 py-2 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-muted/50 hover:border-primary/40 transition-colors text-muted-foreground hover:text-foreground"
                  >
                    {qp.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {messages.map((msg, i) => (
            <div key={i} className={cn("flex", msg.role === "user" ? "justify-end" : "justify-start")}>
              <div
                className={cn(
                  "max-w-[90%] rounded-xl px-3 py-2 text-xs",
                  msg.role === "user"
                    ? "bg-primary text-primary-foreground rounded-br-sm"
                    : "bg-slate-100 dark:bg-muted/60 text-foreground rounded-bl-sm space-y-0.5"
                )}
              >
                {msg.role === "assistant" ? (
                  <ul className="list-none space-y-0.5">{renderContent(msg.content)}</ul>
                ) : (
                  <p className="leading-relaxed">{msg.content}</p>
                )}
              </div>
            </div>
          ))}

          {loading && (
            <div className="flex justify-start">
              <div className="bg-slate-100 dark:bg-muted/60 rounded-xl rounded-bl-sm px-3 py-2 flex items-center gap-2">
                <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" />
                <span className="text-xs text-muted-foreground">Thinking…</span>
              </div>
            </div>
          )}

          {messages.length > 0 && !loading && (
            <div className="flex justify-center pt-1">
              <button
                onClick={() => { setShowQuickPrompts(true); }}
                className="text-xs text-muted-foreground hover:text-foreground flex items-center gap-1 transition-colors"
              >
                <ChevronDown className="h-3 w-3" /> Quick prompts
              </button>
            </div>
          )}
          {showQuickPrompts && messages.length > 0 && (
            <div className="space-y-1.5 pt-1">
              {(currentPhase === "discovery" ? QUICK_PROMPTS_DISCOVERY : QUICK_PROMPTS_DEFAULT).map(qp => (
                <button
                  key={qp.label}
                  onClick={() => { send(qp.prompt); setShowQuickPrompts(false); }}
                  className="w-full text-left text-xs px-3 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-50 dark:hover:bg-muted/50 transition-colors text-muted-foreground hover:text-foreground"
                >
                  {qp.label}
                </button>
              ))}
            </div>
          )}
          <div ref={bottomRef} />
        </div>

        {/* Input */}
        <div className="border-t px-3 py-2.5 shrink-0 bg-background">
          <div className="flex gap-2 items-end">
            <Textarea
              ref={inputRef}
              value={input}
              onChange={e => setInput(e.target.value)}
              onKeyDown={handleKey}
              placeholder="Ask about gaps, what to collect, or how to update data…"
              className="text-xs resize-none min-h-[40px] max-h-[100px] leading-relaxed"
              rows={2}
              disabled={loading}
            />
            <Button
              size="sm"
              className="h-9 w-9 p-0 shrink-0"
              onClick={() => send(input)}
              disabled={loading || !input.trim()}
            >
              {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
            </Button>
          </div>
          <p className="text-[10px] text-muted-foreground mt-1.5 px-0.5">Enter to send · Shift+Enter for new line</p>
        </div>
      </div>

      {/* Backdrop (mobile) */}
      {open && (
        <div
          className="fixed inset-0 z-30 bg-black/20 sm:hidden"
          onClick={() => setOpen(false)}
        />
      )}
    </>
  );
}
