import { startCoreServer } from './server.ts';

function parseArgs(argv: string[]) {
  let port = 0;
  let token: string | undefined;
  let uiDir: string | undefined;
  let workspace: string | undefined;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--port' && argv[i + 1]) {
      port = Number(argv[++i]);
    } else if (arg === '--token' && argv[i + 1]) {
      token = argv[++i];
    } else if (arg === '--ui-dir' && argv[i + 1]) {
      uiDir = argv[++i];
    } else if (arg === '--workspace' && argv[i + 1]) {
      workspace = argv[++i];
    }
  }

  return { port, token, uiDir, workspace };
}

if (import.meta.main) {
  const args = parseArgs(process.argv.slice(2));
  const instance = startCoreServer(args);
  // Emit single-line readiness marker for the Electron shell
  console.log(`BLAZE_CORE_READY ${JSON.stringify({ port: instance.port, token: instance.token })}`);

  const shutdown = () => {
    instance.stop();
    process.exit(0);
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}
