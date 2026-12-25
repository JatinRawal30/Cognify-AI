// one final LLM call per interview (HLD 3.9): summary, strengths, weaknesses, rating. Data-only fallback (LLD 10).
import { z } from 'zod';
import { generateJson } from '../../shared/llm/client.js';
import { getStuckTrajectory } from '../detection/index.js';
import { getQuestionById } from '../questions/index.js';
import { saveInterviewSummary } from '../sessions/index.js';
import { buildEvaluationPrompt, describeResults, EVALUATION_SYSTEM_PROMPT, RATINGS } from './evaluation.prompts.js';

const responseSchema = z.object({
    summary: z.string().min(1).max(3_000),
    strengths: z.array(z.string().max(500)).max(6),
    weaknesses: z.array(z.string().max(500)).max(6),
    rating: z.enum(RATINGS),
});

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

const passRate = (run) => {
    const tests = run?.testResults ?? [];
    return tests.length ? tests.filter((t) => t.passed).length / tests.length : 0;
};

// no LLM: a plain, conservative report from the numbers. Never "Strong Pass", that needs judgement.
export function fallbackSummary({ state, status, finalResults }) {
    const lastRun = state.submissions.at(-1);
    const rate = finalResults
        ? (finalResults.publicPassed + finalResults.hiddenPassed) / Math.max(1, finalResults.publicTotal + finalResults.hiddenTotal)
        : passRate(lastRun);
    const hints = state.hintsGiven.length;

    let rating = 'Fail';
    if (finalResults?.allPassed) rating = hints >= 2 ? 'Borderline' : 'Pass';
    else if (rate >= 0.5) rating = 'Borderline';

    const strengths = [];
    const weaknesses = [];
    if (finalResults?.allPassed) strengths.push('Wrote a solution that passed every test, including hidden ones.');
    else if (rate > 0) strengths.push(`Got part of the way: ${Math.round(rate * 100)}% of tests passing.`);
    if (!hints) strengths.push('Worked without needing unprompted hints.');
    if (status === 'timeout') weaknesses.push('Ran out of time before submitting.');
    else if (!finalResults) weaknesses.push('Left the interview before submitting.');
    if (finalResults && !finalResults.allPassed) weaknesses.push(`Hidden tests: ${finalResults.hiddenPassed}/${finalResults.hiddenTotal} passed.`);
    if (hints) weaknesses.push(`Needed ${plural(hints, 'unprompted hint')}.`);
    if (!strengths.length) strengths.push('Not enough activity to identify strengths.');

    return {
        summary: `Automatic summary, the AI evaluation was unavailable. ${describeResults(status, finalResults, lastRun)} ${plural(state.submissions.length, 'run')} in total, ${plural(hints, 'unprompted hint')}.`,
        strengths,
        weaknesses,
        rating,
        fallbackUsed: true,
    };
}

// a session that ended with untouched starter code and no runs has nothing worth an LLM call
const noAttempt = (state) => !state.submissions.length && state.currentCode.trim() === (state.initialCode ?? '').trim();

export async function generateSummary({ sessionId, status, state, finalResults }) {
    let result;
    if (noAttempt(state)) {
        result = { ...fallbackSummary({ state, status, finalResults }), summary: 'No attempt: the starter code was never changed or run.', fallbackUsed: false };
    } else {
        try {
            const [question, trajectory] = await Promise.all([getQuestionById(state.questionId), getStuckTrajectory(sessionId, state.startTime)]);
            if (!question) throw new Error(`question ${state.questionId} not found`);
            const prompt = buildEvaluationPrompt({ state, status, question, finalResults, trajectory });
            // not on the live path, so it can take longer than a chat reply
            const { data, text } = await generateJson({ system: EVALUATION_SYSTEM_PROMPT, prompt, tier: 'main', maxOutputTokens: 1_500, timeoutMs: 30_000 });
            const parsed = responseSchema.safeParse(data);
            if (!parsed.success) throw new Error(`unexpected evaluation reply: ${text.slice(0, 200)}`);
            result = { ...parsed.data, fallbackUsed: false };
        } catch (err) {
            console.error(`evaluation failed for session ${sessionId}, using data-only summary:`, err.message);
            result = fallbackSummary({ state, status, finalResults });
        }
    }

    const interviewSummary = { ...result, generatedAt: new Date() };
    try {
        await saveInterviewSummary(sessionId, interviewSummary);
    } catch (err) {
        console.error(`could not save evaluation for session ${sessionId}:`, err.message);
    }
    return interviewSummary;
}
