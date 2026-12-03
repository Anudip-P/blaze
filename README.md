<div align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./applogoblaze_dark.png" />
    <source media="(prefers-color-scheme: light)" srcset="./applogoblaze_light.png" />
    <img alt="Blaze Logo" src="./applogoblaze_dark.png" width="88" />
  </picture>

  <h1>Blaze</h1>
  <p>
    <strong>A developer workbench with integrated terminal, built-in browser, focus timer, programmable task runner, and file-based visual editors.</strong>
  </p>

  <p>
    <img src="https://img.shields.io/badge/version-0.1.0-orange?style=flat-square" alt="Version 0.1.0" />
    <img src="https://img.shields.io/badge/runtime-Bun-black?style=flat-square" alt="Bun" />
    <img src="https://img.shields.io/badge/desktop-Electron-47848F?style=flat-square" alt="Electron" />
    <img src="https://img.shields.io/badge/ui-Next.js%20%2B%20Monaco-000000?style=flat-square" alt="Next.js + Monaco" />
    <img src="https://img.shields.io/badge/language-TypeScript-3178C6?style=flat-square" alt="TypeScript" />
  </p>
</div>
<br>

<p align="center">
  <img src="./github_assets/blaze_overview.png" alt="Blaze Workbench Overview" width="100%" />
</p>

---

## Why Blaze?

Why juggle multiple tools when you can work in one place and focus on productivity?

**Blaze** brings all of these workflows into a single, fast, **local-first** workspace. Every board, diagram, document, ERD, API collection, and runner script is stored as a plain file inside your repository (`.kanban`, `.canvas`, `.document`, `.erd`, `.api`, `.blazerunner`).

---

## Why Electron?

Blaze moved from Tauri to Electron to overcome WebKit's platform-specific rendering inconsistencies and performance issues. Electron provides a unified Chromium and V8 environment across Windows, macOS, and Linux, ensuring consistent behavior, smoother performance, and reliable support for complex interfaces.

---

## Core IDE Features

### Code Editor & Language Server Protocol (LSP)
- **Monaco Editor**: Multi-tab editing, split editor panes (`Ctrl/Cmd + \`), code formatting (`Shift + Alt + F`), word-wrap toggle (`Alt + Z`), go-to-line (`Ctrl/Cmd + G`), and custom syntax highlighting (including `.blazerunner` and DBML).
- **Built-in LSP Manager**: Automatically installs and manages language servers over `stdio` for diagnostics, hover info, and completions:
  - **TypeScript / JavaScript** (`typescript-language-server`)
  - **Python** (`pyright`)
  - **Rust** (`rust-analyzer`)
  - **Go** (`gopls`)
  - **C / C++** (`clangd`)
  - **Java** (`jdtls`)
  - **Lua** (`lua-language-server`)
  - **JSON, HTML, CSS / SCSS** (`vscode-langservers-extracted`)
  - **Markdown** (`marksman`)
  - **YAML** (`yaml-language-server`)

### Integrated Terminal, Built-in Browser & Previews
- **PTY Terminal**: Full interactive shell powered by `node-pty` and `xterm.js` inside the bottom panel, plus support for launching tasks in an external terminal window.
- **Internal Browser**: Preview `localhost` dev servers, read docs, or test web apps directly inside a workbench tab without switching windows.
- **Markdown Preview (Source / Split / Preview)**: Renders GFM tables, task checklists, collapsible `<details>` toggles, blockquotes, fenced code blocks, inline formatting (`bold`, `italic`, `underline`, `strikethrough`, `code`), and workspace-relative `assets/` images.
- **PDF Preview**: Open and read `.pdf` files directly inside Blaze.

<p align="center">
  <img src="./github_assets/blaze_terminal.png" alt="Blaze Integrated Terminal" width="49%" />
  <img src="./github_assets/blaze_terminal_split_mode.png" alt="Blaze Split Editor and Terminal" width="49%" />
</p>
<p align="center">
  <img src="./github_assets/blaze_internal_browser.png" alt="Blaze Built-in Browser" width="49%" />
  <img src="./github_assets/blaze_markdown.png" alt="Blaze Markdown Split Preview" width="49%" />
</p>

### Workspace, Git & Navigation
- **File Explorer**: Tree view with custom file-type icons for source files and all Blaze custom extensions.
- **Workspace Search** (`Ctrl/Cmd + Shift + F`): Fast project-wide text search with jump-to-match.
- **Git Panel**: Inspect modified files, diffs, and repository status.
- **File Timeline**: Browse local file snapshots and history.
- **Command Palette** (`Ctrl/Cmd + Shift + P` / `Ctrl/Cmd + P`): Quick file navigation and command execution.
- **Dynamic Theming**: Switch seamlessly between dark and light themes with matching app branding.

<p align="center">
  <img src="./github_assets/blaze_home.png" alt="Blaze Home Screen" width="49%" />
  <img src="./github_assets/blaze_settings.png" alt="Blaze Settings and Theme Switcher" width="49%" />
</p>

### Pomodoro & Focus Timer
Stay in flow without leaving the editor using the built-in **Pomodoro Widget** in the status bar:
- **Structured Cycles**: Alternates between **Focus** (default `25m`), **Short Break** (default `5m`), and **Long Break** (default `15m` after `4` focus sessions).
- **Live Status Bar Readout**: Always-visible countdown in the status bar with quick controls to start, pause, reset, or skip phases.
- **Customizable & Persistent**: Adjust focus, short break, long break, and cycle counts directly in the popup settings. Timer state is persisted across reloads and plays a subtle synthesized chime when a phase finishes.

<p align="center">
  <img src="./github_assets/blaze_pomodoro.png" alt="Blaze Pomodoro Focus Timer" width="100%" />
</p>

---

## File-Based Visual Editors

Create any of the following files in the Explorer (or from your terminal) and Blaze automatically opens its dedicated visual editor.

### 1. `.document` (Rich Block Document Editor, `@blaze/document`)
A structured, Notion-style block editor stored as JSON (`blaze/document`).

- **Supported Blocks**: Headings (`H1` to `H3`), Paragraphs (bold, italic, underline, strikethrough, inline code, links), Blockquotes, Bullet Lists, Numbered Lists, Checklists, Collapsible Toggle Lists, Code Blocks, Tables, Dividers, Images, Videos, and File Attachments.
- **Export to Markdown**: One-click export creates a folder named after the document, writes `<name>.md` at its root, and extracts any embedded base64 media into an `assets/` folder with clean relative links (`![alt](assets/...)`).

<p align="center">
  <img src="./github_assets/blaze_document.png" alt="Blaze Document Editor and Markdown Export" width="100%" />
</p>

---

### 2. `.canvas` (Infinite Diagram & Sketch Canvas, `@blaze/canvas`)
An infinite, grid-snapping whiteboard for architecture diagrams, flowcharts, and freehand sketches (`blaze/canvas`).

- **Elements**: Rectangles, Diamonds, Circles, Arrows, Lines, Freehand Brush strokes, Text labels, and Images.
- **Controls**: Custom stroke and fill colors, stroke width, opacity, element grouping, grid toggle, pan, and zoom.

<p align="center">
  <img src="./github_assets/blaze_canvas.png" alt="Blaze Infinite Canvas Editor" width="100%" />
</p>

---

### 3. `.kanban` (Project & Sprint Board, `@blaze/kanban`)
Track features, tasks, and bugs directly inside your repository (`blaze/kanban`).

- **Views**: Switch between **Board** view and **List** view.
- **Columns & Cards**: Customizable columns with accent colors; cards support descriptions, priorities (`low`, `medium`, `high`, `urgent`), tags, assignees, and due dates.

<p align="center">
  <img src="./github_assets/blaze_kanban.png" alt="Blaze Kanban Board" width="100%" />
</p>

---

### 4. `.erd` (Database Schema & DBML Designer, `@blaze/erd`)
Design relational database schemas visually using **DBML** (`blaze/erd`).

- **Live DBML Editor + Visual Graph**: Define `Table`, `Enum`, `indexes`, and `ref: >` foreign-key relationships in DBML and arrange tables on an interactive pan/zoom canvas.
- **PostgreSQL DDL Generation**: Right-click any table or selection to generate PostgreSQL `CREATE TABLE` DDL.

<p align="center">
  <img src="./github_assets/blaze_erd.png" alt="Blaze ERD Designer" width="100%" />
</p>

---

### 5. `.api` (Local API Client, `@blaze/api`)
A lightweight, Git-friendly REST client built right into your workspace (`blaze.api`).

- **Requests & Collections**: Organize requests into collapsible collections supporting `GET`, `POST`, `PUT`, `PATCH`, `DELETE`, `HEAD`, and `OPTIONS`.
- **Auth & Payloads**: Supports `Bearer`, `Basic`, and `API Key` (header or query) auth, URL params, headers, session cookies, and `json`, `raw`, `urlencoded`, or `multipart/form` (including file uploads).
- **Environment Variables**: Define workspace variables (`{{baseUrl}}`, `{{token}}`) directly inside the `.api` file.
- **Response Inspector**: Captures status code, headers, `Set-Cookie` values, payload size, and response time in milliseconds.

<p align="center">
  <img src="./github_assets/blaze_api.png" alt="Blaze API Client" width="100%" />
</p>

---

## Blaze Runner (`.blazerunner`)

**Blaze Runner** is a programmable, condition-aware task runner built into the workbench. Add a `.blazerunner` file to your project root to get one-click toolbar actions (`Run`, `Build`, `Stop`, `Test`, `Deploy`, etc.) with live running state.

### Language Features
- **Variables & Environment**: `set NAME = "value"` (runner variables) and `env KEY = "value"` (process environment variables), expanded with `$NAME` or `${NAME}`.
- **Working Directory**: `cwd "./path"` at the top level or inside an action.
- **Actions**: `action <id> "<Label>" icon=<icon> [kill=true] { ... }`
  - Available icons: `play`, `hammer`, `square`, `terminal`, `rocket`, `wrench`, `refresh`, `bug`, `package`, `zap`.
- **Statements**:
  - `run "<command>"`: executes a command and stops on non-zero exit.
  - `try run "<command>"`: executes a command without aborting if it fails.
  - `call <action_id>`: invokes another action.
  - `echo "<message>"`: prints a status message.
  - `exit <code>`: exits the action early with a status code.
  - `if <cond> { ... } else { ... }`: conditional branching.
- **Built-in Condition Functions & Operators**:
  - `exists("path")`: checks whether a file or directory exists.
  - `newer("src", "target")`: checks whether `src` is newer than `target` for incremental builds.
  - `ok` / `failed`: inspects the result of the previous `try run`.
  - Logical and comparison operators: `!`, `&&`, `||`, `==`, `!=`.

### Example `.blazerunner`

```blazerunner
# Blaze Runner (.blazerunner)
set ENTRY = "src/index.ts"
set OUT_BIN = "dist/auth-demo.exe"

action play "Run Server" icon=play {
  if !exists("node_modules") {
    echo "Installing dependencies..."
    run "bun install"
  }
  run "bun run $ENTRY"
}

action build "Compile Binary" icon=hammer {
  if !exists("node_modules") {
    run "bun install"
  }
  run "bun build --compile $ENTRY --outfile $OUT_BIN"
  echo "Built standalone executable at $OUT_BIN"
}

action stop "Stop" icon=square kill=true {
}
```

> **Note**: `.blazerunner` also supports JSON configuration for simple command lists if preferred.

<p align="center">
  <img src="./github_assets/blaze_runner.png" alt="Blaze Runner Overlay and Syntax Highlighting" width="100%" />
</p>

---

## Getting Started (Development & Build)

### Prerequisites
- [Bun](https://bun.sh/) (`1.x`)
- [Node.js](https://nodejs.org/) (`20+` / `22`)
- [Git](https://git-scm.com/)

### Install Dependencies
```bash
bun install
```

### Run in Development
Start the core server, UI dev server, and Electron desktop app:
```bash
bun run dev:core
bun run dev:ui
bun run dev:desktop
```

### Typecheck, Test & Build
```bash
bun run typecheck
bun --filter @blaze/core test
bun run build
```

### Package Desktop Installers
```bash
# Windows (NSIS installer, portable exe, and zip)
bun run pack:win

# macOS / Linux
bun run pack:mac
bun run pack:linux
```

---

### Feedback & Support

Found a bug, facing an issue, or have a feature request? Feel free to open an **issue** here.

For anything critical or urgent, reach out at sudarshan0sharma.mail@gmail.com.