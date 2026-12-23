import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import LegalPage from "@/src/components/LegalPage";
import "../index.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <LegalPage />
  </StrictMode>
);
