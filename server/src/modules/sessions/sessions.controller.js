import { parseOrThrow } from '../../shared/middleware/validate.js';
import * as sessionsService from './sessions.service.js';
import { listSessionsQuerySchema, sessionIdSchema } from './sessions.validation.js';

export async function list(req, res) {
    const query = parseOrThrow(listSessionsQuerySchema, req.query);
    res.json(await sessionsService.listSessions(req.user, query));
}

export async function getById(req, res) {
    const { sessionId } = parseOrThrow(sessionIdSchema, req.params);
    res.json(await sessionsService.getSessionDetail(sessionId, req.user));
}
