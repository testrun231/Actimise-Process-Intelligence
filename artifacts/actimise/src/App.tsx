import { Switch, Route, Router as WouterRouter, Redirect } from "wouter";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import NotFound from "@/pages/not-found";
import { AuthProvider } from "@/hooks/use-auth";
import { ProtectedRoute } from "@/components/ProtectedRoute";
import { SetupGuard } from "@/components/SetupGuard";
import { BrandProvider } from "@/contexts/BrandContext";

// Auth
import ConsoleLogin from "@/pages/console/login";
import PortalLogin from "@/pages/portal/login";

// Console
import ConsoleDashboard from "@/pages/console/dashboard";
import EngagementsPage from "@/pages/console/engagements";
import NewEngagementPage from "@/pages/console/new-engagement";
import OrganisationsPage from "@/pages/console/organisations";
import UsersPage from "@/pages/console/users";
import SettingsPage from "@/pages/console/settings";
import IssuesPage from "@/pages/console/issues";
import DisclaimersPage from "@/pages/console/disclaimers";
import EvalPage from "@/pages/console/eval";
import TeamPage from "@/pages/console/team";
import DemoPage from "@/pages/console/demo";

// Console extras
import TimePage from "@/pages/console/time";
import ProposalPage from "@/pages/console/proposal";
import SearchPage from "@/pages/console/search";
import TeamCapacityPage from "@/pages/console/team-capacity";

// Console phases
import DiscoveryPage from "@/pages/console/phases/discovery";
import CapturePage from "@/pages/console/phases/capture";
import AnalysisPage from "@/pages/console/phases/analysis";
import DesignPage from "@/pages/console/phases/design";
import PlanPage from "@/pages/console/phases/plan";
import EnablePage from "@/pages/console/phases/enable";
import ImplementPage from "@/pages/console/phases/implement";
import MeasurePage from "@/pages/console/phases/measure";

// Portal
import PortalDashboard from "@/pages/portal/dashboard";
import PortalWelcomePage from "@/pages/portal/welcome";
import AcceptInvitePage from "@/pages/portal/accept-invite";
import RequestAccessPage from "@/pages/request-access";

// Portal phases
import PortalDiscoveryPage from "@/pages/portal/engagement/discovery";
import PortalCapturePage from "@/pages/portal/engagement/capture";
import PortalAnalysisPage from "@/pages/portal/engagement/analysis";
import PortalDesignPage from "@/pages/portal/engagement/design";
import PortalPlanPage from "@/pages/portal/engagement/plan";
import PortalEnablePage from "@/pages/portal/engagement/enable";
import PortalImplementPage from "@/pages/portal/engagement/implement";
import PortalMeasurePage from "@/pages/portal/engagement/measure";
import PortalReportPage from "@/pages/portal/engagement/report";
import PortalAssistPage from "@/pages/portal/engagement/assist";
import PortalAutomatePage from "@/pages/portal/engagement/automate";
import PortalCIPage from "@/pages/portal/engagement/ci";
import BlueprintViewPage from "@/pages/BlueprintView";
import GuidePage from "@/pages/guide";
import StartPage from "@/pages/start";
import ShowcasePage from "@/pages/Showcase";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: { retry: 1, staleTime: 30000 },
  },
});

function Home() {
  return <Redirect to="/portal/login" />;
}

const CONSULTANT_ROLES = ["actimise_admin", "actimise_consultant"];
const CLIENT_ROLES = ["client_owner", "client_viewer", "client"];
const ALL_AUTHENTICATED = [...CONSULTANT_ROLES, ...CLIENT_ROLES];

function Router() {
  return (
    <Switch>
      <Route path="/" component={Home} />

      {/* Auth */}
      <Route path="/console/login" component={ConsoleLogin} />
      <Route path="/portal/login" component={PortalLogin} />
      <Route path="/portal/accept-invite" component={AcceptInvitePage} />
      <Route path="/request-access" component={RequestAccessPage} />
      <Route path="/guide" component={GuidePage} />
      <Route path="/start" component={StartPage} />
      <Route path="/showcase" component={ShowcasePage} />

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
      <ProtectedRoute path="/console/demo" component={DemoPage} allowedRoles={["actimise_admin"]} />

      {/* Console phase routes */}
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
      <ProtectedRoute path="/portal" component={PortalDashboard} allowedRoles={CLIENT_ROLES} />

      {/* Portal phase routes */}
      <ProtectedRoute path="/portal/engagement/:engId/discovery" component={PortalDiscoveryPage} allowedRoles={CLIENT_ROLES} />
      <ProtectedRoute path="/portal/engagement/:engId/capture" component={PortalCapturePage} allowedRoles={CLIENT_ROLES} />
      <ProtectedRoute path="/portal/engagement/:engId/analysis" component={PortalAnalysisPage} allowedRoles={CLIENT_ROLES} />
      <ProtectedRoute path="/portal/engagement/:engId/design" component={PortalDesignPage} allowedRoles={CLIENT_ROLES} />
      <ProtectedRoute path="/portal/engagement/:engId/report" component={PortalReportPage} allowedRoles={CLIENT_ROLES} />
      <ProtectedRoute path="/portal/engagement/:engId/plan" component={PortalPlanPage} allowedRoles={CLIENT_ROLES} />
      <ProtectedRoute path="/portal/engagement/:engId/enable" component={PortalEnablePage} allowedRoles={CLIENT_ROLES} />
      <ProtectedRoute path="/portal/engagement/:engId/implement" component={PortalImplementPage} allowedRoles={CLIENT_ROLES} />
      <ProtectedRoute path="/portal/engagement/:engId/measure" component={PortalMeasurePage} allowedRoles={CLIENT_ROLES} />
      <ProtectedRoute path="/portal/engagement/:engId/assist" component={PortalAssistPage} allowedRoles={CLIENT_ROLES} />
      <ProtectedRoute path="/portal/engagement/:engId/automate" component={PortalAutomatePage} allowedRoles={CLIENT_ROLES} />
      <ProtectedRoute path="/portal/engagement/:engId/ci" component={PortalCIPage} allowedRoles={CLIENT_ROLES} />

      {/* Public blueprint share pages — no auth required */}
      <Route path="/blueprint/:token" component={BlueprintViewPage} />

      <Route component={NotFound} />
    </Switch>
  );
}

function App() {
  return (
    <SetupGuard>
      <BrandProvider>
        <QueryClientProvider client={queryClient}>
          <AuthProvider>
            <TooltipProvider>
              <WouterRouter base={import.meta.env.BASE_URL.replace(/\/$/, "")}>
                <Router />
              </WouterRouter>
              <Toaster />
            </TooltipProvider>
          </AuthProvider>
        </QueryClientProvider>
      </BrandProvider>
    </SetupGuard>
  );
}

export default App;
