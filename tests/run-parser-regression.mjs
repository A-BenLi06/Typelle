import childProcess from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const workspaceRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

const child = childProcess.spawn(process.execPath, [path.join(workspaceRoot, "tests", "run-smoke-cdp.mjs")], {
  cwd: workspaceRoot,
  env: {
    ...process.env,
    SMOKE_URL: "",
    SMOKE_PATH: "/tests/parser-regression.html",
    SMOKE_TIMEOUT_MS: process.env.PARSER_REGRESSION_TIMEOUT_MS || process.env.SMOKE_TIMEOUT_MS || "70000",
  },
  stdio: "inherit",
  windowsHide: true,
});

child.on("error", (error) => {
  console.error(error && error.stack ? error.stack : error);
  process.exitCode = 1;
});

child.on("exit", (code, signal) => {
  process.exitCode = signal || code === null ? 1 : code;
});
