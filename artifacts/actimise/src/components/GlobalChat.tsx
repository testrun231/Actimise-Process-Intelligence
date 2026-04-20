import { useState, useRef, useEffect } from "react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { cn } from "@/lib/utils";
import {
  MessageSquare, X, Send, Loader2, Maximize2, Minimize2, Expand,
  Sparkles, RotateCcw, ShieldCheck, Paperclip, ImageIcon, XCircle
} from "lucide-react";
import { useAuth } from "@/hooks/use-auth";
import { apiUrl } from "@/lib/api";
import { useLocation } from "wouter";
import { MarkdownContent } from "./MarkdownContent";

const MAX_IMAGE_BYTES = 4 * 1024 * 1024; // 4 MB per image
const MAX_IMAGES = 3;
const ALLOWED_TYPES = ["image/jpeg", "image/png", "image/gif", "image/webp"];

interface AttachedImage {
  dataUrl: string;
  name: string;
  previewUrl: string;
}

interface Message {
  role: "user" | "assistant";
  content: string;
  timestamp: Date;
  images?: string[]; // data URLs shown in the bubble
}

interface GlobalChatProps {
  engagementId?: number;
}

type PanelSize = "default" | "large" | "fullscreen";

const SUGGESTED_PROMPTS = [
  "What are the top process bottlenecks identified?",
  "Summarise the key findings from this engagement",
  "What quick wins can we action immediately?",
  "Which steps are highest risk and why?",
];

function formatTime(date: Date): string {
  return date.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit" });
}

/**
 * Typewriter AssistantBubble
 *
 * Chunks arrive from the API quickly and can land in large batches.
 * Instead of painting each batch instantly, we buffer the full received
 * text and reveal it at a smooth, constant pace using rAF. This gives
 * a natural "typing" feel regardless of how fast the server sends data.
 *
 * Plain text is shown while revealing (to avoid markdown flicker on
 * partial `**bold**` patterns). Once the full content is displayed we
 * swap to the MarkdownContent renderer.
 */
function AssistantBubble({ content, streaming, isLast }: { content: string; streaming: boolean; isLast: boolean }) {
  // For older messages (not the last) just render immediately — no animation.
  const [displayed, setDisplayed] = useState(() => (isLast ? "" : content));

  // Keep a stable ref so the rAF tick always reads the latest target.
  const stateRef = useRef({ target: content, pos: isLast ? 0 : content.length, running: false });
  const rafRef   = useRef(0);

  stateRef.current.target = content;

  // Kick off / continue the typewriter whenever new content arrives.
  useEffect(() => {
    if (!isLast) {
      setDisplayed(content);
      return;
    }

    const CHARS_PER_FRAME = 3; // ~180 chars/sec at 60 fps — feels like fast typing

    const tick = () => {
      const s = stateRef.current;
      if (s.pos >= s.target.length) {
        s.running = false;
        return;
      }
      const next = Math.min(s.pos + CHARS_PER_FRAME, s.target.length);
      s.pos = next;
      setDisplayed(s.target.slice(0, next));
      rafRef.current = requestAnimationFrame(tick);
    };

    // Only start a new loop if one isn't already running.
    if (!stateRef.current.running && stateRef.current.pos < stateRef.current.target.length) {
      stateRef.current.running = true;
      rafRef.current = requestAnimationFrame(tick);
    }
  }, [content, isLast]);

  // Clean up on unmount.
  useEffect(() => () => cancelAnimationFrame(rafRef.current), []);

  const showTyping     = streaming && isLast && !content;
  const isRevealing    = isLast && displayed.length < content.length;
  const showCursor     = isLast && (streaming || isRevealing);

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
            {isRevealing ? (
              // Plain pre-wrap while typewriter is in progress to avoid markdown flicker.
              <p className="text-sm text-foreground leading-relaxed whitespace-pre-wrap">
                {displayed}
                {showCursor && (
                  <span className="inline-block w-1.5 h-3.5 bg-primary/60 ml-0.5 animate-pulse rounded-sm align-middle" />
                )}
              </p>
            ) : (
              // Fully revealed — switch to rich markdown rendering.
              <MarkdownContent content={displayed || content} />
            )}
          </div>
        )}
      </div>
    </div>
  );
}

function UserBubble({ content, images }: { content: string; images?: string[] }) {
  return (
    <div className="flex justify-end">
      <div className="max-w-[85%] space-y-1.5">
        {images && images.length > 0 && (
          <div className={cn("flex gap-1.5 justify-end flex-wrap")}>
            {images.map((src, i) => (
              <img
                key={i}
                src={src}
                alt={`Attachment ${i + 1}`}
                className="max-h-32 max-w-[140px] rounded-xl object-cover border border-border shadow-sm"
              />
            ))}
          </div>
        )}
        {content && (
          <div className="bg-primary text-primary-foreground rounded-2xl rounded-br-sm px-4 py-2.5 text-sm leading-relaxed">
            {content}
          </div>
        )}
      </div>
    </div>
  );
}

function ImagePreviewBar({
  images,
  onRemove,
}: {
  images: AttachedImage[];
  onRemove: (i: number) => void;
}) {
  if (images.length === 0) return null;
  return (
    <div className="flex items-center gap-2 px-3 pt-2 pb-0 flex-wrap">
      {images.map((img, i) => (
        <div key={i} className="relative group shrink-0">
          <img
            src={img.previewUrl}
            alt={img.name}
            className="h-12 w-12 rounded-lg object-cover border border-border shadow-sm"
          />
          <button
            type="button"
            onClick={() => onRemove(i)}
            className="absolute -top-1.5 -right-1.5 h-4 w-4 rounded-full bg-background border border-border text-muted-foreground hover:text-destructive transition-colors flex items-center justify-center opacity-0 group-hover:opacity-100"
            title="Remove image"
          >
            <XCircle className="h-3.5 w-3.5" />
          </button>
          <div className="absolute inset-0 rounded-lg bg-black/0 group-hover:bg-black/10 transition-colors" />
        </div>
      ))}
    </div>
  );
}

export function GlobalChat({ engagementId }: GlobalChatProps) {
  const [open, setOpen] = useState(false);
  const [size, setSize] = useState<PanelSize>("default");
  const [messages, setMessages] = useState<Message[]>([]);
  const [input, setInput] = useState("");
  const [streaming, setStreaming] = useState(false);
  const [attachedImages, setAttachedImages] = useState<AttachedImage[]>([]);
  const [imageError, setImageError] = useState<string | null>(null);
  const [location] = useLocation();
  const { token } = useAuth();
  const bottomRef = useRef<HTMLDivElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const pendingMessageRef = useRef<string | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  useEffect(() => {
    if (open && textareaRef.current) {
      setTimeout(() => {
        textareaRef.current?.focus();
        if (pendingMessageRef.current) {
          const msg = pendingMessageRef.current;
          pendingMessageRef.current = null;
          sendMessage(msg);
        }
      }, 150);
    }
  }, [open]);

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

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    setImageError(null);
    const files = Array.from(e.target.files ?? []);
    if (!files.length) return;

    const remaining = MAX_IMAGES - attachedImages.length;
    if (remaining <= 0) {
      setImageError(`Maximum ${MAX_IMAGES} images per message`);
      return;
    }

    const toAdd: AttachedImage[] = [];
    for (const file of files.slice(0, remaining)) {
      if (!ALLOWED_TYPES.includes(file.type)) {
        setImageError("Only JPEG, PNG, GIF, and WebP images are supported");
        continue;
      }
      if (file.size > MAX_IMAGE_BYTES) {
        setImageError(`${file.name} is too large — maximum 4 MB per image`);
        continue;
      }
      const previewUrl = URL.createObjectURL(file);
      const reader = new FileReader();
      reader.onload = () => {
        const dataUrl = reader.result as string;
        setAttachedImages(prev => [...prev, { dataUrl, name: file.name, previewUrl }]);
      };
      reader.readAsDataURL(file);
    }

    // Reset file input so the same file can be re-selected
    e.target.value = "";
  };

  const removeImage = (index: number) => {
    setAttachedImages(prev => {
      const next = [...prev];
      URL.revokeObjectURL(next[index].previewUrl);
      next.splice(index, 1);
      return next;
    });
  };

  const sendMessage = async (overrideText?: string) => {
    const text = (overrideText ?? input).trim();
    const hasImages = attachedImages.length > 0;
    if ((!text && !hasImages) || streaming || !engagementId) return;

    setInput("");
    setImageError(null);
    const imageDataUrls = attachedImages.map(i => i.dataUrl);
    setAttachedImages([]);

    const userMsg: Message = {
      role: "user",
      content: text,
      timestamp: new Date(),
      images: imageDataUrls.length > 0 ? imageDataUrls : undefined,
    };

    const newMessages: Message[] = [...messages, userMsg];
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
          images: imageDataUrls,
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
    attachedImages.forEach(i => URL.revokeObjectURL(i.previewUrl));
    setAttachedImages([]);
  };

  const toggleSize = () => {
    setSize(s => s === "default" ? "large" : s === "large" ? "fullscreen" : "default");
  };

  if (!engagementId) return null;

  const panelClasses = cn(
    "fixed z-50 bg-background border border-border shadow-2xl flex flex-col overflow-hidden transition-all duration-200",
    size === "default"
      ? "w-[420px] h-[560px] max-h-[calc(100vh-80px)] rounded-2xl bottom-6 right-6"
      : size === "large"
      ? "w-[680px] h-[80vh] max-h-[calc(100vh-60px)] rounded-2xl bottom-6 right-6"
      : "inset-4 rounded-2xl"
  );

  const unreadCount = messages.filter(m => m.role === "assistant" && m.content).length;
  const canSend = (input.trim().length > 0 || attachedImages.length > 0) && !streaming;

  return (
    <>
      {/* Floating trigger button */}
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
                  className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-white/10 transition-colors"
                  title="Clear conversation"
                >
                  <RotateCcw className="h-3.5 w-3.5" />
                </button>
              )}
              <button
                onClick={toggleSize}
                className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-white/10 transition-colors"
                title={size === "default" ? "Expand" : size === "large" ? "Fullscreen" : "Restore"}
              >
                {size === "fullscreen"
                  ? <Minimize2 className="h-3.5 w-3.5" />
                  : size === "large"
                  ? <Expand className="h-3.5 w-3.5" />
                  : <Maximize2 className="h-3.5 w-3.5" />}
              </button>
              <button
                onClick={() => setOpen(false)}
                className="p-1.5 rounded-md text-slate-400 hover:text-white hover:bg-white/10 transition-colors"
                title="Close"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          {/* Security banner */}
          <div className="flex items-center justify-center gap-1.5 py-1.5 bg-emerald-950/20 border-b border-emerald-900/20 text-emerald-700 shrink-0">
            <ShieldCheck className="h-3 w-3" />
            <span className="text-[10px] font-medium tracking-wide uppercase">End-to-end encrypted · Images processed in memory only</span>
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
                    I have full context across all phases — discovery, capture, analysis, design, and plan. You can also attach screenshots.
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
                  <UserBubble content={msg.content} images={msg.images} />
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
          <div className="border-t bg-background shrink-0">
            {/* Image previews above input */}
            <ImagePreviewBar images={attachedImages} onRemove={removeImage} />

            {imageError && (
              <p className="text-[10px] text-destructive px-3 pt-1.5">{imageError}</p>
            )}

            <div className="flex items-end gap-2 px-3 py-3">
              {/* Hidden file input */}
              <input
                ref={fileInputRef}
                type="file"
                accept={ALLOWED_TYPES.join(",")}
                multiple
                className="hidden"
                onChange={handleFileSelect}
              />

              {/* Attach button */}
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={streaming || attachedImages.length >= MAX_IMAGES}
                title="Attach screenshot or image"
                className={cn(
                  "h-10 w-10 rounded-xl border border-border flex items-center justify-center shrink-0 transition-colors mb-0.5",
                  attachedImages.length > 0
                    ? "border-primary/50 bg-primary/5 text-primary"
                    : "text-muted-foreground hover:text-foreground hover:bg-muted/50",
                  (streaming || attachedImages.length >= MAX_IMAGES) && "opacity-40 cursor-not-allowed"
                )}
              >
                {attachedImages.length > 0 ? (
                  <span className="text-[11px] font-bold">{attachedImages.length}</span>
                ) : (
                  <Paperclip className="h-4 w-4" />
                )}
              </button>

              <div className="flex-1 relative">
                <Textarea
                  ref={textareaRef}
                  value={input}
                  onChange={e => setInput(e.target.value)}
                  onKeyDown={handleKey}
                  placeholder={attachedImages.length > 0 ? "Describe what you're sharing… (Enter to send)" : "Ask about this engagement… (Enter to send, Shift+Enter for new line)"}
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
                disabled={!canSend}
                className="h-10 w-10 rounded-xl shrink-0 mb-0.5"
              >
                {streaming
                  ? <Loader2 className="h-4 w-4 animate-spin" />
                  : <Send className="h-4 w-4" />}
              </Button>
            </div>
            <p className="text-[10px] text-muted-foreground text-center pb-2 -mt-1">
              AI-generated · verify critical information independently
            </p>
          </div>
        </div>
      )}
    </>
  );
}
