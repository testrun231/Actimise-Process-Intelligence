import { useGetEngagement } from "@workspace/api-client-react";
import { ConsoleLayout } from "@/components/ConsoleLayout";
import { PhaseNav } from "@/components/PhaseNav";
import { GlobalChat } from "@/components/GlobalChat";
import { Skeleton } from "@/components/ui/skeleton";
import { useLocation } from "wouter";
import { Button } from "@/components/ui/button";
import { ChevronLeft, Users } from "lucide-react";

interface EngagementLayoutProps {
  engagementId: number;
  phaseName: string;
  phaseKey: string;
  children: React.ReactNode;
}

export function EngagementLayout({ engagementId, phaseName, phaseKey, children }: EngagementLayoutProps) {
  const [, setLocation] = useLocation();
  const { data: engagement, isLoading } = useGetEngagement(engagementId);

  return (
    <ConsoleLayout title={isLoading ? "Loading..." : (engagement as any)?.title}>
      <div className="space-y-4">
        <div className="flex items-center gap-3">
          <Button variant="ghost" size="sm" onClick={() => setLocation("/console/engagements")}>
            <ChevronLeft className="h-4 w-4" />
          </Button>
          <div className="flex-1 min-w-0">
            {isLoading ? (
              <Skeleton className="h-5 w-48" />
            ) : (
              <>
                <h2 className="font-semibold truncate">{(engagement as any)?.title}</h2>
                <p className="text-xs text-muted-foreground">{(engagement as any)?.organisationName}</p>
              </>
            )}
          </div>
          <Button
            variant="ghost" size="sm"
            className="gap-1.5 text-muted-foreground hover:text-foreground shrink-0"
            onClick={() => setLocation(`/console/engagement/${engagementId}/team`)}
            title="Manage team & roles"
          >
            <Users className="h-4 w-4" />
            <span className="hidden sm:inline text-xs">Team</span>
          </Button>
        </div>

        {!isLoading && engagement && (
          <PhaseNav
            engagementId={engagementId}
            currentPhase={(engagement as any).currentPhase}
            activePath={phaseKey}
          />
        )}

        <div>
          <h1 className="text-xl font-bold mb-4">{phaseName}</h1>
          {children}
        </div>
      </div>

      <GlobalChat engagementId={engagementId} />
    </ConsoleLayout>
  );
}
