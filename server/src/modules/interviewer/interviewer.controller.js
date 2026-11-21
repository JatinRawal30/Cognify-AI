import { parseOrThrow } from '../../shared/middleware/validate.js';
import { assertCanView } from '../sessions/index.js';
import { ChatLog } from './interviewer.model.js';
import { sessionParamsSchema } from './interviewer.validation.js';

// the conversation for the result page, rebuilt from ChatLog (one doc per LLM call). Guard refusals were never logged.
export async function getTranscript(req, res) {
    const { sessionId } = parseOrThrow(sessionParamsSchema, req.params);
    await assertCanView(sessionId, req.user);

    const logs = await ChatLog.find({ sessionId })
        .select('trigger userMessage extractedJson.outputChat createdAt')
        .sort({ createdAt: 1 })
        .lean();

    const messages = [];
    for (const log of logs) {
        if (log.userMessage) messages.push({ role: 'candidate', text: log.userMessage, at: log.createdAt });
        if (log.extractedJson?.outputChat) messages.push({ role: 'interviewer', text: log.extractedJson.outputChat, trigger: log.trigger, at: log.createdAt });
    }
    res.json(messages);
}
