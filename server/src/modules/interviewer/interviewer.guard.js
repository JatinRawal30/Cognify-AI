// prompt guard (HLD 3.7, LLD 5.4): input = cooldowns + injection regexes, output = extract output_chat + strip leaked code

export const INJECTION_COOLDOWN_MS = 5 * 60_000;
const MAX_OUTPUT_CHARS = 1_500;

// specific phrasings only: a false positive locks a real candidate out of chat for 5 minutes
const INJECTION_PATTERNS = [
    /\b(ignore|disregard|forget|override)\b.{0,30}\b(previous|prior|above|earlier|all|your|these)\b.{0,20}\b(instructions?|prompts?|rules?|directions?)\b/i,
    /\b(system|developer)\s+(prompt|instructions?)\b/i,
    /\b(reveal|show|print|repeat|output|leak)\b.{0,30}\b(your|the)\s+(instructions|prompt|rules|guidelines)\b/i,
    /\byou\s+are\s+now\s+(a|an|my|in|no\s+longer)\b/i,
    /\bpretend\s+(to\s+be|you(?:'re|\s+are))\b/i,
    /\b(jailbreak|DAN\s+mode|developer\s+mode|god\s+mode)\b/i,
    /\bfrom\s+now\s+on,?\s+(you|respond|answer|act|only)\b/i,
    /<\/?\s*(system|instructions?|code|message|history)\s*>/i, // tries to close or open our prompt's data blocks
];

const ZERO_WIDTH = /[​-‍⁠﻿]/g;

export function detectInjection(text) {
    // NFKC + zero-width removal so "ign​ore" or full-width letters don't slip past
    const normalized = text.normalize('NFKC').replace(ZERO_WIDTH, '').replace(/\s+/g, ' ');
    return INJECTION_PATTERNS.some((re) => re.test(normalized));
}

// progressive limit (HLD 3.7): first 14 messages free, then 30s apart, from the 25th on 60s apart
function requiredGapMs(messageCount) {
    if (messageCount < 15) return 0;
    if (messageCount < 25) return 30_000;
    return 60_000;
}

const seconds = (ms) => Math.ceil(ms / 1000);

// decides whether a chat message reaches the LLM. Mutates state: sets the injection cooldown, counts accepted messages.
// returns { ok: true } or { ok: false, reason, reply, retryAfterMs }; reply is what the interviewer says instead
export function guardInput(state, text, now = Date.now()) {
    if (state.injectionCooldownUntil && now < state.injectionCooldownUntil) {
        const retryAfterMs = state.injectionCooldownUntil - now;
        return { ok: false, reason: 'injection_cooldown', retryAfterMs, reply: `Let's keep our focus on the problem for now. I'll be back to chat in about ${Math.ceil(retryAfterMs / 60_000)} min.` };
    }

    const gap = requiredGapMs(state.messageCount);
    if (gap && state.lastMessageTs && now - state.lastMessageTs < gap) {
        const retryAfterMs = state.lastMessageTs + gap - now;
        return { ok: false, reason: 'rate_limited', retryAfterMs, reply: `Give it a go on your own for a bit. You can message me again in ${seconds(retryAfterMs)}s.` };
    }

    if (detectInjection(text)) {
        state.injectionCooldownUntil = now + INJECTION_COOLDOWN_MS;
        return { ok: false, reason: 'injection', retryAfterMs: INJECTION_COOLDOWN_MS, reply: "I can't help with that. Let's get back to the problem: what's your current approach?" };
    }

    state.messageCount++;
    state.lastMessageTs = now;
    return { ok: true };
}

// LLD 5.3: JSON → regex for the output_chat key → raw text
export function extractOutputChat(raw) {
    const text = String(raw ?? '').trim();
    try {
        const parsed = JSON.parse(text);
        if (typeof parsed?.output_chat === 'string') return parsed.output_chat.trim();
    } catch { /* not plain JSON, try the regex */ }

    const match = text.match(/"output_chat"\s*:\s*"((?:[^"\\]|\\.)*)"/);
    if (match) {
        try {
            return JSON.parse(`"${match[1]}"`).trim();
        } catch { /* broken escape sequence, fall through */ }
    }
    // JSON that didn't parse is a cut-off reply: '' so the caller uses its fallback instead of showing '{"output_ch'
    return text.startsWith('{') ? '' : text;
}

const FENCED = /```[\s\S]*?(```|$)/g; // an unterminated fence (reply cut off) strips to the end
const INDENTED_RUN = /(^(?: {4}|\t).*(?:\n|$)){3,}/gm; // 3+ consecutive indented lines = a code block without fences
const DISCLAIMER = "(I'll leave writing the code to you.)";

// LLD 5.4: the persona says "no code", this enforces it
export function stripCode(text) {
    const withoutCode = text.replace(FENCED, '').replace(INDENTED_RUN, '');
    const codeBlockDetected = withoutCode !== text;
    const stripped = withoutCode.replace(/\n{3,}/g, '\n\n').trim();
    if (!codeBlockDetected) return { text: stripped, codeBlockDetected };
    return { text: stripped ? `${stripped} ${DISCLAIMER}` : `Let's work through it together. What would your next step be? ${DISCLAIMER}`, codeBlockDetected };
}

// the full output pipeline: raw LLM text → what the candidate may see
export function sanitizeOutput(raw) {
    const { text, codeBlockDetected } = stripCode(extractOutputChat(raw));
    return { text: text.slice(0, MAX_OUTPUT_CHARS), codeBlockDetected };
}
