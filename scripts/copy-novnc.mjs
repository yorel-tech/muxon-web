// Copies noVNC into public/ so the VM console page loads it from Muxon itself, not from a CDN.
import { cpSync, mkdirSync, rmSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const from = join(root, "node_modules", "@novnc", "novnc");
const to = join(root, "public", "novnc");

rmSync(to, { recursive: true, force: true });
mkdirSync(to, { recursive: true });
for (const entry of ["core", "vendor", "LICENSE.txt"]) {
  cpSync(join(from, entry), join(to, entry), { recursive: true });
}
