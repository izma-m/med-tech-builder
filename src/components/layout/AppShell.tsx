import { useEffect, useRef, useState } from "react";
import { NavLink, Outlet, useLocation } from "react-router-dom";
import {
  Home, Monitor, CircuitBoard, NotebookPen, MessageSquare, BarChart3, User, Settings,
  PanelLeftClose, PanelLeftOpen, ArrowUpRight,
} from "lucide-react";
import { useNotebook } from "@/notebook/store";
import { useSettings, initials } from "@/lib/settings";
import { cn } from "@/lib/utils";

const NAV = [
  { to: "/app", label: "Home", icon: Home, end: true },
  { to: "/app/simulations", label: "Simulations", icon: Monitor },
  { to: "/app/circuits", label: "Circuit builder", icon: CircuitBoard },
  { to: "/app/notebook", label: "Notebook", icon: NotebookPen },
  { to: "/app/community", label: "Community", icon: MessageSquare },
  { to: "/app/progress", label: "My progress", icon: BarChart3 },
  { to: "/app/profile", label: "Profile", icon: User },
  { to: "/app/settings", label: "Settings", icon: Settings },
];

/** Routes that need the whole width: the sidebar folds to an icon rail there. */
const WORKSPACE = [/^\/app\/simulations\/[^/]+/, /^\/app\/circuits/, /^\/app\/community/, /^\/app\/notebook\/[^/]+/];

/** In the simie.io build the app lives at /app/ next to the landing page. */
const SITE_HOME = import.meta.env.VITE_SITE === "1" ? "../index.html" : null;

const AppShell = () => {
  const { pathname } = useLocation();
  const isWorkspace = WORKSPACE.some((r) => r.test(pathname));
  const [collapsed, setCollapsed] = useState(isWorkspace);
  const drafts = useNotebook().filter((e) => e.status === "draft").length;
  const me = useSettings();
  const mainRef = useRef<HTMLElement>(null);

  useEffect(() => {
    setCollapsed(isWorkspace);
  }, [isWorkspace]);
  // Each page opens at the top. (Braces matter: newer browsers return a Promise from scrollTo.)
  useEffect(() => {
    mainRef.current?.scrollTo({ top: 0 });
  }, [pathname]);

  return (
    <div className="flex h-screen overflow-hidden bg-background">
      <aside
        className={cn(
          "shrink-0 bg-sidebar flex flex-col transition-[width] duration-300",
          collapsed ? "w-[68px]" : "w-[68px] md:w-[232px]",
        )}
      >
        <div className={cn("h-[76px] flex items-center", collapsed ? "justify-center" : "justify-center md:justify-start md:px-5 gap-2.5")}>
          <img src={`${import.meta.env.BASE_URL}logo.png`} alt="" className="h-9 w-9 rounded-full shrink-0" />
          {!collapsed && <span className="hidden md:block font-accent text-[22px] text-[hsl(var(--rich))] leading-none">simie</span>}
        </div>

        <nav className="flex-1 py-2 px-3 space-y-1 overflow-y-auto" aria-label="Main">
          {NAV.map((item) => (
            <NavLink
              key={item.to}
              to={item.to}
              end={item.end}
              title={item.label}
              className={({ isActive }) =>
                cn(
                  "relative flex items-center gap-3 rounded-full text-sm font-semibold transition-colors duration-300",
                  collapsed ? "justify-center h-10 w-10 mx-auto" : "justify-center md:justify-start h-10 md:px-4",
                  isActive
                    ? "bg-primary text-primary-foreground"
                    : "text-sidebar-foreground hover:bg-sidebar-accent hover:text-sidebar-accent-foreground",
                )
              }
            >
              <item.icon className="h-4 w-4 shrink-0" />
              {!collapsed && <span className="hidden md:inline">{item.label}</span>}
              {item.to === "/app/notebook" && drafts > 0 && (
                <span
                  aria-label={`${drafts} draft${drafts > 1 ? "s" : ""}`}
                  className={cn(
                    "text-[10px] font-bold rounded-full bg-[hsl(var(--clay))] text-white",
                    collapsed ? "absolute -top-0.5 -right-0.5 h-4 min-w-4 px-1 grid place-items-center" : "ml-auto px-1.5 py-0.5 hidden md:inline",
                  )}
                >
                  {drafts}
                </span>
              )}
            </NavLink>
          ))}
        </nav>

        <div className="p-3 space-y-1">
          {SITE_HOME && !collapsed && (
            <a href={SITE_HOME} className="hidden md:flex items-center gap-1 px-4 pb-2 text-xs font-semibold text-[hsl(var(--deep))] hover:underline">
              simie.io home <ArrowUpRight className="h-3 w-3" />
            </a>
          )}
          <NavLink
            to="/app/profile"
            className={cn("flex items-center gap-2 rounded-full p-1.5 hover:bg-sidebar-accent", collapsed && "justify-center")}
            title={me.name}
          >
            <span className="h-8 w-8 shrink-0 rounded-full bg-[hsl(var(--deep))] grid place-items-center text-xs font-bold text-white">
              {initials(me)}
            </span>
            {!collapsed && <span className="hidden md:block text-xs font-semibold text-foreground truncate">{me.name}</span>}
          </NavLink>
          <button
            onClick={() => setCollapsed((c) => !c)}
            className="hidden md:flex w-full items-center justify-center gap-2 rounded-full py-1.5 text-xs font-semibold text-muted-foreground hover:bg-sidebar-accent"
            aria-label={collapsed ? "Expand sidebar" : "Collapse sidebar"}
          >
            {collapsed ? <PanelLeftOpen className="h-4 w-4" /> : <><PanelLeftClose className="h-4 w-4" /> Collapse</>}
          </button>
        </div>
      </aside>

      <main ref={mainRef} className="flex-1 min-w-0 overflow-y-auto">
        <Outlet />
      </main>
    </div>
  );
};

export default AppShell;
