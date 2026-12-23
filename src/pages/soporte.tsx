import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import SoportePage from "@/src/components/SoportePage";
import "../index.css";

createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <SoportePage />
  </StrictMode>
);
