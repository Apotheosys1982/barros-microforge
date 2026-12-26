import { fileURLToPath } from "node:url";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export const DEFAULT_TERMINAL_SHELL = "/bin/zsh";
export const DEFAULT_TERMINAL_SHELL_ARGS = ["-l", "-f"];
export const DEFAULT_TERMINAL_CWD = fs.realpathSync(process.env.MICROFORGE_TERMINAL_ROOT || fileURLToPath(new URL("../../", import.meta.url)));

const EXTRA_PATHS = [
  "/opt/homebrew/bin",
  "/opt/homebrew/sbin",
  "/usr/local/bin",
  "/usr/local/sbin",
  "/usr/bin",
  "/bin",
  "/usr/sbin",
  "/sbin",
  path.join(os.homedir(), ".local", "bin"),
  path.join(os.homedir(), ".bun", "bin"),
  path.join(os.homedir(), ".cargo", "bin"),
  path.join(os.homedir(), ".deno", "bin")
];

const TERMINAL_SUPPORT_DIR = path.join(os.homedir(), "Library", "Application Support", "MicroForge", "terminal");
const TERMINAL_BIN_DIR = path.join(TERMINAL_SUPPORT_DIR, "bin");
const TERMINAL_ZDOTDIR = path.join(TERMINAL_SUPPORT_DIR, "zdotdir");
const TERMINAL_HISTFILE = path.join(TERMINAL_SUPPORT_DIR, "zsh_history");
const WEBMNEM_SURFACE_COMMAND = path.join(os.homedir(),".local","bin","webmnem-surface");
const WEBMNEM_SURFACE_CLI = path.join(process.env.MICROFORGE_WORKSPACE || path.dirname(DEFAULT_TERMINAL_CWD), "10_websites/_surface_compiler/scripts/webmnem_surface_cli.py");

function uniquePathEntries(entries) {
  const seen = new Set();
  return entries
    .filter(Boolean)
    .flatMap((entry) => String(entry).split(path.delimiter))
    .filter(Boolean)
    .filter((entry) => {
      if (seen.has(entry)) return false;
      seen.add(entry);
      return true;
    });
}

export function buildTerminalEnvironment(extra = {}) {
  ensureTerminalBin();
  const pathEntries = uniquePathEntries([
    TERMINAL_BIN_DIR,
    process.env.PATH,
    ...EXTRA_PATHS
  ]);
  const parentTerm = process.env.TERM && process.env.TERM !== "dumb"
    ? process.env.TERM
    : "xterm-256color";
  const terminalPath = pathEntries.join(path.delimiter);
  ensureTerminalZdotdir(terminalPath);
  return {
    ...Object.fromEntries(["HOME","USER","LOGNAME","TMPDIR","LANG","LC_ALL","LC_CTYPE","TZ"].flatMap(key => {
      const value = extra[key] || process.env[key];
      return value ? [[key,value]] : [];
    })),
    TERM: parentTerm,
    COLORTERM: process.env.COLORTERM || "truecolor",
    TERM_PROGRAM: "MicroForge",
    SHELL: DEFAULT_TERMINAL_SHELL,
    ZDOTDIR: TERMINAL_ZDOTDIR,
    HISTFILE: TERMINAL_HISTFILE,
    MICROFORGE_TERMINAL: "1",
    PATH: terminalPath
  };
}

function shellQuote(value) {
  return `'${String(value).replace(/'/g, "'\\''")}'`;
}

function ensureTerminalZdotdir(terminalPath) {
  fs.mkdirSync(TERMINAL_ZDOTDIR, { recursive: true });
  const profile = [
    "# MicroForge embedded terminal startup.",
    "# This file is generated so Finder-launched desktop sessions do not hang on user shell hooks.",
    `export PATH=${shellQuote(terminalPath)}`,
    "export TERM=xterm-256color",
    "export COLORTERM=truecolor",
    "export TERM_PROGRAM=MicroForge",
    `export HISTFILE=${shellQuote(TERMINAL_HISTFILE)}`,
    "HISTSIZE=5000",
    "SAVEHIST=5000",
    "setopt HIST_IGNORE_DUPS SHARE_HISTORY",
    "PROMPT='%n@%m %1~ %# '",
    fs.existsSync(WEBMNEM_SURFACE_COMMAND)
      ? `webmnem-surface() { ${shellQuote(WEBMNEM_SURFACE_COMMAND)} "$@"; }`
      : fs.existsSync(WEBMNEM_SURFACE_CLI)
        ? `webmnem-surface() { /usr/bin/python3 ${shellQuote(WEBMNEM_SURFACE_CLI)} "$@"; }`
      : ""
  ].join("\n") + "\n";
  fs.writeFileSync(path.join(TERMINAL_ZDOTDIR, ".zprofile"), profile, "utf8");
  fs.writeFileSync(path.join(TERMINAL_ZDOTDIR, ".zshrc"), profile, "utf8");
}

function ensureTerminalBin() {
  fs.mkdirSync(TERMINAL_BIN_DIR, { recursive: true });
  if (fs.existsSync(WEBMNEM_SURFACE_COMMAND) || fs.existsSync(WEBMNEM_SURFACE_CLI)) {
    const wrapperPath = path.join(TERMINAL_BIN_DIR, "webmnem-surface");
    const target = fs.existsSync(WEBMNEM_SURFACE_COMMAND)
      ? `${shellQuote(WEBMNEM_SURFACE_COMMAND)} "$@"`
      : `/usr/bin/python3 ${shellQuote(WEBMNEM_SURFACE_CLI)} "$@"`;
    fs.writeFileSync(wrapperPath, [
      "#!/usr/bin/env bash",
      `exec ${target}`
    ].join("\n") + "\n", "utf8");
    fs.chmodSync(wrapperPath, 0o755);
  }
}
