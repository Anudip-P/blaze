export type RunnerIconName =
  | 'play'
  | 'hammer'
  | 'square'
  | 'terminal'
  | 'rocket'
  | 'wrench'
  | 'refresh'
  | 'bug'
  | 'package'
  | 'zap';

export type RunnerStmt =
  | { kind: 'run'; command: string; allowFail?: boolean }
  | { kind: 'echo'; message: string }
  | { kind: 'set'; name: string; value: string }
  | { kind: 'env'; name: string; value: string }
  | { kind: 'cwd'; path: string }
  | { kind: 'call'; target: string }
  | { kind: 'exit'; code: number }
  | { kind: 'if'; cond: string; thenBody: RunnerStmt[]; elseBody: RunnerStmt[] };

export interface RunnerAction {
  id: string;
  label: string;
  icon: RunnerIconName;
  commands: string[];
  body?: RunnerStmt[];
  cwd?: string;
  env?: Record<string, string>;
  killRunner?: boolean;
}

export interface BlazeRunnerConfig {
  version: number;
  name?: string;
  cwd?: string;
  vars?: Record<string, string>;
  env?: Record<string, string>;
  actions: RunnerAction[];
}

export const DEFAULT_BLAZE_RUNNER_TEMPLATE = `# Blaze Runner (.blazerunner)
set CXX = "g++"
set STD = "-std=c++20"
set OUT = "main.exe"
set SRC = "main.cpp"

action play "Run" icon=play {
  if !exists($OUT) || newer($SRC, $OUT) {
    run "$CXX $STD -o $OUT $SRC"
  }
  run "./$OUT"
}

action build "Build" icon=hammer {
  if exists("CMakeLists.txt") {
    if !exists("build") {
      run "cmake -B build"
    }
    run "cmake --build build --config Release"
  } else {
    run "$CXX $STD -o $OUT $SRC"
  }
}

action stop "Stop" icon=square kill=true {
}
`;

function stripJsonComments(input: string): string {
  let out = '';
  let inStr = false;
  let escaped = false;
  let i = 0;
  while (i < input.length) {
    const ch = input[i]!;
    const next = input[i + 1];
    if (inStr) {
      out += ch;
      if (escaped) escaped = false;
      else if (ch === '\\') escaped = true;
      else if (ch === '"') inStr = false;
      i += 1;
      continue;
    }
    if (ch === '"') {
      inStr = true;
      out += ch;
      i += 1;
      continue;
    }
    if (ch === '/' && next === '/') {
      while (i < input.length && input[i] !== '\n') i += 1;
      continue;
    }
    if (ch === '/' && next === '*') {
      i += 2;
      while (i < input.length && !(input[i] === '*' && input[i + 1] === '/')) i += 1;
      i += 2;
      continue;
    }
    out += ch;
    i += 1;
  }
  return out.replace(/,\s*([}\]])/g, '$1');
}

function defaultIconForId(id: string): RunnerIconName {
  const lower = id.toLowerCase();
  if (lower === 'play' || lower === 'run' || lower === 'start' || lower === 'dev') return 'play';
  if (lower === 'build' || lower === 'compile' || lower === 'make') return 'hammer';
  if (lower === 'stop' || lower === 'kill' || lower === 'abort') return 'square';
  if (lower === 'deploy' || lower === 'release' || lower === 'publish') return 'rocket';
  if (lower === 'debug' || lower === 'test') return 'bug';
  if (lower === 'clean' || lower === 'fix') return 'wrench';
  if (lower === 'restart' || lower === 'reload') return 'refresh';
  if (lower === 'package' || lower === 'pack') return 'package';
  return 'terminal';
}

function unquote(s: string): string {
  const t = s.trim();
  if ((t.startsWith('"') && t.endsWith('"')) || (t.startsWith("'") && t.endsWith("'"))) {
    return t.slice(1, -1);
  }
  return t;
}

function parseDslStatements(lines: string[], startIdx: number): { stmts: RunnerStmt[]; nextIdx: number } {
  const stmts: RunnerStmt[] = [];
  let i = startIdx;

  while (i < lines.length) {
    const rawLine = lines[i]!;
    const trimmed = rawLine.trim();
    if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith('//')) {
      i += 1;
      continue;
    }
    if (trimmed === '}') {
      return { stmts, nextIdx: i + 1 };
    }
    if (trimmed.startsWith('} else {') || trimmed.startsWith('else {')) {
      return { stmts, nextIdx: i };
    }

    if (trimmed.startsWith('if ') && trimmed.endsWith('{')) {
      const cond = trimmed.slice(3, -1).trim();
      const thenRes = parseDslStatements(lines, i + 1);
      i = thenRes.nextIdx;
      let elseBody: RunnerStmt[] = [];
      if (i < lines.length) {
        const maybeElse = lines[i]!.trim();
        if (maybeElse.startsWith('} else {') || maybeElse === 'else {') {
          const elseRes = parseDslStatements(lines, i + 1);
          elseBody = elseRes.stmts;
          i = elseRes.nextIdx;
        }
      }
      stmts.push({ kind: 'if', cond, thenBody: thenRes.stmts, elseBody });
      continue;
    }

    const setMatch = trimmed.match(/^(set|env)\s+([a-zA-Z_][a-zA-Z0-9_]*)\s*=\s*(.+)$/);
    if (setMatch) {
      stmts.push({
        kind: setMatch[1] as 'set' | 'env',
        name: setMatch[2]!,
        value: unquote(setMatch[3]!),
      });
      i += 1;
      continue;
    }

    if (trimmed.startsWith('try run ')) {
      stmts.push({ kind: 'run', command: unquote(trimmed.slice(8)), allowFail: true });
      i += 1;
      continue;
    }
    if (trimmed.startsWith('run ')) {
      stmts.push({ kind: 'run', command: unquote(trimmed.slice(4)), allowFail: false });
      i += 1;
      continue;
    }
    if (trimmed.startsWith('echo ')) {
      stmts.push({ kind: 'echo', message: unquote(trimmed.slice(5)) });
      i += 1;
      continue;
    }
    if (trimmed.startsWith('cwd ')) {
      stmts.push({ kind: 'cwd', path: unquote(trimmed.slice(4)) });
      i += 1;
      continue;
    }
    if (trimmed.startsWith('call ')) {
      stmts.push({ kind: 'call', target: trimmed.slice(5).trim() });
      i += 1;
      continue;
    }
    if (trimmed.startsWith('exit')) {
      const code = parseInt(trimmed.slice(4).trim() || '1', 10);
      stmts.push({ kind: 'exit', code: Number.isNaN(code) ? 1 : code });
      i += 1;
      continue;
    }

    // Fallback: treat bare line as a run command
    stmts.push({ kind: 'run', command: unquote(trimmed), allowFail: false });
    i += 1;
  }

  return { stmts, nextIdx: i };
}

function collectPreviewCommands(stmts: RunnerStmt[]): string[] {
  const out: string[] = [];
  for (const s of stmts) {
    if (s.kind === 'run') out.push(s.command);
    else if (s.kind === 'if') {
      out.push(...collectPreviewCommands(s.thenBody), ...collectPreviewCommands(s.elseBody));
    }
  }
  return out;
}

function parseDslRunner(raw: string): BlazeRunnerConfig | null {
  const lines = raw.split(/\r?\n/);
  const vars: Record<string, string> = {};
  const env: Record<string, string> = {};
  let rootCwd: string | undefined;
  const actions: RunnerAction[] = [];

  let i = 0;
  while (i < lines.length) {
    const trimmed = lines[i]!.trim();
    if (!trimmed || trimmed.startsWith('#') || trimmed.startsWith('//')) {
      i += 1;
      continue;
    }

    const setMatch = trimmed.match(/^(set|env)\s+([a-zA-Z_][a-zA-Z0-9_]*)\s*=\s*(.+)$/);
    if (setMatch) {
      if (setMatch[1] === 'set') vars[setMatch[2]!] = unquote(setMatch[3]!);
      else env[setMatch[2]!] = unquote(setMatch[3]!);
      i += 1;
      continue;
    }

    if (trimmed.startsWith('cwd ')) {
      rootCwd = unquote(trimmed.slice(4));
      i += 1;
      continue;
    }

    const actionMatch = trimmed.match(/^action\s+([a-zA-Z0-9_-]+)(?:\s+"([^"]*)")?(.*?)\s*\{$/);
    if (actionMatch) {
      const id = actionMatch[1]!;
      const label = actionMatch[2]?.trim() || id.charAt(0).toUpperCase() + id.slice(1);
      const attrs = actionMatch[3] ?? '';
      const iconMatch = attrs.match(/icon=([a-zA-Z0-9_-]+)/);
      const killMatch = attrs.match(/kill=(true|false)/);
      const icon = (iconMatch?.[1] as RunnerIconName | undefined) ?? defaultIconForId(id);
      const killRunner = killMatch ? killMatch[1] === 'true' : id.toLowerCase() === 'stop';

      const bodyRes = parseDslStatements(lines, i + 1);
      i = bodyRes.nextIdx;
      actions.push({
        id,
        label,
        icon,
        commands: collectPreviewCommands(bodyRes.stmts),
        body: bodyRes.stmts,
        cwd: rootCwd,
        env: Object.keys(env).length > 0 ? { ...env } : undefined,
        killRunner,
      });
      continue;
    }

    i += 1;
  }

  if (actions.length === 0) return null;
  return {
    version: 1,
    cwd: rootCwd,
    vars,
    env: Object.keys(env).length > 0 ? env : undefined,
    actions,
  };
}

function normalizeJsonAction(
  id: string,
  rawVal: unknown,
  rootCwd?: string,
  rootEnv?: Record<string, string>
): RunnerAction | null {
  if (typeof rawVal === 'string') {
    const cmd = rawVal.trim();
    return {
      id,
      label: id.charAt(0).toUpperCase() + id.slice(1),
      icon: defaultIconForId(id),
      commands: cmd ? [cmd] : [],
      cwd: rootCwd,
      env: rootEnv,
      killRunner: id.toLowerCase() === 'stop',
    };
  }
  if (Array.isArray(rawVal)) {
    const cmds = rawVal.filter((x): x is string => typeof x === 'string' && x.trim().length > 0);
    return {
      id,
      label: id.charAt(0).toUpperCase() + id.slice(1),
      icon: defaultIconForId(id),
      commands: cmds,
      cwd: rootCwd,
      env: rootEnv,
      killRunner: id.toLowerCase() === 'stop',
    };
  }
  if (rawVal && typeof rawVal === 'object') {
    const obj = rawVal as Record<string, unknown>;
    const rawCmds = obj.commands ?? obj.command ?? obj.cmd;
    const commands =
      typeof rawCmds === 'string'
        ? rawCmds.trim()
          ? [rawCmds.trim()]
          : []
        : Array.isArray(rawCmds)
        ? rawCmds.filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
        : [];
    const mergedEnv =
      rootEnv || (obj.env && typeof obj.env === 'object')
        ? { ...(rootEnv ?? {}), ...((obj.env as Record<string, string>) ?? {}) }
        : undefined;
    return {
      id,
      label: typeof obj.label === 'string' && obj.label.trim() ? obj.label.trim() : id.charAt(0).toUpperCase() + id.slice(1),
      icon: typeof obj.icon === 'string' ? (obj.icon as RunnerIconName) : defaultIconForId(id),
      commands,
      cwd: typeof obj.cwd === 'string' ? obj.cwd : rootCwd,
      env: mergedEnv,
      killRunner: typeof obj.killRunner === 'boolean' ? obj.killRunner : id.toLowerCase() === 'stop',
    };
  }
  return null;
}

export function parseBlazeRunner(raw: string): BlazeRunnerConfig | null {
  const trimmed = raw.trim();
  if (!trimmed) return null;

  if (!trimmed.startsWith('{')) {
    return parseDslRunner(raw);
  }

  try {
    const parsed = JSON.parse(stripJsonComments(raw)) as Record<string, unknown>;
    if (!parsed || typeof parsed !== 'object') return null;

    const rootCwd = typeof parsed.cwd === 'string' ? parsed.cwd : undefined;
    const rootEnv =
      parsed.env && typeof parsed.env === 'object' && !Array.isArray(parsed.env)
        ? (parsed.env as Record<string, string>)
        : undefined;

    const actions: RunnerAction[] = [];
    if (parsed.actions && typeof parsed.actions === 'object' && !Array.isArray(parsed.actions)) {
      for (const [id, val] of Object.entries(parsed.actions as Record<string, unknown>)) {
        const act = normalizeJsonAction(id, val, rootCwd, rootEnv);
        if (act) actions.push(act);
      }
    } else {
      const reserved = new Set(['version', 'name', 'cwd', 'env']);
      for (const [id, val] of Object.entries(parsed)) {
        if (reserved.has(id)) continue;
        const act = normalizeJsonAction(id, val, rootCwd, rootEnv);
        if (act) actions.push(act);
      }
    }

    if (actions.length === 0) return null;

    return {
      version: typeof parsed.version === 'number' ? parsed.version : 1,
      name: typeof parsed.name === 'string' ? parsed.name : undefined,
      cwd: rootCwd,
      env: rootEnv,
      actions,
    };
  } catch {
    return null;
  }
}

function interpolateDslVars(text: string, vars: Record<string, string>): string {
  return text.replace(/\$\{?([a-zA-Z_][a-zA-Z0-9_]*)\}?/g, (m, k: string) =>
    Object.prototype.hasOwnProperty.call(vars, k) ? vars[k]! : m
  );
}

function compileCond(cond: string, vars: Record<string, string>, isWindows: boolean): string {
  let expr = interpolateDslVars(cond.trim(), vars);

  if (isWindows) {
    expr = expr.replace(/!exists\(([^)]+)\)/g, (_, p: string) => `(!(Test-Path -LiteralPath "${unquote(p)}"))`);
    expr = expr.replace(/exists\(([^)]+)\)/g, (_, p: string) => `(Test-Path -LiteralPath "${unquote(p)}")`);
    expr = expr.replace(/!newer\(([^,]+),\s*([^)]+)\)/g, (_, s: string, d: string) => {
      const src = unquote(s);
      const dst = unquote(d);
      return `((Test-Path -LiteralPath "${dst}") -and ((Get-Item -LiteralPath "${src}").LastWriteTimeUtc -le (Get-Item -LiteralPath "${dst}").LastWriteTimeUtc))`;
    });
    expr = expr.replace(/newer\(([^,]+),\s*([^)]+)\)/g, (_, s: string, d: string) => {
      const src = unquote(s);
      const dst = unquote(d);
      return `((!(Test-Path -LiteralPath "${dst}")) -or ((Get-Item -LiteralPath "${src}").LastWriteTimeUtc -gt (Get-Item -LiteralPath "${dst}").LastWriteTimeUtc))`;
    });
    expr = expr.replace(/\bfailed\b/g, '($LASTEXITCODE -ne 0)');
    expr = expr.replace(/\bok\b/g, '($LASTEXITCODE -eq 0 -or $null -eq $LASTEXITCODE)');
    expr = expr.replace(/\|\|/g, ' -or ').replace(/&&/g, ' -and ').replace(/==/g, ' -eq ').replace(/!=/g, ' -ne ');
    return expr;
  }

  expr = expr.replace(/!exists\(([^)]+)\)/g, (_, p: string) => `[ ! -e "${unquote(p)}" ]`);
  expr = expr.replace(/exists\(([^)]+)\)/g, (_, p: string) => `[ -e "${unquote(p)}" ]`);
  expr = expr.replace(/!newer\(([^,]+),\s*([^)]+)\)/g, (_, s: string, d: string) => `[ -e "${unquote(d)}" -a ! "${unquote(s)}" -nt "${unquote(d)}" ]`);
  expr = expr.replace(/newer\(([^,]+),\s*([^)]+)\)/g, (_, s: string, d: string) => `[ ! -e "${unquote(d)}" -o "${unquote(s)}" -nt "${unquote(d)}" ]`);
  expr = expr.replace(/\bfailed\b/g, '[ $LAST_CODE -ne 0 ]');
  expr = expr.replace(/\bok\b/g, '[ $LAST_CODE -eq 0 ]');
  return expr;
}

function compileStmts(
  stmts: RunnerStmt[],
  allActions: RunnerAction[],
  vars: Record<string, string>,
  isWindows: boolean,
  depth = 0
): string[] {
  if (depth > 8) return [];
  const lines: string[] = [];

  for (const s of stmts) {
    if (s.kind === 'set') {
      vars[s.name] = interpolateDslVars(s.value, vars);
    } else if (s.kind === 'env') {
      const v = interpolateDslVars(s.value, vars).replace(/"/g, '\\"');
      lines.push(isWindows ? `$env:${s.name}="${v}"` : `export ${s.name}="${v}"`);
    } else if (s.kind === 'cwd') {
      const p = interpolateDslVars(s.path, vars).replace(/"/g, '\\"');
      lines.push(isWindows ? `Set-Location -LiteralPath "${p}"` : `cd "${p}" || exit 1`);
    } else if (s.kind === 'echo') {
      const m = interpolateDslVars(s.message, vars).replace(/"/g, '\\"');
      lines.push(isWindows ? `Write-Host "${m}"` : `echo "${m}"`);
    } else if (s.kind === 'exit') {
      lines.push(isWindows ? `throw "Exited with code ${s.code}"` : `exit ${s.code}`);
    } else if (s.kind === 'call') {
      const target = allActions.find((a) => a.id === s.target);
      if (target) {
        const subStmts: RunnerStmt[] =
          target.body ?? target.commands.map((c) => ({ kind: 'run', command: c, allowFail: false }));
        lines.push(...compileStmts(subStmts, allActions, { ...vars }, isWindows, depth + 1));
      }
    } else if (s.kind === 'run') {
      const cmd = interpolateDslVars(s.command, vars);
      if (isWindows) {
        lines.push(`$global:LASTEXITCODE = 0`);
        lines.push(cmd);
        if (!s.allowFail) {
          lines.push(`if ($LASTEXITCODE -ne 0 -and $null -ne $LASTEXITCODE) { throw "Command failed with exit code $LASTEXITCODE" }`);
        }
      } else {
        lines.push(cmd);
        lines.push('LAST_CODE=$?');
        if (!s.allowFail) {
          lines.push('if [ $LAST_CODE -ne 0 ]; then exit $LAST_CODE; fi');
        }
      }
    } else if (s.kind === 'if') {
      const cond = compileCond(s.cond, vars, isWindows);
      const thenLines = compileStmts(s.thenBody, allActions, { ...vars }, isWindows, depth + 1);
      const elseLines = compileStmts(s.elseBody, allActions, { ...vars }, isWindows, depth + 1);
      if (isWindows) {
        lines.push(`if (${cond}) {`);
        lines.push(...thenLines);
        if (elseLines.length > 0) {
          lines.push(`} else {`);
          lines.push(...elseLines);
        }
        lines.push(`}`);
      } else {
        lines.push(`if ${cond}; then`);
        lines.push(...thenLines);
        if (elseLines.length > 0) {
          lines.push(`else`);
          lines.push(...elseLines);
        }
        lines.push(`fi`);
      }
    }
  }

  return lines;
}

export function buildChainedCommand(
  action: RunnerAction,
  isWindows: boolean,
  config?: BlazeRunnerConfig | null,
  workspacePath?: string
): string {
  const vars: Record<string, string> = {
    OS: isWindows ? 'windows' : typeof navigator !== 'undefined' && navigator.platform.toLowerCase().includes('mac') ? 'macos' : 'linux',
    WORKSPACE: workspacePath ?? '',
    ...(config?.vars ?? {}),
  };

  const setup: string[] = [];
  if (action.cwd && action.cwd !== '.' && action.cwd.trim()) {
    const safeCwd = action.cwd.trim().replace(/"/g, '\\"');
    setup.push(isWindows ? `Set-Location -LiteralPath "${safeCwd}"` : `cd "${safeCwd}" || exit 1`);
  }
  if (action.env) {
    for (const [k, v] of Object.entries(action.env)) {
      if (!/^[a-zA-Z_][a-zA-Z0-9_]*$/.test(k)) continue;
      const safeVal = interpolateDslVars(String(v), vars).replace(/"/g, '\\"');
      setup.push(isWindows ? `$env:${k}="${safeVal}"` : `export ${k}="${safeVal}"`);
    }
  }

  const stmts: RunnerStmt[] =
    action.body ??
    action.commands.map((c) => ({ kind: 'run' as const, command: c, allowFail: false }));

  const compiled = compileStmts(stmts, config?.actions ?? [action], vars, isWindows);
  return [...setup, ...compiled].join(isWindows ? '\r\n' : '\n');
}
