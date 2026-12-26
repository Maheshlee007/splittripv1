import { createRoot } from "react-dom/client";
import App from "./App.tsx";
import "./index.css";
import { handleBackButton, isNative } from "./lib/native";
import { ensurePersistentStorage } from "./lib/persistence";

// Web only: ask the browser not to evict our IndexedDB / localStorage data after
// periods of inactivity. The Android app keeps its data in SQLite, which is never evicted.
// Fire-and-forget — no need to block rendering.
if (!isNative) ensurePersistentStorage();
handleBackButton();

createRoot(document.getElementById("root")!).render(<App />);
