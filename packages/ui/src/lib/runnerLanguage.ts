export function registerBlazeRunnerLanguage(monaco: unknown): void {
  const m = monaco as {
    languages: {
      getLanguages: () => Array<{ id: string }>;
      register: (lang: { id: string; extensions?: string[]; filenames?: string[] }) => void;
      setMonarchTokensProvider: (id: string, provider: unknown) => void;
      setLanguageConfiguration: (id: string, config: unknown) => void;
    };
  };

  if (m.languages.getLanguages().some((l) => l.id === 'blazerunner')) return;

  m.languages.register({
    id: 'blazerunner',
    extensions: ['.blazerunner'],
    filenames: ['.blazerunner'],
  });

  m.languages.setLanguageConfiguration('blazerunner', {
    comments: {
      lineComment: '#',
    },
    brackets: [
      ['{', '}'],
      ['(', ')'],
      ['[', ']'],
    ],
    autoClosingPairs: [
      { open: '{', close: '}' },
      { open: '(', close: ')' },
      { open: '"', close: '"' },
      { open: "'", close: "'" },
    ],
  });

  m.languages.setMonarchTokensProvider('blazerunner', {
    keywords: ['action', 'set', 'env', 'cwd', 'run', 'try', 'call', 'if', 'else', 'echo', 'exit'],
    builtins: ['exists', 'newer', 'ok', 'failed', 'true', 'false'],
    tokenizer: {
      root: [
        [/#.*$/, 'comment'],
        [/\/\/.*$/, 'comment'],
        [/\$[a-zA-Z_][a-zA-Z0-9_]*/, 'variable'],
        [/\$\{[a-zA-Z_][a-zA-Z0-9_]*\}/, 'variable'],
        [/"([^"\\]|\\.)*"/, 'string'],
        [/'([^'\\]|\\.)*'/, 'string'],
        [/\b\d+\b/, 'number'],
        [/[{}()[\]]/, 'delimiter'],
        [/(&&|\|\||==|!=|!|=)/, 'operator'],
        [
          /[a-zA-Z_][a-zA-Z0-9_-]*/,
          {
            cases: {
              '@keywords': 'keyword',
              '@builtins': 'function',
              '@default': 'identifier',
            },
          },
        ],
      ],
    },
  });
}
