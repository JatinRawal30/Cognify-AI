import { parseOrThrow } from '../../shared/middleware/validate.js';
import * as service from './interviews.service.js';
import { interviewIdSchema, listInterviewsQuerySchema } from './interviews.validation.js';

export async function list(req, res) {
    const query = parseOrThrow(listInterviewsQuerySchema, req.query);
    res.json(await service.listInterviews(req.user, query));
}

export async function getById(req, res) {
    const { interviewId } = parseOrThrow(interviewIdSchema, req.params);
    res.json(await service.getInterviewDetail(interviewId, req.user));
}
