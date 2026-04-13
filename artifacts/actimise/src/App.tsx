import { lazy, Suspense } from "react";
import { Switch, Route, Router as WouterRouter, Redirect } from "wouter";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import { AuthProvider } from "@/hooks/use-auth";
import { ProtectedRoute } from "@/components/ProtectedRoute";
import { SetupGuard } from "@/components/SetupGuard";
import { BrandProvider } from "@/contexts/BrandContext";
import { GenerationProvider } from "@/context/generation";

// Auth pages loaded eagerly — shown before JS chunks can lazy-load
import ConsoleLogin from "@/pages/console/login";
import PortalLogin from "@/pages/portal/login";
import AcceptInvitePage from "@/pages/portal/accept-invite";

// All other pages are lazy-loaded so the initial bundle stays small
const NotFound = lazy(() => import("@/pages/not-found"));

// Console
const ConsoleDashboard = lazy(() => import("@/pages/console/dashboard"));
const EngagementsPage = lazy(() => import("@/pages/console/engagements"));
const NewEngagementPage = lazy(() => import("@/pages/console/new-engagement"));
const OrganisationsPage = lazy(() => import("@/pages/console/organisations"));
const UsersPage = lazy(() => import("@/pages/console/users"));
const SettingsPage = lazy(() => import("@/pages/console/settings"));
const IssuesPage = lazy(() => import("@/pages/console/issues"));
const DisclaimersPage = lazy(() => import("@/pages/console/disclaimers"));
const EvalPage = lazy(() => import("@/pages/console/eval"));
const TeamPage = lazy(() => import("@/pages/console/team"));
const DemoPage = lazy(() => import("@/pages/console/demo"));
const TimePage = lazy(() => import("@/pages/console/time"));
const ProposalPage = lazy(() => import("@/pages/console/proposal"));
const SearchPage = lazy(() => import("@/pages/console/search"));
const TeamCapacityPage = lazy(() => import("@/pages/console/team-capacity"));

// Console phase pages (heaviest — each may be 2000–5000 lines compiled)
const DiscoveryPage = lazy(() => import("@/pages/console/phases/discovery"));
const CapturePage = lazy(() => import("@/pages/console/phases/capture"));
const AnalysisPage = lazy(() => import("@/pages/console/phases/analysis"));
const DesignPage = lazy(() => import("@/pages/console/phases/design"));
const PlanPage = lazy(() => import("@/pages/console/phases/plan"));
const EnablePage = lazy(() => import("@/pages/console/phases/enable"));
const ImplementPage = lazy(() => import("@/pages/console/phases/implement"));
const MeasurePage = lazy(() => import("@/pages/console/phases/measure"));

// Portal
const PortalDashboard = lazy(() => import("@/pages/portal/dashboard"));
const PortalWelcomePage = lazy(() => import("@/pages/portal/welcome"));
const RequestAccessPage = lazy(() => import("@/pages/request-access"));

// Portal phase pages
const PortalDiscoveryPage = lazy(() => import("@/pages/portal/engagement/discovery"));
const PortalCapturePage = lazy(() => import("@/pages/portal/engagement/capture"));
const PortalAnalysisPage = lazy(() => import("@/pages/portal/engagement/analysis"));
const PortalDesignPage = lazy(() => import("@/pages/portal/engagement/design"));
const PortalPlanPage = lazy(() => import("@/pages/portal/engagement/plan"));
const PortalEnablePage = lazy(() => import("@/pages/portal/engagement/enable"));
const PortalImplementPage = lazy(() => import("@/pages/portal/engagement/implement"));
const PortalMeasurePage = lazy(() => import("@/pages/portal/engagement/measure"));
const PortalReportPage = lazy(() => import("@/pages/portal/engagement/report"));
const PortalAssistPage = lazy(() => import("@/pages/portal/engagement/assist"));
const PortalAutomatePage = lazy(() => import("@/pages/portal/engagement/automate"));
const PortalCIPage = lazy(() => import("@/pages/portal/engagement/ci"));

// Other pages
const BlueprintViewPage = lazy(() => import("@/pages/BlueprintView"));
const GuidePage = lazy(() => import("@/pages/guide"));
const StartPage = lazy(() => import("@/pages/start"));
const ShowcasePage = lazy(() => import("@/pages/Showcase"));

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: 1, staleTime: 30000 },
  },
});

function Home() {
  return <Redirect to="/portal/login" />;
}

// Minimal spinner shown while a lazy chunk is loading.
// Kept deliberately plain to avoid layout flash.
function PageLoader() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-slate-50 dark:bg-background">
      <div className="w-6 h-6 border-2 border-slate-300 border-t-slate-700 rounded-full animate-spin" />
    </div>
  );
}

const CONSULTANT_ROLES = ["actimise_admin", "actimise_consultant"];
const CLIENT_ROLES = ["client_owner", "client_viewer", "client"];

function Router() {
  return (
    <Suspense fallback={<PageLoader />}>
      <Switch>
        <Route path="/" component={Home} />

        {/* Auth — eagerly loaded, never lazy */}
        <Route path="/console/login" component={ConsoleLogin} />
        <Route path="/portal/login" component={PortalLogin} />
        <Route path="/portal/accept-invite" component={AcceptInvitePage} />
        <Route path="/request-access" component={RequestAccessPage as any} />
        <Route path="/guide" component={GuidePage as any} />
        <Route path="/start" component={StartPage as any} />
        <Route path="/showcase" component={ShowcasePage as any} />

        {/* Console */}
        <ProtectedRoute path="/console" component={ConsoleDashboard as any} allowedRoles={CONSULTANT_ROLES} />
        <ProtectedRoute path="/console/engagements" component={EngagementsPage as any} allowedRoles={CONSULTANT_ROLES} />
        <ProtectedRoute path="/console/engagements/new" component={NewEngagementPage as any} allowedRoles={CONSULTANT_ROLES} />
        <ProtectedRoute path="/console/organisations" component={OrganisationsPage as any} allowedRoles={CONSULTANT_ROLES} />
        <ProtectedRoute path="/console/users" component={UsersPage as any} allowedRoles={CONSULTANT_ROLES} />
        <ProtectedRoute path="/console/settings" component={SettingsPage as any} allowedRoles={CONSULTANT_ROLES} />
        <ProtectedRoute path="/console/issues" component={IssuesPage as any} allowedRoles={CONSULTANT_ROLES} />
        <ProtectedRoute path="/console/disclaimers" component={DisclaimersPage as any} allowedRoles={CONSULTANT_ROLES} />
        <ProtectedRoute path="/console/eval" component={EvalPage as any} allowedRoles={CONSULTANT_ROLES} />
        <ProtectedRoute path="/console/engagement/:engId/team" component={TeamPage as any} allowedRoles={CONSULTANT_ROLES} />
        <ProtectedRoute path="/console/engagement/:engId/time" component={TimePage as any} allowedRoles={CONSULTANT_ROLES} />
        <ProtectedRoute path="/console/engagement/:engId/proposal" component={ProposalPage as any} allowedRoles={CONSULTANT_ROLES} />
        <ProtectedRoute path="/console/search" component={SearchPage as any} allowedRoles={CONSULTANT_ROLES} />
        <ProtectedRoute path="/console/team-capacity" component={TeamCapacityPage as any} allowedRoles={CONSULTANT_ROLES} />
        <ProtectedRoute path="/console/demo" component={DemoPage as any} allowedRoles={["actimise_admin"]} />

        {/* Console phase routes */}
        <ProtectedRoute path="/console/engagement/:engId/discovery" component={DiscoveryPage as any} allowedRoles={CONSULTANT_ROLES} />
        <ProtectedRoute path="/console/engagement/:engId/capture" component={CapturePage as any} allowedRoles={CONSULTANT_ROLES} />
        <ProtectedRoute path="/console/engagement/:engId/analysis" component={AnalysisPage as any} allowedRoles={CONSULTANT_ROLES} />
        <ProtectedRoute path="/console/engagement/:engId/design" component={DesignPage as any} allowedRoles={CONSULTANT_ROLES} />
        <ProtectedRoute path="/console/engagement/:engId/plan" component={PlanPage as any} allowedRoles={CONSULTANT_ROLES} />
        <ProtectedRoute path="/console/engagement/:engId/enable" component={EnablePage as any} allowedRoles={CONSULTANT_ROLES} />
        <ProtectedRoute path="/console/engagement/:engId/implement" component={ImplementPage as any} allowedRoles={CONSULTANT_ROLES} />
        <ProtectedRoute path="/console/engagement/:engId/measure" component={MeasurePage as any} allowedRoles={CONSULTANT_ROLES} />

        {/* Portal */}
        <ProtectedRoute path="/portal/welcome" component={PortalWelcomePage as any} allowedRoles={CLIENT_ROLES} />
        <ProtectedRoute path="/portal" component={PortalDashboard as any} allowedRoles={CLIENT_ROLES} />

        {/* Portal phase routes */}
        <ProtectedRoute path="/portal/engagement/:engId/discovery" component={PortalDiscoveryPage as any} allowedRoles={CLIENT_ROLES} />
        <ProtectedRoute path="/portal/engagement/:engId/capture" component={PortalCapturePage as any} allowedRoles={CLIENT_ROLES} />
        <ProtectedRoute path="/portal/engagement/:engId/analysis" component={PortalAnalysisPage as any} allowedRoles={CLIENT_ROLES} />
        <ProtectedRoute path="/portal/engagement/:engId/design" component={PortalDesignPage as any} allowedRoles={CLIENT_ROLES} />
        <ProtectedRoute path="/portal/engagement/:engId/report" component={PortalReportPage as any} allowedRoles={CLIENT_ROLES} />
        <ProtectedRoute path="/portal/engagement/:engId/plan" component={PortalPlanPage as any} allowedRoles={CLIENT_ROLES} />
        <ProtectedRoute path="/portal/engagement/:engId/enable" component={PortalEnablePage as any} allowedRoles={CLIENT_ROLES} />
        <ProtectedRoute path="/portal/engagement/:engId/implement" component={PortalImplementPage as any} allowedRoles={CLIENT_ROLES} />
        <ProtectedRoute path="/portal/engagement/:engId/measure" component={PortalMeasurePage as any} allowedRoles={CLIENT_ROLES} />
        <ProtectedRoute path="/portal/engagement/:engId/assist" component={PortalAssistPage as any} allowedRoles={CLIENT_ROLES} />
        <ProtectedRoute path="/portal/engagement/:engId/automate" component={PortalAutomatePage as any} allowedRoles={CLIENT_ROLES} />
        <ProtectedRoute path="/portal/engagement/:engId/ci" component={PortalCIPage as any} allowedRoles={CLIENT_ROLES} />

        {/* Public blueprint share pages */}
        <Route path="/blueprint/:token" component={BlueprintViewPage as any} />

        <Route component={NotFound as any} />
      </Switch>
    </Suspense>
  );
}

function App() {
  return (
    <SetupGuard>
      <BrandProvider>
        <QueryClientProvider client={queryClient}>
          <AuthProvider>
            <GenerationProvider>
              <TooltipProvider>
                <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, "")}>
                  <Router />
                </WouterRouter>
                <Toaster />
              </TooltipProvider>
            </GenerationProvider>
          </AuthProvider>
        </QueryClientProvider>
      </BrandProvider>
    </SetupGuard>
  );
}

export default App;
