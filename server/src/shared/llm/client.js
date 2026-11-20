// the one LLM client (Gemini). Detection, interviewer and evaluation all call through here.
import config from '../../config/index.js';

const API = 'https://generativelanguage.googleapis.com/v1beta/models';

export class LlmError extends Error {
    constructor(message, { retryable = false, status } = {}) {
        super(message);
        this.name = 'LlmError';
        this.retryable = retryable; // worth trying the fallback model
        this.status = status;
    }
}

async function callModel(model, { system, prompt, json, maxOutputTokens, timeoutMs }) {
    let res;
    try {
        res = await fetch(`${API}/${model}:generateContent`, {
            method: 'POST',
            // key in a header, not the URL, so it never ends up in a request log
            headers: { 'x-goog-api-key': config.llm.apiKey, 'content-type': 'application/json' },
            body: JSON.stringify({
                systemInstruction: { parts: [{ text: system }] },
                contents: [{ role: 'user', parts: [{ text: prompt }] }],
                generationConfig: {
                    maxOutputTokens,
                    // Gemini 3 thinks by default and thinking tokens count toward maxOutputTokens: replies got cut off mid-JSON
                    thinkingConfig: { thinkingLevel: 'minimal' },
                    ...(json && { responseMimeType: 'application/json' }),
                },
            }),
            signal: AbortSignal.timeout(timeoutMs),
        });
    } catch (err) {
        const timedOut = err.name === 'TimeoutError';
        throw new LlmError(timedOut ? `${model} timed out after ${timeoutMs}ms` : `${model} unreachable: ${err.message}`, { retryable: true });
    }

    const body = await res.json().catch(() => ({}));
    if (!res.ok) {
        // 404 retired model, 429 rate limit, 5xx overload: another model may work. 400/401/403 mean our request or key is wrong.
        const retryable = res.status === 404 || res.status === 429 || res.status >= 500;
        throw new LlmError(`${model} HTTP ${res.status}: ${body.error?.message ?? 'no message'}`, { retryable, status: res.status });
    }

    const candidate = body.candidates?.[0];
    const text = candidate?.content?.parts?.map((p) => p.text ?? '').join('') ?? '';
    if (!text) {
        const why = body.promptFeedback?.blockReason ?? candidate?.finishReason ?? 'empty response';
        throw new LlmError(`${model} returned no text (${why})`, { retryable: true });
    }
    return { text, model, finishReason: candidate.finishReason, tokens: body.usageMetadata?.totalTokenCount };
}

// tries each model in order and moves on only for errors another model could fix
export async function generate({ system, prompt, json = false, tier = 'fast', maxOutputTokens = 500, timeoutMs = config.llm.timeoutMs }) {
    if (!config.llm.apiKey) throw new LlmError('GEMINI_API_KEY is not set');

    const { fastModel, mainModel } = config.llm;
    const models = tier === 'fast' ? [fastModel, mainModel] : [mainModel, fastModel];

    let lastError;
    for (const model of models) {
        try {
            return await callModel(model, { system, prompt, json, maxOutputTokens, timeoutMs });
        } catch (err) {
            lastError = err;
            if (!err.retryable) break;
        }
    }
    throw lastError;
}

export async function generateJson(options) {
    const result = await generate({ ...options, json: true });
    try {
        return { ...result, data: JSON.parse(result.text) };
    } catch {
        // usually means maxOutputTokens cut the JSON off mid-way
        throw new LlmError(`${result.model} returned invalid JSON (finishReason ${result.finishReason})`);
    }
}
