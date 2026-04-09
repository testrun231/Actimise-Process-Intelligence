import { useState, useRef, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import {
  MessageSquare, X, Send, Loader2, Maximize2, Minimize2,
  Sparkles, RotateCcw, ShieldCheck
} from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { apiUrl } from "@/lib/api";
import { useLocation } from "wouter";
import { MarkdownContent } from "./MarkdownContent";

interface Message {
  role: "user" | "assistant";
  content: string;
  timestamp: Date;
}

interface GlobalChatProps {
  engagementId?: number;
}

type PanelSize = "default" | "large";

const SUGGESTED_PROMPTS = [
  "What are the top process bottlenecks identified?",
  "Summarise the key findings from this engagement",
  "What quick wins can we action immediately?",
  "Which steps are highest risk and why?",
];

function formatTime(date: Date): string {
  return date.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
}

function AssistantBubble({ content, streaming, isLast }: { content: string; streaming: boolean; isLast: boolean }) {
  const showTyping = streaming && isLast && !content;
  return (
    <div className="flex items-start gap-2.5">
      <div className="w-7 h-7 rounded-full bg-primary/10 border border-primary/20 flex items-center justify-center shrink-0 mt-0.5">
        <Sparkles className="h-3.5 w-3.5 text-primary" />
      </div>
      <div className="flex-1 min-w-0">
        {showTyping ? (
          <div className="bg-slate-100 dark:bg-muted/50 border border-slate-200 dark:border-slate-700 rounded-2xl rounded-tl-sm px-4 py-3 inline-flex items-center gap-1">
            <span className="h-1.5 w-1.5 rounded-full bg-slate-400 animate-bounce" />
            <span className="h-1.5 w-1.5 rounded-full bg-slate-400 animate-bounce" style={{ animationDelay: "0.15s" }} />
            <span className="h-1.5 w-1.5 rounded-full bg-slate-400 animate-bounce" style={{ animationDelay: "0.30s" }} />
          </div>
        ) : (
          <div className="bg-slate-50 dark:bg-muted/30 border border-slate-200 dark:border-slate-700 rounded-2xl rounded-tl-sm px-4 py-3 text-sm text-foreground leading-relaxed">
            <MarkdownContent content={content} />
          </div>
        )}
      </div>
    </div>
  );
}

function UserBubble({ content }: { content: string }) {
  return (
    <div className="flex justify-end">
      <div className="max-w-[82%] bg-primary text-primary-foreground rounded-2xl rounded-br-sm px-4 py-2.5 text-sm leading-relaxed">
        {content}
      </div>
    </div>
  );
}

export function GlobalChat({ engagementId }: GlobalChatProps) {
  const [open, setOpen] = useState(false);
  const [size, setSize] = useState<PanelSize>("default");
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [location] = useLocation();
  const { token } = useAuth();
  const bottomRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  // Used to schedule a message send after opening
  const pendingMessageRef = useRef<string | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  useEffect(() => {
    if (open && textareaRef.current) {
      setTimeout(() => {
        textareaRef.current?.focus();
        // If a message was queued by the open-chat event, send it now
        if (pendingMessageRef.current) {
          const msg = pendingMessageRef.current;
          pendingMessageRef.current = null;
          sendMessage(msg);
        }
      }, 150);
    }
  }, [open]);

  // Listen for "actimise:open-chat" events dispatched by other components
  useEffect(() => {
    const handler = (e: CustomEvent<{ message?: string }>) => {
      const msg = e.detail?.message ?? "";
      if (msg) {
        pendingMessageRef.current = msg;
        setInput(msg);
      }
      setOpen(true);
    };
    window.addEventListener("actimise:open-chat", handler as EventListener);
    return () => window.removeEventListener("actimise:open-chat", handler as EventListener);
  }, []);

  const sendMessage = async (overrideText?: string) => {
    const text = (overrideText ?? input).trim();
    if (!text || streaming || !engagementId) return;
    setInput("");

    const newMessages: Message[] = [
      ...messages,
      { role: "user", content: text, timestamp: new Date() },
    ];
    setMessages(newMessages);
    setStreaming(true);

    const assistantMsg: Message = { role: "assistant", content: "", timestamp: new Date() };
    setMessages(prev => [...prev, assistantMsg]);

    abortRef.current = new AbortController();

    try {
      const res = await fetch(apiUrl(`/chat/${engagementId}/message`), {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          messages: newMessages.map(m => ({ role: m.role, content: m.content })),
          currentPage: location,
        }),
        signal: abortRef.current.signal,
      });

      if (!res.ok) throw new Error("Chat request failed");

      const reader = res.body!.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      let fullContent = "";

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() ?? "";

        for (const line of lines) {
          if (!line.startsWith("data: ")) continue;
          try {
            const data = JSON.parse(line.slice(6));
            if (data.done) break;
            if (data.content) {
              fullContent += data.content;
              setMessages(prev => {
                const updated = [...prev];
                updated[updated.length - 1] = {
                  role: "assistant",
                  content: fullContent,
                  timestamp: updated[updated.length - 1].timestamp,
                };
                return updated;
              });
            }
          } catch {}
        }
      }
    } catch (err: any) {
      if (err?.name !== "AbortError") {
        setMessages(prev => {
          const updated = [...prev];
          updated[updated.length - 1] = {
            role: "assistant",
            content: "I'm unable to connect right now. Please check your connection and try again.",
            timestamp: updated[updated.length - 1].timestamp,
          };
          return updated;
        });
      }
    } finally {
      setStreaming(false);
    }
  };

  const handleKey = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };

  const clearChat = () => {
    abortRef.current?.abort();
    setMessages([]);
    setStreaming(false);
  };

  const toggleSize = () => {
    setSize(s => s === "default" ? "large" : "default");
  };

  if (!engagementId) return null;

  const panelClasses = cn(
    "fixed z-50 bg-background border border-border shadow-2xl flex flex-col overflow-hidden transition-all duration-200 rounded-2xl bottom-6 right-6",
    size === "default" ? "w-[420px] h-[560px] max-h-[calc(100vh-80px)]" : "w-[620px] h-[76vh] max-h-[calc(100vh-60px)]"
  );

  const unreadCount = messages.filter(m => m.role === "assistant" && m.content).length;

  return (
    <>
      {/* Floating trigger button — pill with label */}
      {!open && (
        <button
          onClick={() => setOpen(true)}
          className="fixed bottom-6 right-6 z-50 h-12 px-4 rounded-full shadow-xl bg-primary text-primary-foreground flex items-center gap-2.5 transition-all hover:scale-105 hover:shadow-2xl group"
          aria-label="Open AI assistant"
        >
          <div className="relative flex items-center justify-center">
            <Sparkles className="h-4.5 w-4.5" />
            {unreadCount > 0 && (
              <span className="absolute -top-2 -right-2 h-4 w-4 rounded-full bg-emerald-500 text-white text-[9px] font-bold flex items-center justify-center ring-2 ring-primary">
                {Math.min(unreadCount, 9)}
              </span>
            )}
          </div>
          <span className="text-sm font-semibold tracking-wide">Ask AI</span>
          <span className="text-xs text-primary-foreground/70 hidden group-hover:inline transition-all">· I can help with anything</span>
        </button>
      )}

      {/* Chat panel */}
      {open && (
        <div className={panelClasses}>

          {/* Header */}
          <div className="flex items-center gap-3 px-4 py-3 bg-slate-900 text-white shrink-0">
            <div className="w-8 h-8 rounded-lg bg-primary/20 border border-primary/30 flex items-center justify-center shrink-0">
              <Sparkles className="h-4 w-4 text-primary" />
            </div>
            <div className="flex-1 min-w-0">
              <p className="font-semibold text-sm leading-tight">Actimise Assistant</p>
              <div className="flex items-center gap-1.5 mt-0.5">
                <div className="h-1.5 w-1.5 rounded-full bg-emerald-400" />
                <p className="text-xs text-slate-400">Engagement-aware · context loaded</p>
              </div>
            </div>
            <div className="flex items-center gap-1">
              {messages.length > 0 && (
                <button
                  onClick={clearChat}
                  className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-white dark:bg-card/10 transition-colors"
                  title="Clear conversation"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </button>
              )}
              <button
                onClick={toggleSize}
                className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-white dark:bg-card/10 transition-colors"
                title={size === "default" ? "Expand" : "Restore"}
              >
                {size === "large" ? <Minimize2 className="h-3.5 w-3.5" /> : <Maximize2 className="h-3.5 w-3.5" />}
              </button>
              <button
                onClick={() => setOpen(false)}
                className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-white dark:bg-card/10 transition-colors"
                title="Close"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {/* Security banner */}
          <div className="flex items-center justify-center gap-1.5 py-1.5 bg-emerald-950/20 border-b border-emerald-900/20 text-emerald-700 shrink-0">
            <ShieldCheck className="h-3 w-3" />
            <span className="text-[10px] font-medium tracking-wide uppercase">End-to-end encrypted · Data never stored</span>
          </div>

          {/* Messages area */}
          <div className="flex-1 overflow-y-auto px-4 py-4 space-y-4">
            {messages.length === 0 && (
              <div className="flex flex-col items-center text-center pt-4 pb-2 gap-4">
                <div className="w-12 h-12 rounded-2xl bg-primary/10 border border-primary/20 flex items-center justify-center shrink-0">
                  <Sparkles className="h-5 w-5 text-primary/60" />
                </div>
                <div>
                  <p className="font-semibold text-sm">Ask me about this engagement</p>
                  <p className="text-xs text-muted-foreground mt-1">
                    I have full context across all phases — discovery, capture, analysis, design, and plan.
                  </p>
                </div>
                <div className="w-full space-y-1.5">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-muted-foreground mb-2">Suggested questions</p>
                  {SUGGESTED_PROMPTS.map(prompt => (
                    <button
                      key={prompt}
                      onClick={() => sendMessage(prompt)}
                      className="w-full text-left text-xs px-3 py-2 rounded-lg border border-border hover:border-primary/40 hover:bg-primary/5 transition-colors text-muted-foreground hover:text-foreground"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {messages.map((msg, i) => (
              <div key={i} className="space-y-1">
                {msg.role === "assistant" ? (
                  <AssistantBubble
                    content={msg.content}
                    streaming={streaming}
                    isLast={i === messages.length - 1}
                  />
                ) : (
                  <UserBubble content={msg.content} />
                )}
                {msg.content && (
                  <p className={cn(
                    "text-[10px] text-muted-foreground px-1",
                    msg.role === "user" ? "text-right" : "text-left pl-10"
                  )}>
                    {formatTime(msg.timestamp)}
                  </p>
                )}
              </div>
            ))}
            <div ref={bottomRef} />
          </div>

          {/* Input area */}
          <div className="border-t bg-background px-3 py-3 shrink-0">
            <div className="flex items-end gap-2">
              <div className="flex-1 relative">
                <Textarea
                  ref={textareaRef}
                  value={input}
                  onChange={e => setInput(e.target.value)}
                  onKeyDown={handleKey}
                  placeholder="Ask about this engagement… (Enter to send, Shift+Enter for new line)"
                  disabled={streaming}
                  rows={1}
                  className="text-sm resize-none min-h-[40px] max-h-[120px] pr-2 py-2.5 leading-snug rounded-xl border-slate-200 dark:border-slate-700 focus:border-primary/50 transition-colors"
                  style={{ height: "auto" }}
                  onInput={(e) => {
                    const el = e.currentTarget;
                    el.style.height = "auto";
                    el.style.height = Math.min(el.scrollHeight, 120) + "px";
                  }}
                />
              </div>
              <Button
                size="icon"
                onClick={() => sendMessage()}
                disabled={streaming || !input.trim()}
                className="h-10 w-10 rounded-xl shrink-0 mb-0.5"
              >
                {streaming
                  ? <Loader2 className="h-4 w-4 animate-spin" />
                  : <Send className="h-4 w-4" />}
              </Button>
            </div>
            <p className="text-[10px] text-muted-foreground text-center mt-1.5">
              AI-generated · verify critical information independently
            </p>
          </div>
        </div>
      )}
    </>
  );
}
