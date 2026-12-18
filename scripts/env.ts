import { existsSync } from "node:fs";
import path from "node:path";

// Scripts run from the repo folder (npm run ...). Load the same settings files the app reads.
for (const f of ["crm.env.local", ".env.local", ".env"]) {
  const p = path.resolve(process.cwd(), f);
  if (existsSync(p)) process.loadEnvFile(p);
}
