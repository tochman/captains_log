import { logSink } from '../setup/log-leak';
import type { FastifyInstance } from 'fastify';
import { openDb } from '../../src/db';
import { createSessionStore } from '../../src/auth/sessions';
import { buildApp } from '../../src/http/app';
import { createLogger } from '../../src/log';

export async function buildTestApp(register?: (app: FastifyInstance) => void) {
  const db = openDb(':memory:');
  const sessions = createSessionStore(db, () => new Date());
  const app = await buildApp({ sessions, logger: createLogger(logSink), register });
  const { token } = sessions.create();
  return { app, db, sessions, ownerCookie: `cl_session=${token}` };
}
