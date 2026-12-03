export interface LspServerDef {
  id: string;
  name: string;
  languages: string[];
  version: string;
  install:
    | { type: 'npm'; pkg: string; bin: string }
    | {
        type: 'github';
        repo: string;
        assetPatterns: Partial<Record<NodeJS.Platform, string>>;
        bin: string;
      };
  args: string[];
  transport: 'stdio';
}

export const LSP_REGISTRY: LspServerDef[] = [
  {
    id: 'typescript-language-server',
    name: 'TypeScript / JavaScript',
    languages: ['typescript', 'javascript'],
    version: '4.3.3',
    install: { type: 'npm', pkg: 'typescript-language-server typescript@5', bin: 'typescript-language-server' },
    args: ['--stdio'],
    transport: 'stdio',
  },
  {
    id: 'pyright',
    name: 'Pyright (Python)',
    languages: ['python'],
    version: '1.1.390',
    install: { type: 'npm', pkg: 'pyright', bin: 'pyright-langserver' },
    args: ['--stdio'],
    transport: 'stdio',
  },
  {
    id: 'rust-analyzer',
    name: 'rust-analyzer (Rust)',
    languages: ['rust'],
    version: 'latest',
    install: {
      type: 'github',
      repo: 'rust-lang/rust-analyzer',
      assetPatterns: {
        win32: 'rust-analyzer-x86_64-pc-windows-msvc.zip',
        darwin: 'rust-analyzer-aarch64-apple-darwin.gz',
        linux: 'rust-analyzer-x86_64-unknown-linux-gnu.gz',
      },
      bin: 'rust-analyzer',
    },
    args: [],
    transport: 'stdio',
  },
  {
    id: 'gopls',
    name: 'gopls (Go)',
    languages: ['go'],
    version: 'latest',
    install: {
      type: 'github',
      repo: 'golang/tools',
      assetPatterns: { win32: 'gopls.exe', darwin: 'gopls', linux: 'gopls' },
      bin: 'gopls',
    },
    args: ['serve'],
    transport: 'stdio',
  },
  {
    id: 'clangd',
    name: 'clangd (C/C++)',
    languages: ['c', 'cpp'],
    version: '19.1.2',
    install: {
      type: 'github',
      repo: 'clangd/clangd',
      assetPatterns: {
        win32: 'clangd-windows-*.zip',
        darwin: 'clangd-mac-*.zip',
        linux: 'clangd-linux-*.zip',
      },
      bin: 'clangd',
    },
    args: [],
    transport: 'stdio',
  },
  {
    id: 'vscode-langservers-extracted',
    name: 'JSON Language Server',
    languages: ['json'],
    version: '4.10.0',
    install: { type: 'npm', pkg: 'vscode-langservers-extracted', bin: 'vscode-json-language-server' },
    args: ['--stdio'],
    transport: 'stdio',
  },
  {
    id: 'vscode-html-language-server',
    name: 'HTML Language Server',
    languages: ['html'],
    version: '4.10.0',
    install: { type: 'npm', pkg: 'vscode-langservers-extracted', bin: 'vscode-html-language-server' },
    args: ['--stdio'],
    transport: 'stdio',
  },
  {
    id: 'vscode-css-language-server',
    name: 'CSS / SCSS Language Server',
    languages: ['css', 'scss'],
    version: '4.10.0',
    install: { type: 'npm', pkg: 'vscode-langservers-extracted', bin: 'vscode-css-language-server' },
    args: ['--stdio'],
    transport: 'stdio',
  },
  {
    id: 'marksman',
    name: 'Marksman (Markdown)',
    languages: ['markdown'],
    version: 'latest',
    install: {
      type: 'github',
      repo: 'artempyanykh/marksman',
      assetPatterns: {
        win32: 'marksman.exe',
        darwin: 'marksman-macos',
        linux: 'marksman-linux-x64',
      },
      bin: 'marksman',
    },
    args: ['server'],
    transport: 'stdio',
  },
  {
    id: 'yaml-language-server',
    name: 'YAML Language Server',
    languages: ['yaml'],
    version: '1.15.0',
    install: { type: 'npm', pkg: 'yaml-language-server', bin: 'yaml-language-server' },
    args: ['--stdio'],
    transport: 'stdio',
  },
  {
    id: 'jdtls',
    name: 'Eclipse JDT.LS (Java)',
    languages: ['java'],
    version: '1.40.0',
    install: {
      type: 'github',
      repo: 'eclipse-jdtls/eclipse.jdt.ls',
      assetPatterns: { win32: 'jdt-language-server-*.tar.gz', darwin: 'jdt-language-server-*.tar.gz', linux: 'jdt-language-server-*.tar.gz' },
      bin: 'jdtls',
    },
    args: [],
    transport: 'stdio',
  },
  {
    id: 'lua-language-server',
    name: 'Lua Language Server',
    languages: ['lua'],
    version: '3.13.2',
    install: {
      type: 'github',
      repo: 'LuaLS/lua-language-server',
      assetPatterns: {
        win32: 'lua-language-server-*-win32-x64.zip',
        darwin: 'lua-language-server-*-darwin-arm64.tar.gz',
        linux: 'lua-language-server-*-linux-x64.tar.gz',
      },
      bin: 'lua-language-server',
    },
    args: [],
    transport: 'stdio',
  },
  {
    id: 'omnisharp',
    name: 'OmniSharp (C#)',
    languages: ['csharp'],
    version: '1.39.12',
    install: {
      type: 'github',
      repo: 'OmniSharp/omnisharp-roslyn',
      assetPatterns: {
        win32: 'omnisharp-win-x64-net6.0.zip',
        darwin: 'omnisharp-osx-arm64-net6.0.tar.gz',
        linux: 'omnisharp-linux-x64-net6.0.tar.gz',
      },
      bin: 'OmniSharp',
    },
    args: ['--languageserver'],
    transport: 'stdio',
  },
  {
    id: 'bash-language-server',
    name: 'Bash Language Server',
    languages: ['shell'],
    version: '5.4.2',
    install: { type: 'npm', pkg: 'bash-language-server', bin: 'bash-language-server' },
    args: ['start'],
    transport: 'stdio',
  },
  {
    id: 'sqls',
    name: 'SQL Language Server',
    languages: ['sql'],
    version: '0.2.28',
    install: {
      type: 'github',
      repo: 'sqls-server/sqls',
      assetPatterns: {
        win32: 'sqls_*_windows_amd64.zip',
        darwin: 'sqls_*_darwin_arm64.tar.gz',
        linux: 'sqls_*_linux_amd64.tar.gz',
      },
      bin: 'sqls',
    },
    args: [],
    transport: 'stdio',
  },
  {
    id: 'dart',
    name: 'Dart / Flutter (dart language-server)',
    languages: ['dart'],
    version: 'system',
    install: {
      type: 'github',
      repo: 'dart-lang/sdk',
      assetPatterns: { win32: 'dart.exe', darwin: 'dart', linux: 'dart' },
      bin: 'dart',
    },
    args: ['language-server', '--protocol=lsp'],
    transport: 'stdio',
  },
  {
    id: 'dockerfile-language-server',
    name: 'Dockerfile Language Server',
    languages: ['dockerfile'],
    version: '0.13.0',
    install: { type: 'npm', pkg: 'dockerfile-language-server-nodejs', bin: 'docker-langserver' },
    args: ['--stdio'],
    transport: 'stdio',
  },
  {
    id: 'intelephense',
    name: 'Intelephense (PHP)',
    languages: ['php'],
    version: '1.12.6',
    install: { type: 'npm', pkg: 'intelephense', bin: 'intelephense' },
    args: ['--stdio'],
    transport: 'stdio',
  },
  {
    id: 'svelte-language-server',
    name: 'Svelte Language Server',
    languages: ['svelte'],
    version: '0.17.1',
    install: { type: 'npm', pkg: 'svelte-language-server', bin: 'svelteserver' },
    args: ['--stdio'],
    transport: 'stdio',
  },
  {
    id: 'vue-language-server',
    name: 'Vue Language Server',
    languages: ['vue'],
    version: '2.1.10',
    install: { type: 'npm', pkg: '@vue/language-server', bin: 'vue-language-server' },
    args: ['--stdio'],
    transport: 'stdio',
  },
];

export function findServersForLanguage(languageId: string): LspServerDef[] {
  return LSP_REGISTRY.filter((s) => s.languages.includes(languageId));
}
