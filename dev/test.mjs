import { cpSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { spawnSync } from "node:child_process";

const root = new URL("../", import.meta.url);
const fixture = mkdtempSync(join(tmpdir(), "colocops-tests-"));
try {
  for (const path of ["api", "lib", "public", "dev", "context.md", "vercel.json", "package.json"])
    cpSync(new URL(path, root), join(fixture, path), { recursive: true });
  cpSync(new URL("dev/fixtures/coloc.mjs", root), join(fixture, "public", "coloc.mjs"));
  const env = { ...process.env };
  delete env.COLOC_SETUP_TOKEN;
  const result = spawnSync(process.execPath, ["--test", "dev/*.test.mjs"], { cwd: fixture, stdio: "inherit", env });
  if (result.error) throw result.error;
  process.exitCode = result.status ?? 1;
} finally {
  rmSync(fixture, { recursive: true, force: true });
}
