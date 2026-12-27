import { parseOrThrow } from '../../shared/middleware/validate.js';
import { assertCanView, sessionIdSchema } from '../sessions/index.js';
import { getReplay } from './detection.trajectory.js';

export async function replay(req, res) {
    const { sessionId } = parseOrThrow(sessionIdSchema, req.params);
    await assertCanView(sessionId, req.user);
    res.json(await getReplay(sessionId));
}
