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
const EngagementRequestsPage = lazy(() => import("@/pages/console/engagement-requests"));
const PipelinePage = lazy(() => import("@/pages/console/pipeline"));

// Console phase pages (heaviest — each may be 2000–5000 lines compiled)
const EngagementOverviewPage = lazy(() => import("@/pages/console/engagement-overview"));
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
const PortalSettingsPage = lazy(() => import("@/pages/portal/settings"));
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

// Legal pages (public — no auth required)
const PrivacyPolicyPage = lazy(() => import("@/pages/legal/privacy"));
const TermsOfServicePage = lazy(() => import("@/pages/legal/terms"));
const CookiePolicyPage = lazy(() => import("@/pages/legal/cookies"));

// Other pages
const BlueprintViewPage = lazy(() => import("@/pages/BlueprintView"));
const GuidePage = lazy(() => import("@/pages/guide"));
const StartPage = lazy(() => import("@/pages/start"));
const StartFreePage = lazy(() => import("@/pages/start-free"));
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
const PREVIEW_ROLES = [...CLIENT_ROLES, ...CONSULTANT_ROLES];

function Router() {
  return (
    <Suspense fallback={<PageLoader />}>
      <Switch>
        <Route path="/" component={Home} />

        {/* Auth — eagerly loaded, never lazy */}
        <Route path="/console/login" component={ConsoleLogin} />
        <Route path="/portal/login" component={PortalLogin} />
        <Route path="/portal/accept-invite" component={AcceptInvitePage} />
        <Route path="/request-access">{() => <RequestAccessPage />}</Route>
        <Route path="/guide">{() => <GuidePage />}</Route>
        <Route path="/start">{() => <StartPage />}</Route>
        <Route path="/start-free">{() => <StartFreePage />}</Route>
        <Route path="/showcase">{() => <ShowcasePage />}</Route>

        {/* Legal pages — public, no auth */}
        <Route path="/legal/privacy">{() => <PrivacyPolicyPage />}</Route>
        <Route path="/legal/terms">{() => <TermsOfServicePage />}</Route>
        <Route path="/legal/cookies">{() => <CookiePolicyPage />}</Route>

        {/* Console */}
        <ProtectedRoute path="/console" component={ConsoleDashboard} allowedRoles={CONSULTANT_ROLES} />
        <ProtectedRoute path="/console/engagements" component={EngagementsPage} allowedRoles={CONSULTANT_ROLES} />
        <ProtectedRoute path="/console/engagements/new" component={NewEngagementPage} allowedRoles={CONSULTANT_ROLES} />
        <ProtectedRoute path="/console/organisations" component={OrganisationsPage} allowedRoles={CONSULTANT_ROLES} />
        <ProtectedRoute path="/console/users" component={UsersPage} allowedRoles={CONSULTANT_ROLES} />
        <ProtectedRoute path="/console/settings" component={SettingsPage} allowedRoles={CONSULTANT_ROLES} />
        <ProtectedRoute path="/console/issues" component={IssuesPage} allowedRoles={CONSULTANT_ROLES} />
        <ProtectedRoute path="/console/disclaimers" component={DisclaimersPage} allowedRoles={CONSULTANT_ROLES} />
        <ProtectedRoute path="/console/eval" component={EvalPage} allowedRoles={CONSULTANT_ROLES} />
        <ProtectedRoute path="/console/engagement/:engId/team" component={TeamPage} allowedRoles={CONSULTANT_ROLES} />
        <ProtectedRoute path="/console/engagement/:engId/time" component={TimePage} allowedRoles={CONSULTANT_ROLES} />
        <ProtectedRoute path="/console/engagement/:engId/proposal" component={ProposalPage} allowedRoles={CONSULTANT_ROLES} />
        <ProtectedRoute path="/console/search" component={SearchPage} allowedRoles={CONSULTANT_ROLES} />
        <ProtectedRoute path="/console/team-capacity" component={TeamCapacityPage} allowedRoles={CONSULTANT_ROLES} />
        <ProtectedRoute path="/console/engagement-requests" component={EngagementRequestsPage} allowedRoles={CONSULTANT_ROLES} />
        <ProtectedRoute path="/console/pipeline" component={PipelinePage} allowedRoles={CONSULTANT_ROLES} />
        <ProtectedRoute path="/console/demo" component={DemoPage} allowedRoles={["actimise_admin"]} />

        {/* Console phase routes */}
        <ProtectedRoute path="/console/engagement/:engId/overview" component={EngagementOverviewPage} allowedRoles={CONSULTANT_ROLES} />
        <ProtectedRoute path="/console/engagement/:engId/discovery" component={DiscoveryPage} allowedRoles={CONSULTANT_ROLES} />
        <ProtectedRoute path="/console/engagement/:engId/capture" component={CapturePage} allowedRoles={CONSULTANT_ROLES} />
        <ProtectedRoute path="/console/engagement/:engId/analysis" component={AnalysisPage} allowedRoles={CONSULTANT_ROLES} />
        <ProtectedRoute path="/console/engagement/:engId/design" component={DesignPage} allowedRoles={CONSULTANT_ROLES} />
        <ProtectedRoute path="/console/engagement/:engId/plan" component={PlanPage} allowedRoles={CONSULTANT_ROLES} />
        <ProtectedRoute path="/console/engagement/:engId/enable" component={EnablePage} allowedRoles={CONSULTANT_ROLES} />
        <ProtectedRoute path="/console/engagement/:engId/implement" component={ImplementPage} allowedRoles={CONSULTANT_ROLES} />
        <ProtectedRoute path="/console/engagement/:engId/measure" component={MeasurePage} allowedRoles={CONSULTANT_ROLES} />

        {/* Portal */}
        <ProtectedRoute path="/portal/welcome" component={PortalWelcomePage} allowedRoles={CLIENT_ROLES} />
        <ProtectedRoute path="/portal/settings" component={PortalSettingsPage} allowedRoles={CLIENT_ROLES} />
        <ProtectedRoute path="/portal" component={PortalDashboard} allowedRoles={CLIENT_ROLES} />

        {/* Portal phase routes — PREVIEW_ROLES allows consultants to preview client view */}
        <ProtectedRoute path="/portal/engagement/:engId/discovery" component={PortalDiscoveryPage} allowedRoles={PREVIEW_ROLES} />
        <ProtectedRoute path="/portal/engagement/:engId/capture" component={PortalCapturePage} allowedRoles={PREVIEW_ROLES} />
        <ProtectedRoute path="/portal/engagement/:engId/analysis" component={PortalAnalysisPage} allowedRoles={PREVIEW_ROLES} />
        <ProtectedRoute path="/portal/engagement/:engId/design" component={PortalDesignPage} allowedRoles={PREVIEW_ROLES} />
        <ProtectedRoute path="/portal/engagement/:engId/report" component={PortalReportPage} allowedRoles={PREVIEW_ROLES} />
        <ProtectedRoute path="/portal/engagement/:engId/plan" component={PortalPlanPage} allowedRoles={PREVIEW_ROLES} />
        <ProtectedRoute path="/portal/engagement/:engId/enable" component={PortalEnablePage} allowedRoles={PREVIEW_ROLES} />
        <ProtectedRoute path="/portal/engagement/:engId/implement" component={PortalImplementPage} allowedRoles={PREVIEW_ROLES} />
        <ProtectedRoute path="/portal/engagement/:engId/measure" component={PortalMeasurePage} allowedRoles={PREVIEW_ROLES} />
        <ProtectedRoute path="/portal/engagement/:engId/assist" component={PortalAssistPage} allowedRoles={CLIENT_ROLES} />
        <ProtectedRoute path="/portal/engagement/:engId/automate" component={PortalAutomatePage} allowedRoles={CLIENT_ROLES} />
        <ProtectedRoute path="/portal/engagement/:engId/ci" component={PortalCIPage} allowedRoles={CLIENT_ROLES} />

        {/* Public blueprint share pages */}
        <Route path="/blueprint/:token">{() => <BlueprintViewPage />}</Route>

        <Route>{() => <NotFound />}</Route>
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
