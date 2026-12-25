import { getServerConfig } from './config.js';
import { createServerApp } from './app.js';
import { logger } from './services/logger.js';

async function main() {
  const config = getServerConfig();
  const ctx = await createServerApp({ config });

  await ctx.app.listen({
    host: config.host,
    port: config.port,
  });

  logger.info('Server', `Kazumi Web server listening at http://${config.host}:${config.port}`);

  const shutdown = async () => {
    logger.info('Server', 'Shutting down gracefully...');
    await ctx.close();
    process.exit(0);
  };

  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

main().catch((err) => {
  console.error('Failed to start Kazumi Web server:', err);
  process.exit(1);
});
