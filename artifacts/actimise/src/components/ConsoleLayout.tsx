import { useState, useEffect } from "react";
import { useLocation } from "wouter";
import { useAuth } from "@/hooks/use-auth";
import { Logo } from "@/components/Logo";
import { useDarkMode } from "@/hooks/use-dark-mode";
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
  Sun,
  Moon,
  Shield,
  Search,
  Play,
  Clapperboard,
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
  { label: "Disclaimers", path: "/console/disclaimers", icon: Shield },
  { label: "AI Eval", path: "/console/eval", icon: FlaskConical },
  { label: "Search", path: "/console/search", icon: Search },
];

const ADMIN_NAV_ITEMS = [
  { label: "Demo Run", path: "/console/demo", icon: Clapperboard },
];

export function ConsoleLayout({ children, title }: ConsoleLayoutProps) {
  const [location, setLocation] = useLocation();
  const { user, logout } = useAuth();
  const { isDark, toggle: toggleDark } = useDarkMode();
  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key === "k") {
        e.preventDefault();
        setLocation("/console/search");
      }
    };
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, [setLocation]);

  const handleLogout = () => {
    logout();
    setLocation("/console/login");
  };

  const initials = user?.name
    ? user.name.split(" ").map((n: string) => n[0]).join("").slice(0, 2).toUpperCase()
    : "U";

  return (
    <div className="min-h-screen bg-background flex flex-col">
      {/* Top Nav */}
      <header className="sticky top-0 z-40 border-b bg-card shadow-sm">
        <div className="flex items-center h-14 px-5 gap-0">

          {/* Brand mark */}
          <div
            className="flex items-center gap-3 cursor-pointer pr-6 mr-2 border-r border-border shrink-0"
            onClick={() => setLocation("/console")}
          >
            <Logo className="h-6 w-auto object-contain hidden sm:block" />
            <img
              src={`${import.meta.env.BASE_URL}favicon.png`}
              alt="A"
              className="h-7 w-7 object-contain rounded sm:hidden"
            />
            <span className="text-[10px] font-bold tracking-widest text-muted-foreground uppercase hidden sm:block">Console</span>
            {title && (
              <span className="text-sm text-muted-foreground truncate max-w-40 hidden md:block">{title}</span>
            )}
          </div>

          {/* Mobile toggle */}
          <button
            onClick={() => setMobileOpen(!mobileOpen)}
            className="md:hidden p-1.5 ml-2 rounded-md hover:bg-muted transition-colors text-foreground"
          >
            {mobileOpen ? <X className="h-4.5 w-4.5" /> : <Menu className="h-4.5 w-4.5" />}
          </button>

          {/* Desktop nav */}
          <nav className="hidden md:flex items-center gap-0.5 ml-2">
            {[...NAV_ITEMS, ...(user?.role === "actimise_admin" ? ADMIN_NAV_ITEMS : [])].map(item => {
              const active = location === item.path || (item.path !== "/console" && location.startsWith(item.path));
              return (
                <button
                  key={item.path}
                  onClick={() => setLocation(item.path)}
                  className={cn(
                    "flex items-center gap-2 px-3 py-1.5 rounded-md text-sm font-medium transition-all duration-150",
                    active
                      ? "text-primary bg-primary/10"
                      : "text-muted-foreground hover:text-foreground hover:bg-muted"
                  )}
                >
                  <item.icon className={cn("h-3.5 w-3.5", active ? "text-primary" : "")} />
                  {item.label}
                </button>
              );
            })}
          </nav>

          {/* Search trigger */}
          <div className="hidden md:flex ml-auto mr-2">
            <button
              onClick={() => setLocation("/console/search")}
              className="flex items-center gap-2 px-3 py-1.5 rounded-md border border-border text-xs text-muted-foreground bg-muted/50 hover:bg-muted transition-colors"
            >
              <Search className="h-3 w-3" />
              <span>Search...</span>
              <kbd className="ml-1 text-[10px] font-mono opacity-60">⌘K</kbd>
            </button>
          </div>

          {/* Right side: dark mode toggle + user menu */}
          <div className="md:ml-0 ml-auto flex items-center gap-1.5">
            <Button
              variant="outline"
              size="sm"
              onClick={() => window.open("/showcase", "_blank")}
              className="h-8 gap-1.5 text-xs hidden sm:flex"
              title="Open client showcase demo"
            >
              <Play className="h-3 w-3" />
              Demo
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onClick={toggleDark}
              className="h-8 w-8 px-0 text-muted-foreground hover:text-foreground"
              title={isDark ? "Switch to light mode" : "Switch to dark mode"}
            >
              {isDark ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </Button>

            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button variant="ghost" size="sm" className="gap-2 h-8 px-2 hover:bg-muted">
                  <div className="h-6 w-6 rounded-full bg-primary flex items-center justify-center text-primary-foreground text-[11px] font-semibold shrink-0">
                    {initials}
                  </div>
                  <span className="hidden sm:block text-sm font-medium text-foreground">{user?.name ?? "User"}</span>
                  <ChevronDown className="h-3 w-3 text-muted-foreground" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end" className="w-52">
                <div className="px-3 py-2 border-b">
                  <p className="text-sm font-semibold truncate">{user?.name}</p>
                  <p className="text-xs text-muted-foreground truncate">{user?.email}</p>
                  <span className="inline-flex items-center mt-1 rounded-full px-2 py-0.5 text-[10px] font-medium bg-primary/10 text-primary">
                    {user?.role?.replace(/actimise_/, "").replace(/_/g, " ")}
                  </span>
                </div>
                <DropdownMenuItem onClick={() => setLocation("/console/settings")} className="mt-1">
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
            {[...NAV_ITEMS, ...(user?.role === "actimise_admin" ? ADMIN_NAV_ITEMS : [])].map(item => {
              const active = location === item.path || (item.path !== "/console" && location.startsWith(item.path));
              return (
                <button
                  key={item.path}
                  onClick={() => { setLocation(item.path); setMobileOpen(false); }}
                  className={cn(
                    "flex items-center gap-3 w-full px-5 py-3 text-sm font-medium transition-colors border-l-2",
                    active
                      ? "border-primary bg-primary/5 text-primary"
                      : "border-transparent text-muted-foreground hover:text-foreground hover:bg-muted"
                  )}
                >
                  <item.icon className="h-4 w-4" />
                  {item.label}
                </button>
              );
            })}
          </div>
        )}
      </header>

      <main className="flex-1 container mx-auto max-w-7xl p-4 md:p-6">
        {children}
      </main>
    </div>
  );
}
