import { useState } from "react";
import { useLocation } from "wouter";
import { useAuth } from "@/hooks/use-auth";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  LayoutDashboard,
  Building2,
  Users,
  LogOut,
  Settings,
  ChevronDown,
  Menu,
  X,
  Briefcase,
  AlertTriangle,
  FlaskConical,
} from "lucide-react";
import { cn } from "@/lib/utils";

interface ConsoleLayoutProps {
  children: React.ReactNode;
  title?: string;
}

const NAV_ITEMS = [
  { label: "Dashboard", path: "/console", icon: LayoutDashboard },
  { label: "Engagements", path: "/console/engagements", icon: Briefcase },
  { label: "Organisations", path: "/console/organisations", icon: Building2 },
  { label: "Users", path: "/console/users", icon: Users },
  { label: "Issues", path: "/console/issues", icon: AlertTriangle },
  { label: "AI Eval", path: "/console/eval", icon: FlaskConical },
];

export function ConsoleLayout({ children, title }: ConsoleLayoutProps) {
  const [location, setLocation] = useLocation();
  const { user, logout } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);

  const handleLogout = () => {
    logout();
    setLocation("/console/login");
  };

  return (
    <div className="min-h-screen bg-background flex flex-col">
      {/* Top Nav */}
      <header className="border-b bg-card sticky top-0 z-40">
        <div className="flex items-center h-14 px-4 gap-4">
          <button
            onClick={() => setMobileOpen(!mobileOpen)}
            className="md:hidden p-1"
          >
            {mobileOpen ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
          <div className="flex items-center gap-2 cursor-pointer" onClick={() => setLocation("/console")}>
            <div className="h-7 w-7 rounded bg-primary flex items-center justify-center">
              <span className="text-primary-foreground font-bold text-sm">A</span>
            </div>
            <span className="font-semibold tracking-tight hidden sm:block">Actimise</span>
            {title && (
              <>
                <span className="text-muted-foreground hidden sm:block">/</span>
                <span className="text-sm text-muted-foreground hidden sm:block truncate max-w-48">{title}</span>
              </>
            )}
          </div>

          <nav className="hidden md:flex items-center gap-1 ml-4">
            {NAV_ITEMS.map(item => (
              <button
                key={item.path}
                onClick={() => setLocation(item.path)}
                className={cn(
                  "flex items-center gap-2 px-3 py-1.5 rounded-md text-sm font-medium transition-colors",
                  location === item.path || (item.path !== "/console" && location.startsWith(item.path))
                    ? "bg-primary/10 text-primary"
                    : "text-muted-foreground hover:text-foreground hover:bg-muted"
                )}
              >
                <item.icon className="h-4 w-4" />
                {item.label}
              </button>
            ))}
          </nav>

          <div className="ml-auto flex items-center gap-2">
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="sm" className="gap-2">
                  <div className="h-6 w-6 rounded-full bg-primary/10 flex items-center justify-center">
                    <span className="text-primary text-xs font-semibold">
                      {user?.name?.charAt(0)?.toUpperCase() ?? "U"}
                    </span>
                  </div>
                  <span className="hidden sm:block text-sm">{user?.name ?? "User"}</span>
                  <ChevronDown className="h-3 w-3 text-muted-foreground" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-48">
                <div className="px-2 py-1.5">
                  <p className="text-sm font-medium">{user?.name}</p>
                  <p className="text-xs text-muted-foreground">{user?.email}</p>
                  <p className="text-xs text-muted-foreground capitalize">{user?.role?.replace(/_/g, " ")}</p>
                </div>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={() => setLocation("/console/settings")}>
                  <Settings className="h-4 w-4 mr-2" />
                  Settings
                </DropdownMenuItem>
                <DropdownMenuSeparator />
                <DropdownMenuItem onClick={handleLogout} className="text-destructive">
                  <LogOut className="h-4 w-4 mr-2" />
                  Sign Out
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        </div>

        {/* Mobile Nav */}
        {mobileOpen && (
          <div className="md:hidden border-t bg-card">
            {NAV_ITEMS.map(item => (
              <button
                key={item.path}
                onClick={() => { setLocation(item.path); setMobileOpen(false); }}
                className={cn(
                  "flex items-center gap-3 w-full px-4 py-3 text-sm font-medium transition-colors",
                  location === item.path || (item.path !== "/console" && location.startsWith(item.path))
                    ? "bg-primary/10 text-primary"
                    : "text-muted-foreground hover:text-foreground hover:bg-muted"
                )}
              >
                <item.icon className="h-4 w-4" />
                {item.label}
              </button>
            ))}
          </div>
        )}
      </header>

      <main className="flex-1 container mx-auto max-w-7xl p-4 md:p-6">
        {children}
      </main>
    </div>
  );
}
