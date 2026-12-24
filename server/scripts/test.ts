import { spawn } from "node:child_process";

const files = process.argv.slice(2);
const runner = spawn(
  process.execPath,
  ["--test", ...(files.length > 0 ? files : ["test/**/*.test.ts"])],
  { stdio: "inherit" },
);
runner.on("exit", (code) => process.exit(code ?? 1));
