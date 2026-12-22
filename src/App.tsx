import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createBrowserRouter, createHashRouter, createMemoryRouter, Navigate, RouterProvider, useParams, type RouteObject } from "react-router-dom";
import DemoBanner from "./demo/DemoBanner";
import { IS_DEMO } from "./demo/seed";
import { Toaster as Sonner } from "@/components/ui/sonner";
import { Toaster } from "@/components/ui/toaster";
import { TooltipProvider } from "@/components/ui/tooltip";
import AppShell from "./components/layout/AppShell";
import Login from "./pages/Login";
import Signup from "./pages/Signup";
import Dashboard from "./pages/Dashboard";
import Simulation from "./pages/Simulation";
import SimulationCatalog from "./pages/SimulationCatalog";
import CircuitBuilder from "./pages/circuit/CircuitBuilderPage";
import Progress from "./pages/Progress";
import SettingsPage from "./pages/Settings";
import NotFound from "./pages/NotFound";
import Community from "./pages/community/CommunityPage";
import Profile from "./pages/Profile";
import NotebookList from "./pages/notebook/NotebookList";
import EntryEditor from "./pages/notebook/EntryEditor";
import { findDevice } from "./data/devices";

const queryClient = new QueryClient();

/** Old prototype device URLs (/simulation/esu …) → canonical /app/simulations/:slug */
const LegacySimulation = () => {
  const { deviceId } = useParams();
  return <Navigate to={`/app/simulations/${findDevice(deviceId)?.slug ?? deviceId}`} replace />;
};

/** /app/simulations/esu → /app/simulations/electrosurgical-unit, so each device has one URL. */
const CanonicalSimulation = () => {
  const { deviceId } = useParams();
  const device = findDevice(deviceId);
  if (device && device.slug !== deviceId) return <Navigate to={`/app/simulations/${device.slug}`} replace />;
  return <Simulation key={deviceId} />;
};

/** On simie.io the landing page is the site's own index.html, so the app opens straight into the workspace. */
const IS_SITE = import.meta.env.VITE_SITE === "1";

const routes: RouteObject[] = [
    { path: "/", element: <Navigate to={IS_SITE ? "/app" : "/login"} replace /> },
    { path: "/login", element: <Login /> },
    { path: "/signup", element: <Signup /> },
    {
      path: "/app",
      element: <AppShell />,
      children: [
        { index: true, element: <Dashboard /> },
        { path: "simulations", element: <SimulationCatalog /> },
        { path: "simulations/:deviceId", element: <CanonicalSimulation /> },
        { path: "circuits", element: <CircuitBuilder /> },
        { path: "notebook", element: <NotebookList /> },
        { path: "notebook/:entryId", element: <EntryEditor /> },
        { path: "progress", element: <Progress /> },
        { path: "community", element: <Community /> },
        { path: "profile", element: <Profile /> },
        { path: "settings", element: <SettingsPage /> },
      ],
    },
    // Prototype URLs
    { path: "/dashboard", element: <Navigate to="/app" replace /> },
    { path: "/simulation", element: <Navigate to="/app/simulations" replace /> },
    { path: "/simulation/:deviceId", element: <LegacySimulation /> },
    { path: "/circuit-builder", element: <Navigate to="/app/circuits" replace /> },
    { path: "/saved", element: <Navigate to="/app/notebook" replace /> },
    { path: "/progress", element: <Navigate to="/app/progress" replace /> },
    { path: "/settings", element: <Navigate to="/app/settings" replace /> },
    { path: "/community", element: <Navigate to="/app/community" replace /> },
    { path: "/profile", element: <Navigate to="/app/profile" replace /> },
  { path: "*", element: <NotFound /> },
];

/**
 * The demo build keeps routing inside the page so it runs in any static host or sandboxed frame.
 * The simie.io build uses #/ URLs because GitHub Pages has no server-side rewrites.
 */
const router = IS_DEMO
  ? createMemoryRouter(routes, { initialEntries: ["/app"] })
  : IS_SITE
    ? createHashRouter(routes)
    : createBrowserRouter(routes, { basename: import.meta.env.BASE_URL.replace(/\/$/, "") || "/" });

const App = () => (
  <QueryClientProvider client={queryClient}>
    <TooltipProvider>
      <Toaster />
      <Sonner />
      <RouterProvider router={router} />
      {IS_DEMO && <DemoBanner />}
    </TooltipProvider>
  </QueryClientProvider>
);

export default App;
