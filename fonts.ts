/// <reference types="vite/client" />
import regular from "./fonts/Inter_400Regular.woff?inline";
import bold from "./fonts/Inter_700Bold.woff?inline";
import heading from "./fonts/Manrope_700Bold.woff?inline";
import interLicense from "./fonts/inter-OFL.txt?raw";
import manropeLicense from "./fonts/manrope-OFL.txt?raw";

// Keep the fonts and their licenses inside the single-file AWS build.
const licenses = document.createElement("template");
licenses.id = "font-licenses";
licenses.content.append(interLicense, manropeLicense);
document.head.append(licenses);
if ("FontFace" in window) {
  for (const [family, weight, source] of [
    ["Inter", "400", regular],
    ["Inter", "700", bold],
    ["Manrope", "700", heading],
  ]) {
    const bytes = Uint8Array.from(atob(source.split(",")[1]), c => c.charCodeAt(0));
    const face = new FontFace(family, bytes, { weight, display: "swap" });
    document.fonts.add(face);
  }
}
