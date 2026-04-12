import { useState, useRef, useEffect } from "react";
import { PortalEngagementLayout } from "@/components/PortalEngagementLayout";
import { MarkdownContent } from "@/components/MarkdownContent";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { useToast } from "@/hooks/use-toast";
import { useAuth } from "@/hooks/use-auth";
import { apiFetch } from "@/lib/api";
import {
  Send, Paperclip, X, Bot, User, Lightbulb, Zap,
  ShieldCheck, HelpCircle, ImageIcon, Loader2
} from "lucide-react";
import { cn } from "@/lib/utils";

interface Props { params: { engId: string } }

interface Message {
  id: string;
  role: "user" | "assistant";
  content: string;
  imageUrl?: string;
}

const STARTER_PROMPTS = [
  "How do I safely back up my data before making process changes?",
  "What should I do first to implement the Quick Win items?",
  "How do I train my team on the new procedures?",
  "What are the biggest risks I should watch out for?",
  "How do I measure whether the changes are working?",
  "Can you walk me through how to set up automation for the manual steps?",
];

export default function PortalAssistPage({ params }: Props) {
  const engId = parseInt(params.engId, 10);
  const { token } = useAuth();
  const { toast } = useToast();
  const bottomRef = useRef<HTMLDivElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const [messages, setMessages] = useState<Message[]>([
    {
      id: "welcome",
      role: "assistant",
      content: `## Welcome to your Actimise Implementation Assistant\n\nI'm here to help you implement the changes from your process improvement programme confidently and safely.\n\nYou can ask me anything, including:\n- **How to get started** with specific improvement tasks\n- **Step-by-step guidance** for implementing recommendations\n- **Safety checks** and backup steps before making changes\n- **Training your team** on new procedures\n- **Understanding any technical concepts** in plain English\n\nYou can also **upload a screenshot** of your system or process and I'll give you specific advice based on what I can see.\n\nWhat would you like help with?`,
    },
  ]);
  const [input, setInput] = useState("");
  const [sending, setSending] = useState(false);
  const [image, setImage] = useState<{ base64: string; mimeType: string; preview: string } | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages]);

  const handleImageSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (file.size > 10 * 1024 * 1024) {
      toast({ title: "File too large", description: "Please upload an image under 10MB.", variant: "destructive" });
      return;
    }
    const reader = new FileReader();
    reader.onload = (ev) => {
      const result = ev.target?.result as string;
      const base64 = result.split(",")[1];
      setImage({ base64, mimeType: file.type, preview: result });
    };
    reader.readAsDataURL(file);
    e.target.value = "";
  };

  const sendMessage = async (text?: string) => {
    const messageText = (text ?? input).trim();
    if (!messageText && !image) return;

    const userMsg: Message = {
      id: Date.now().toString(),
      role: "user",
      content: messageText || "(Image uploaded)",
      imageUrl: image?.preview,
    };

    const history = messages
      .filter(m => m.id !== "welcome")
      .map(m => ({ role: m.role, content: m.content }));

    setMessages(prev => [...prev, userMsg]);
    setInput("");
    setImage(null);
    setSending(true);

    try {
      const body: Record<string, unknown> = {
        message: messageText || "Please analyse this image and give me implementation guidance.",
        history,
      };
      if (image) {
        body.imageBase64 = image.base64;
        body.imageMimeType = image.mimeType;
      }

      const data = await apiFetch<{ reply: string }>(`/assist/${engId}`, token, {
        method: "POST",
        body: JSON.stringify(body),
      });

      const assistantMsg: Message = {
        id: (Date.now() + 1).toString(),
        role: "assistant",
        content: data.reply,
      };
      setMessages(prev => [...prev, assistantMsg]);
    } catch (err: any) {
      toast({ title: "Failed to get response", description: err.message, variant: "destructive" });
      setMessages(prev => prev.filter(m => m.id !== userMsg.id));
    } finally {
      setSending(false);
    }
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  };

  return (
    <PortalEngagementLayout engagementId={engId} phaseKey="assist">
      <div className="flex flex-col h-[calc(100vh-5rem)]">
        {/* Header */}
        <div className="flex items-start gap-3 mb-4 shrink-0">
          <div className="h-10 w-10 rounded-xl bg-primary/10 flex items-center justify-center shrink-0">
            <Bot className="h-5 w-5 text-primary" />
          </div>
          <div>
            <h1 className="text-xl font-bold">Actimise Implementation Assistant</h1>
            <p className="text-sm text-muted-foreground">
              Ask anything about implementing your process changes — with best practices, safety checks, and step-by-step guidance.
            </p>
          </div>
        </div>

        {/* Safety notice */}
        <div className="flex items-start gap-2 bg-amber-50 dark:bg-amber-500/10 border border-amber-200 dark:border-amber-500/30 rounded-lg px-3 py-2.5 mb-4 shrink-0">
          <ShieldCheck className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
          <p className="text-xs text-amber-800 dark:text-amber-300">
            <span className="font-semibold">Safety first:</span> Always back up your data before making system changes. Test changes in a non-production environment first where possible. Your Actimise assistant will remind you of important precautions throughout.
          </p>
        </div>

        {/* Messages area */}
        <div className="flex-1 overflow-y-auto space-y-4 pr-1 min-h-0">
          {messages.map((msg) => (
            <div key={msg.id} className={cn("flex gap-3", msg.role === "user" && "flex-row-reverse")}>
              {/* Avatar */}
              <div className={cn(
                "h-8 w-8 rounded-full flex items-center justify-center shrink-0 mt-0.5",
                msg.role === "assistant" ? "bg-primary/10" : "bg-slate-100 dark:bg-muted/50"
              )}>
                {msg.role === "assistant"
                  ? <Bot className="h-4 w-4 text-primary" />
                  : <User className="h-4 w-4 text-slate-600" />}
              </div>

              {/* Bubble */}
              <div className={cn(
                "max-w-[85%] rounded-2xl px-4 py-3 shadow-sm",
                msg.role === "assistant"
                  ? "bg-white dark:bg-card border border-slate-200 dark:border-slate-700 rounded-tl-sm"
                  : "bg-primary text-primary-foreground rounded-tr-sm"
              )}>
                {msg.imageUrl && (
                  <img
                    src={msg.imageUrl}
                    alt="Uploaded screenshot"
                    className="rounded-lg max-h-48 w-auto mb-2 border"
                  />
                )}
                {msg.role === "assistant"
                  ? <MarkdownContent content={msg.content} />
                  : <p className="text-sm whitespace-pre-wrap">{msg.content}</p>}
              </div>
            </div>
          ))}

          {sending && (
            <div className="flex gap-3">
              <div className="h-8 w-8 rounded-full bg-primary/10 flex items-center justify-center shrink-0">
                <Bot className="h-4 w-4 text-primary" />
              </div>
              <div className="bg-white dark:bg-card border border-slate-200 dark:border-slate-700 rounded-2xl rounded-tl-sm px-4 py-3 shadow-sm">
                <div className="flex items-center gap-2 text-muted-foreground">
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span className="text-sm">Thinking...</span>
                </div>
              </div>
            </div>
          )}

          <div ref={bottomRef} />
        </div>

        {/* Starter prompts - only show when few messages */}
        {messages.length <= 1 && (
          <div className="py-3 shrink-0">
            <p className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2 flex items-center gap-1.5">
              <Lightbulb className="h-3 w-3" /> Suggested questions
            </p>
            <div className="flex flex-wrap gap-1.5">
              {STARTER_PROMPTS.map((prompt, i) => (
                <button
                  key={i}
                  onClick={() => sendMessage(prompt)}
                  disabled={sending}
                  className="text-xs px-3 py-1.5 rounded-full border border-slate-200 dark:border-slate-700 bg-white dark:bg-card hover:bg-slate-50 dark:hover:bg-muted/30 dark:bg-muted/30 hover:border-primary/40 transition-colors text-slate-700 dark:text-slate-300 text-left"
                >
                  {prompt}
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Image preview */}
        {image && (
          <div className="flex items-center gap-2 p-2 bg-blue-50 dark:bg-blue-500/10 border border-blue-200 dark:border-blue-500/30 rounded-lg mb-2 shrink-0">
            <img src={image.preview} alt="Preview" className="h-12 w-12 rounded object-cover border" />
            <div className="flex-1 min-w-0">
              <p className="text-xs font-medium text-blue-800 dark:text-blue-300">Image attached</p>
              <p className="text-xs text-blue-600">Will be analysed with your message</p>
            </div>
            <button onClick={() => setImage(null)} className="text-blue-600 hover:text-blue-800 dark:text-blue-300">
              <X className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Input area */}
        <div className="border rounded-xl bg-white dark:bg-card shadow-sm shrink-0 mt-2">
          <Textarea
            ref={textareaRef}
            value={input}
            onChange={e => setInput(e.target.value)}
            onKeyDown={handleKeyDown}
            placeholder="Ask about implementing your process changes... (Enter to send, Shift+Enter for new line)"
            className="border-0 resize-none focus-visible:ring-0 rounded-xl text-sm min-h-[60px] max-h-[140px]"
            disabled={sending}
          />
          <div className="flex items-center justify-between px-3 pb-2 pt-1">
            <div className="flex items-center gap-2">
              <button
                onClick={() => fileRef.current?.click()}
                disabled={sending}
                className="flex items-center gap-1.5 text-xs text-muted-foreground hover:text-foreground transition-colors px-2 py-1 rounded-md hover:bg-slate-100 dark:hover:bg-muted/50 dark:bg-muted/50"
              >
                <Paperclip className="h-3.5 w-3.5" />
                <span>Attach screenshot</span>
              </button>
              <input
                ref={fileRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={handleImageSelect}
              />
            </div>
            <Button
              size="sm"
              onClick={() => sendMessage()}
              disabled={sending || (!input.trim() && !image)}
            >
              {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
              <span className="ml-1.5 hidden sm:inline">{sending ? "Sending..." : "Send"}</span>
            </Button>
          </div>
        </div>
      </div>
    </PortalEngagementLayout>
  );
}
