import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import "./index.css";
import { applyTheme, loadTheme } from "@/lib/themes";

// Apply saved theme before render so the UI never flashes the default
applyTheme(loadTheme());

createRoot(document.getElementById("root")!).render(<App />);
