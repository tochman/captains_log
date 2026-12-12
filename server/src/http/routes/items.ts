import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { ApproveRequest, TranscriptRequest } from '@captains-log/shared';
import { HttpError } from '../../errors';
import type { Pipeline } from '../../pending/pipeline';
import { AUDIO_MAX_BYTES } from '../../pending/blobs';

const Params = z.object({ id: z.uuidv4() });
const Discard = z.object({ confirm: z.literal(true) });

const invalid = () => new HttpError(400, { error: { code: 'VALIDATION', message: 'The request was not valid.', action: 'NONE' } });
function parse<T>(schema: z.ZodType<T>, value: unknown): T {
  const r = schema.safeParse(value);
  if (!r.success) throw invalid();
  return r.data;
}

/** contracts/http-api.md § Pending items. */
export function registerItemRoutes(app: FastifyInstance, pipeline: Pipeline) {
  app.addContentTypeParser(/^audio\/|^application\/octet-stream/, { parseAs: 'buffer', bodyLimit: AUDIO_MAX_BYTES }, (_req, body, done) => done(null, body));

  app.put('/api/items/:id/audio', async (req, reply) => {
    const { id } = parse(Params, req.params);
    if (!Buffer.isBuffer(req.body) || req.body.length === 0) throw invalid();
    return reply.code(202).send(pipeline.receiveAudio(id, req.body));
  });

  // The phone transcribed on its own (spec 007). The text is validated and stored, never logged.
  app.put('/api/items/:id/transcript', async (req, reply) => {
    const { id } = parse(Params, req.params);
    const { text } = parse(TranscriptRequest, req.body);
    return reply.code(202).send(pipeline.receiveTranscript(id, text));
  });

  app.get('/api/items/:id', async (req) => pipeline.status(parse(Params, req.params).id));

  app.get('/api/items', async () => pipeline.list());

  app.post('/api/items/:id/retry', async (req, reply) => reply.code(202).send(pipeline.retry(parse(Params, req.params).id)));

  app.get('/api/items/:id/discard-preview', async (req) => pipeline.discardPreview(parse(Params, req.params).id));

  app.get('/api/items/:id/review', async (req) => pipeline.review(parse(Params, req.params).id));

  app.post('/api/items/:id/approve', async (req, reply) => {
    const { id } = parse(Params, req.params);
    const { text, journalDate } = parse(ApproveRequest, req.body);
    return reply.code(202).send(await pipeline.approve(id, text, journalDate));
  });

  app.delete('/api/items/:id', async (req, reply) => {
    const { id } = parse(Params, req.params);
    parse(Discard, req.body ?? {});
    pipeline.discard(id);
    return reply.code(204).send();
  });
}
