import React from "react";
import { createRoot } from "react-dom/client";

import "leaflet/dist/leaflet.css";
import "./styles/main.css";

import App from "./App.jsx";
import "./styles/polish.css";
import '@fontsource-variable/manrope';
import './styles/interface.css';

createRoot(document.getElementById("root")).render(
  <React.StrictMode>
    <App />
  </React.StrictMode>
);
