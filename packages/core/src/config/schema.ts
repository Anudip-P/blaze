import { z } from 'zod';

export const LanguageOverrideSchema = z.object({
  editor: z
    .object({
      tabSize: z.number().int().min(1).max(16).optional(),
      insertSpaces: z.boolean().optional(),
      wordWrap: z.enum(['off', 'on', 'wordWrapColumn', 'bounded']).optional(),
      formatOnSave: z.boolean().optional(),
    })
    .optional(),
  formatter: z
    .object({
      name: z.string(),
      args: z.array(z.string()).default([]),
    })
    .optional(),
  textReplace: z
    .array(
      z.object({
        on: z.enum(['save']),
        find: z.string(),
        replace: z.string(),
      })
    )
    .optional(),
  snippets: z.record(z.string()).optional(),
  commands: z
    .object({
      afterSave: z.array(z.string()).default([]),
    })
    .optional(),
  autocomplete: z
    .object({
      lsp: z.boolean().default(true),
    })
    .optional(),
});

export const BlazeConfigSchema = z.object({
  appearance: z
    .object({
      theme: z.string().default('Blaze@dark'),
      accent: z.string().default('#e2f87b'),
      fontUI: z.string().default('Google Sans, Product Sans, system-ui, Roboto, sans-serif'),
      fontMono: z.string().default('Google Sans Code'),
      fontSize: z.number().min(10).max(28).default(13),
      translucentSidebar: z.boolean().default(true),
      blurIntensity: z.enum(['low', 'medium', 'high']).default('high'),
      minimap: z.boolean().default(true),
      minimapRenderCharacters: z.boolean().default(true),
      iconTheme: z.enum(['material', 'minimal']).default('material'),
    })
    .default({}),
  editor: z
    .object({
      tabSize: z.number().int().min(1).max(16).default(2),
      insertSpaces: z.boolean().default(true),
      wordWrap: z.enum(['off', 'on', 'wordWrapColumn', 'bounded']).default('off'),
      fontLigatures: z.boolean().default(true),
      lineNumbers: z.enum(['on', 'off', 'relative', 'interval']).default('on'),
      cursorStyle: z.enum(['line', 'block', 'underline', 'line-thin', 'block-outline', 'underline-thin']).default('line'),
      cursorBlinking: z.enum(['blink', 'smooth', 'phase', 'expand', 'solid']).default('smooth'),
      renderWhitespace: z.enum(['none', 'boundary', 'selection', 'trailing', 'all']).default('selection'),
      bracketPairColorization: z.boolean().default(true),
      guidesIndentation: z.boolean().default(true),
      smoothScrolling: z.boolean().default(true),
      mouseWheelZoom: z.boolean().default(true),
      autoClosingBrackets: z.enum(['always', 'languageDefined', 'beforeWhitespace', 'never']).default('languageDefined'),
      autoClosingQuotes: z.enum(['always', 'languageDefined', 'beforeWhitespace', 'never']).default('languageDefined'),
      formatOnPaste: z.boolean().default(false),
      linkedEditing: z.boolean().default(true),
      folding: z.boolean().default(true),
      formatOnSave: z.boolean().default(true),
      stickyScroll: z.boolean().default(true),
      autosave: z.enum(['off', 'afterDelay', 'onFocusChange']).default('afterDelay'),
      autocomplete: z.enum(['auto', 'ctrl+space', 'off']).default('auto'),
      diagnosticsStyle: z.enum(['squiggles', 'gutter', 'none']).default('squiggles'),
      breadcrumbs: z.boolean().default(true),
    })
    .default({}),
  languages: z.record(LanguageOverrideSchema).default({}),
  terminal: z
    .object({
      profiles: z.record(z.string()).default({ default: 'auto' }),
      fontSize: z.number().min(7).max(28).default(12),
      scrollback: z.number().int().min(100).max(100000).default(5000),
    })
    .default({}),
  search: z
    .object({
      respectGitignore: z.boolean().default(true),
      followSymlinks: z.boolean().default(false),
    })
    .default({}),
  lsp: z
    .object({
      autoInstall: z.enum(['prompt', 'always', 'never']).default('prompt'),
      enabledServers: z.array(z.string()).default([]),
    })
    .default({}),
  git: z
    .object({
      enabled: z.boolean().default(true),
      blame: z.boolean().default(false),
    })
    .default({}),
  files: z
    .object({
      exclude: z.array(z.string()).default(['node_modules', '.git', 'dist', 'build']),
    })
    .default({}),
  keybindings: z.string().default('keybindings.json'),
});

export type BlazeConfig = z.infer<typeof BlazeConfigSchema>;
export const DEFAULT_CONFIG: BlazeConfig = BlazeConfigSchema.parse({});
