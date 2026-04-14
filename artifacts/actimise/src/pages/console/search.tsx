import { useState, useRef } from "react";
import { useLocation } from "wouter";
import { useAuth } from "@/hooks/use-auth";
import { apiFetch } from "@/lib/api";
import { ConsoleLayout } from "@/components/ConsoleLayout";
import { Input } from "@/components/ui/input";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Loader2, Search, Building2, GitMerge, Lightbulb, List, AlertCircle } from "lucide-react";
import { useToast } from "@/hooks/use-toast";

interface SearchResult {
  id: number;
  engagementId: number;
  engagementTitle: string;
  orgName: string | null;
  type: string;
  title: string;
  excerpt: string | null;
}

const TYPE_ICON: Record<string, React.ReactNode> = {
  engagement: <Building2 className="h-4 w-4 text-blue-500" />,
  "root-cause": <AlertCircle className="h-4 w-4 text-red-500" />,
  recommendation: <Lightbulb className="h-4 w-4 text-amber-500" />,
  step: <List className="h-4 w-4 text-green-500" />,
};

const TYPE_PATH: Record<string, (r: SearchResult) => string> = {
  engagement: (r: SearchResult) => `/console/engagement/${r.engagementId}/discovery`,
  "root-cause": (r: SearchResult) => `/console/engagement/${r.engagementId}/analysis`,
  recommendation: (r: SearchResult) => `/console/engagement/${r.engagementId}/design`,
  step: (r: SearchResult) => `/console/engagement/${r.engagementId}/capture`,
};

function getPath(r: SearchResult): string {
  if (r.type === "engagement") return `/console/engagement/${r.id}/discovery`;
  if (r.type === "root-cause") return `/console/engagement/${r.engagementId}/analysis`;
  if (r.type === "recommendation") return `/console/engagement/${r.engagementId}/design`;
  return `/console/engagement/${r.engagementId}/capture`;
}

function groupBy(results: SearchResult[]): Record<string, SearchResult[]> {
  const groups: Record<string, SearchResult[]> = {};
  for (const r of results) {
    if (!groups[r.type]) groups[r.type] = [];
    groups[r.type].push(r);
  }
  return groups;
}

const GROUP_LABELS: Record<string, string> = {
  engagement: "Engagements",
  "root-cause": "Root Causes",
  recommendation: "Recommendations",
  step: "Process Steps",
};

export default function SearchPage() {
  const { token } = useAuth();
  const [, setLocation] = useLocation();
  const { toast } = useToast();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<SearchResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [searched, setSearched] = useState(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const search = async (q: string) => {
    if (q.length < 2) { setResults([]); setSearched(false); return; }
    setLoading(true);
    try {
      const res = await apiFetch<SearchResult[]>(`/search?q=${encodeURIComponent(q)}&type=all`, token);
      setResults(res);
      setSearched(true);
    } catch (err: any) {
      toast({ title: "Search failed", description: err.message, variant: "destructive" });
    } finally {
      setLoading(false);
    }
  };

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const q = e.target.value;
    setQuery(q);
    if (debounceRef.current) clearTimeout(debounceRef.current);
    debounceRef.current = setTimeout(() => search(q), 300);
  };

  const groups = groupBy(results);

  return (
    <ConsoleLayout title="Search">
      <div className="max-w-2xl mx-auto space-y-6">
        <div>
          <h1 className="text-2xl font-bold mb-1">Search</h1>
          <p className="text-muted-foreground text-sm">Search across engagements, root causes, recommendations and process steps.</p>
        </div>

        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            autoFocus
            value={query}
            onChange={handleChange}
            placeholder="Search anything..."
            className="pl-9 text-sm"
          />
          {loading && <Loader2 className="absolute right-3 top-1/2 -translate-y-1/2 h-4 w-4 animate-spin text-muted-foreground" />}
        </div>

        {searched && results.length === 0 && (
          <Card>
            <CardContent className="py-12 text-center text-muted-foreground">
              <Search className="h-10 w-10 mx-auto mb-3 opacity-20" />
              <p className="font-medium">No results found for "{query}"</p>
              <p className="text-sm mt-1">Try a different search term.</p>
            </CardContent>
          </Card>
        )}

        {Object.entries(groups).map(([type, items]) => (
          <div key={type}>
            <h2 className="text-xs font-semibold text-muted-foreground uppercase tracking-wider mb-2">{GROUP_LABELS[type] ?? type}</h2>
            <div className="space-y-1">
              {items.map(r => (
                <button
                  key={`${r.type}-${r.id}`}
                  onClick={() => setLocation(getPath(r))}
                  className="w-full flex items-start gap-3 p-3 rounded-lg hover:bg-muted text-left transition-colors border border-transparent hover:border-border"
                >
                  <div className="shrink-0 mt-0.5">{TYPE_ICON[r.type]}</div>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-medium truncate">{r.title}</p>
                    <p className="text-xs text-muted-foreground truncate">
                      {r.engagementTitle}{r.orgName ? ` · ${r.orgName}` : ""}
                    </p>
                    {r.excerpt && <p className="text-xs text-muted-foreground mt-0.5 line-clamp-1">{r.excerpt}</p>}
                  </div>
                </button>
              ))}
            </div>
          </div>
        ))}
      </div>
    </ConsoleLayout>
  );
}
