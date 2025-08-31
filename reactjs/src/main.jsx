import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import "./index.css";
import Sites from "./components/site/sites.jsx";

createRoot(document.getElementById("root")).render(
  <StrictMode>
    <Sites />
  </StrictMode>
);
