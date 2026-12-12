import { loadConfig } from './config';
import { startScheduler } from './pending/scheduler';
import { composeApp } from './compose';

// Starts the server. The wiring itself is in compose.ts, where it is tested; this file only runs it
// (excluded from coverage, see docs/testing.md).
const config = loadConfig(process.env);
const { app, pipeline, logger } = await composeApp(config);
startScheduler(pipeline, (err) => logger.error({ err, event: 'scheduler-tick-failed' }));
await app.listen({ host: process.env.HOST ?? '127.0.0.1', port: Number(process.env.PORT ?? 8787) });
