// the worker for one queued job (LLD 5.3): build prompt → LLM → sanitize → emit → ChatLog
import defaults from '../../config/defaults.js';
import { bus, EVENTS } from '../../shared/events/bus.js';
import { generate } from '../../shared/llm/client.js';
import { getQuestionForInterviewer } from '../questions/index.js';
import { getSessionState } from '../sessions/index.js';
import { ChatLog } from './interviewer.model.js';
import { buildPrompt, HINT_KEYS, INTERVIEWER_SYSTEM_PROMPT } from './interviewer.prompts.js';
import { sanitizeOutput } from './interviewer.guard.js';

const CHAT_HISTORY_MAX = 20; // the prompt reads the last 12, a little slack
const CHAT_FALLBACK = 'Sorry, I missed that — could you say that again?';
const PASTE_FALLBACK = 'I see a block of code just landed in your editor. Can you walk me through what it does?';

// LLD 10: chat apologises, proactive sends the raw hint template, a paste still gets asked about, a run comment is simply skipped
function fallbackFor(trigger, question, helpLevel) {
    if (trigger === 'CANDIDATE_MESSAGE') return CHAT_FALLBACK;
    if (trigger === 'PASTE_DETECTED') return PASTE_FALLBACK;
    if (trigger === 'PROACTIVE_GUIDANCE') return question.hintTemplates?.[0]?.[HINT_KEYS[Math.max(helpLevel, 1) - 1]] ?? '';
    return '';
}

function remember(state, role, text) {
    state.chatHistory.push({ role, text });
    if (state.chatHistory.length > CHAT_HISTORY_MAX) state.chatHistory.splice(0, state.chatHistory.length - CHAT_HISTORY_MAX);
}

// returns what was sent ({ text, fallbackUsed, codeBlockDetected }), or null when nothing was
export async function handleJob({ sessionId, trigger, priority, payload = {}, emit }) {
    const state = getSessionState(sessionId);
    if (!state || state.status !== 'active') return null; // ended while the job was waiting

    const question = await getQuestionForInterviewer(state.questionId);
    if (!question) throw new Error(`question ${state.questionId} not found`);

    const helpLevel = payload.helpLevel ?? state.helpLevel;
    const prompt = buildPrompt(trigger, { state, question, ...payload });

    let rawResponse = null;
    let text = '';
    let codeBlockDetected = false;
    try {
        const res = await generate({ system: INTERVIEWER_SYSTEM_PROMPT, prompt, json: true, tier: 'main', maxOutputTokens: 500 });
        rawResponse = res.text;
        ({ text, codeBlockDetected } = sanitizeOutput(rawResponse));
    } catch (err) {
        console.error(`interviewer LLM failed for session ${sessionId} (${trigger}):`, err.message);
    }
    const fallbackUsed = !text; // failed call or an unusable (cut-off / empty) reply
    if (fallbackUsed) text = fallbackFor(trigger, question, helpLevel);

    // the LLM call took seconds: a reply after submit/timeout would land on a closed interview
    const sent = Boolean(text) && state.status === 'active';
    if (sent) {
        if (trigger === 'CANDIDATE_MESSAGE') remember(state, 'candidate', payload.message);
        remember(state, 'interviewer', text);
        if (trigger === 'PROACTIVE_GUIDANCE') state.observationUntil = Date.now() + defaults.interviewer.observationMs;
        emit({ text, trigger });
        if (trigger === 'PROACTIVE_GUIDANCE') {
            state.hintsGiven.push({ at: Date.now(), helpLevel });
            bus.emit(EVENTS.INTERVENTION_DELIVERED, { sessionId, text, helpLevel, stuckIndex: payload.stuckIndex, fallbackUsed });
        }
    }

    try {
        await ChatLog.create({
            sessionId,
            trigger,
            priority,
            prompt,
            rawResponse,
            extractedJson: { outputChat: sent ? text : null },
            helpLevel,
            struggleScore: state.struggleScore,
            userMessage: payload.message ?? null,
            codeSnapshot: state.currentCode,
            codeBlockDetected,
            fallbackUsed,
        });
    } catch (err) {
        console.error(`could not save chat log for session ${sessionId}:`, err.message);
    }

    return sent ? { text, fallbackUsed, codeBlockDetected } : null;
}
