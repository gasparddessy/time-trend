import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { Analytics } from "@vercel/analytics/react";
import "./index.css";
import App from "./App";

const isLocalHost =
  typeof window !== "undefined" &&
  /^(localhost|127\.0\.0\.1|0\.0\.0\.0)$/.test(window.location.hostname);

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
    {!isLocalHost && <Analytics />}
  </StrictMode>
);
