import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import { applyTheme, settings } from "./lib/settings";
import { seedDemo } from "./demo/seed";
import "@fontsource-variable/fraunces/index.css";
import "@fontsource-variable/manrope/index.css";
import "@fontsource/jetbrains-mono/latin-400.css";
import "./index.css";

if (import.meta.env.VITE_DEMO === "1") seedDemo();
applyTheme(settings.get().theme);

createRoot(document.getElementById("root")!).render(<App />);
