// per-session priority queue (LLD 5.1): one LLM call at a time per session, highest priority first
import { handleJob } from './interviewer.service.js';

export const PRIORITY = { CANDIDATE_MESSAGE: 3, CODE_RUN: 2, PASTE_DETECTED: 2, PROACTIVE_GUIDANCE: 1 };

// sessionId -> pending jobs (sorted). The entry exists while a worker is draining it, so "no entry" means idle.
// shortcut: in memory like the session store, lost on restart, move to Redis together with it
const queues = new Map();

// job: { sessionId, trigger, payload, emit }. emit({ text, trigger }) delivers the reply to the candidate.
export function enqueue(job) {
    const priority = PRIORITY[job.trigger];
    if (!priority) throw new Error(`unknown interviewer trigger: ${job.trigger}`);

    let jobs = queues.get(job.sessionId);
    const idle = !jobs;
    if (idle) {
        jobs = [];
        queues.set(job.sessionId, jobs);
    }

    // every candidate message gets an answer, but a stale run comment or a second hint is noise:
    // a new CODE_RUN / PROACTIVE replaces the waiting one, and a candidate message makes a waiting hint pointless
    const dropped = job.trigger === 'CANDIDATE_MESSAGE' ? ['PROACTIVE_GUIDANCE'] : [job.trigger];
    for (let i = jobs.length - 1; i >= 0; i--) if (dropped.includes(jobs[i].trigger)) jobs.splice(i, 1);

    jobs.push({ ...job, priority });
    jobs.sort((a, b) => b.priority - a.priority); // stable, so same priority stays first-in first-out

    if (idle) drain(job.sessionId, jobs);
}

async function drain(sessionId, jobs) {
    try {
        while (jobs.length) {
            const job = jobs.shift();
            try {
                await handleJob(job);
            } catch (err) {
                console.error(`interviewer ${job.trigger} failed for session ${sessionId}:`, err);
            }
        }
    } finally {
        queues.delete(sessionId); // empty: drop it so ended sessions don't leak
    }
}

export function pendingJobs(sessionId) {
    return queues.get(sessionId)?.map((j) => j.trigger) ?? [];
}
