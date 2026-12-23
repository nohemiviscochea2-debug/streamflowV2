import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import PublicacionesPage from "@/src/components/PublicacionesPage";
import "../index.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <PublicacionesPage />
  </StrictMode>
);
