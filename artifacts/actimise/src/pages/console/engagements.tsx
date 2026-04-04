import { useState } from "react";
import { useLocation } from "wouter";
import { useGetEngagements, useGetOrganisations } from "@workspace/api-client-react";
import { ConsoleLayout } from "@/components/ConsoleLayout";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { Plus, Search, Briefcase } from "lucide-react";
import { cn } from "@/lib/utils";

const PHASE_NAMES = ["", "Discovery", "Capture", "Diagnose", "Design", "Plan", "Enable", "Implement", "Measure"];
const STATUS_COLORS: Record<string, string> = {
  active: "bg-green-100 text-green-800",
  complete: "bg-blue-100 text-blue-800",
  paused: "bg-amber-100 text-amber-800",
};

export default function EngagementsPage() {
  const [, setLocation] = useLocation();
  const [search, setSearch] = useState("");
  const { data: engagements, isLoading } = useGetEngagements();

  const filtered = (engagements as any[] | undefined)?.filter(e =>
    e.title.toLowerCase().includes(search.toLowerCase()) ||
    (e.organisationName ?? "").toLowerCase().includes(search.toLowerCase())
  ) ?? [];

  return (
    <ConsoleLayout title="Engagements">
      <div className="space-y-6">
        <div className="flex items-center justify-between">
          <h1 className="text-2xl font-bold">Engagements</h1>
          <Button onClick={() => setLocation("/console/engagements/new")}>
            <Plus className="h-4 w-4 mr-2" /> New Engagement
          </Button>
        </div>

        <div className="relative">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
          <Input
            placeholder="Search engagements..."
            className="pl-9"
            value={search}
            onChange={e => setSearch(e.target.value)}
          />
        </div>

        {isLoading ? (
          <div className="space-y-3">{[1, 2, 3, 4].map(i => <Skeleton key={i} className="h-20 w-full" />)}</div>
        ) : filtered.length === 0 ? (
          <div className="text-center py-16 text-muted-foreground">
            <Briefcase className="h-10 w-10 mx-auto mb-3 opacity-40" />
            <p className="font-medium">{search ? "No matching engagements" : "No engagements yet"}</p>
            {!search && (
              <Button className="mt-4" onClick={() => setLocation("/console/engagements/new")}>
                <Plus className="h-4 w-4 mr-2" /> Create First Engagement
              </Button>
            )}
          </div>
        ) : (
          <div className="grid gap-3">
            {filtered.map((eng: any) => (
              <Card
                key={eng.id}
                className="cursor-pointer hover:shadow-md transition-shadow"
                onClick={() => setLocation(`/console/engagement/${eng.id}/discovery`)}
              >
                <CardContent className="p-4">
                  <div className="flex items-center justify-between">
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 mb-1">
                        <h3 className="font-semibold truncate">{eng.title}</h3>
                        <span className={cn("text-xs px-2 py-0.5 rounded-full font-medium flex-shrink-0", STATUS_COLORS[eng.status] ?? "bg-gray-100 text-gray-800")}>
                          {eng.status}
                        </span>
                      </div>
                      <div className="flex items-center gap-3 text-sm text-muted-foreground">
                        <span>{eng.organisationName}</span>
                        {eng.description && <span className="truncate">· {eng.description}</span>}
                      </div>
                    </div>
                    <div className="ml-4 flex items-center gap-3">
                      <div className="text-right hidden sm:block">
                        <p className="text-xs text-muted-foreground">Current Phase</p>
                        <p className="text-sm font-medium">{PHASE_NAMES[eng.currentPhase] ?? `Phase ${eng.currentPhase}`}</p>
                      </div>
                      <div className="h-10 w-10 rounded-full bg-primary/10 flex items-center justify-center text-primary font-bold">
                        {eng.currentPhase}
                      </div>
                    </div>
                  </div>
                </CardContent>
              </Card>
            ))}
          </div>
        )}
      </div>
    </ConsoleLayout>
  );
}
