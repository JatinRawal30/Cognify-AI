import { randomUUID } from 'crypto';
import mongoose from 'mongoose';
import defaults from '../../config/defaults.js';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError, UnauthorizedError } from '../../shared/errors/AppError.js';
import { bus, EVENTS } from '../../shared/events/bus.js';
import { getQuestionById } from '../questions/index.js';
import { getUserById } from '../users/index.js';
import { Session } from './sessions.model.js';
import { createSessionState, restoreSessionState, getSessionState, deleteSessionState, getActiveSessions } from './sessions.store.js';
import { createTimer, clearTimer } from './sessions.timer.js';
import { bufferTelemetry, flushSession } from './sessions.writeBuffer.js';

// one problem of an interview. onTick/onTimeout come from the socket layer so this file never touches socket.io
export async function startSession({ interviewId, problemIndex, userId, questionId, language, timeLimit, onTick, onTimeout }) {
    if (!mongoose.isValidObjectId(questionId)) throw new BadRequestError('Invalid question id', 'INVALID_ID');

    const [user, question] = await Promise.all([getUserById(userId), getQuestionById(questionId)]);
    if (!user) throw new UnauthorizedError('User no longer exists', 'USER_GONE');
    if (!question) throw new NotFoundError('Question not found', 'QUESTION_NOT_FOUND');

    const initialCode = question.canonicalSkeleton?.[language];
    if (!initialCode) throw new BadRequestError(`No ${language} version of this question`, 'LANGUAGE_UNSUPPORTED');

    // one interview at a time: each one runs a timer, snapshots and LLM calls. Checked after the awaits, right
    // before creating, so two starts at the same moment can't both pass.
    const running = getActiveSessions().find((s) => s.userId === String(user._id));
    if (running) {
        const err = new ConflictError('You already have an interview in progress', 'SESSION_ALREADY_ACTIVE');
        err.details = { sessionId: running.sessionId }; // so the client can rejoin it instead
        throw err;
    }

    const state = createSessionState({
        sessionId: randomUUID(),
        interviewId,
        problemIndex,
        userId: String(user._id),
        questionId: String(question._id),
        language,
        difficulty: question.difficulty.label,
        initialCode,
        timeLimit,
    });

    try {
        await Session.create({
            sessionId: state.sessionId,
            interviewId,
            problemIndex,
            userId: user._id,
            questionId: question._id,
            language,
            difficulty: state.difficulty,
            initialCode,
            startTime: state.startTime,
            timeLimit: state.timeLimit,
            candidate: { name: user.name, email: user.email }, // snapshot, survives a later profile edit
            live: liveOf(state),
        });
    } catch (err) {
        deleteSessionState(state.sessionId);
        throw err;
    }

    createTimer(state.sessionId, { startTime: state.startTime, timeLimit: state.timeLimit, onTick, onTimeout });
    return { state, question };
}

// --- surviving a restart ---
// Mongo already has the three big lists (the write buffer and recordRun store them). `live` is the rest of the state.
const CHECKPOINT_INTERVAL_MS = 5_000;
const liveOf = ({ lineHistory, tabEvents, submissions, ...live }) => live;

export function checkpointSessions() {
    return Promise.all(getActiveSessions().map((state) => Session.updateOne({ sessionId: state.sessionId, status: 'active' }, { $set: { live: liveOf(state) } })
        .catch((err) => console.error(`checkpoint failed for session ${state.sessionId}:`, err.message))));
}

export const startCheckpoints = () => setInterval(checkpointSessions, CHECKPOINT_INTERVAL_MS);

// before a shutdown: write everything out, so the next start can pick the interviews up again
export async function saveActiveSessions() {
    await Promise.all(getActiveSessions().map((state) => flushSession(state.sessionId)));
    await checkpointSessions();
}

// After a restart: a problem that was running goes back into memory with its clock running. The clock never stopped,
// so one that ran out while the server was down fires straight away. Returns null when there is nothing to restore.
export async function restoreSession(sessionId, { onTick, onTimeout }) {
    const doc = await Session.findOne({ sessionId, status: 'active' }).select('+live').lean();
    if (!doc?.live) return null;

    const state = restoreSessionState({
        ...doc.live,
        // Mongo stores the line numbers as strings
        lineHistory: new Map(Object.entries(doc.lineHistory ?? {}).map(([line, versions]) => [Number(line), versions])),
        tabEvents: doc.tabEvents ?? [],
        submissions: doc.allSubmissions ?? [],
    });
    createTimer(sessionId, { startTime: state.startTime, timeLimit: state.timeLimit, onTick, onTimeout });
    return state;
}

// active in Mongo but not in memory after the restore: the server died before it could be saved, or between two problems
export function interruptLostSessions() {
    return Session.updateMany(
        { status: 'active', sessionId: { $nin: getActiveSessions().map((s) => s.sessionId) } },
        { $set: { status: 'interrupted', endTime: Date.now() }, $unset: { live: 1 } },
    );
}

// every socket event about a running problem goes through this, so nobody can touch another user's session
export function getOwnedSession(sessionId, userId) {
    const state = getSessionState(sessionId);
    if (!state || state.status !== 'active') throw new NotFoundError('Session not found or already ended', 'SESSION_NOT_FOUND');
    if (state.userId !== userId) throw new ForbiddenError();
    return state;
}

// payload is validated by the socket layer before it gets here
export function applyTelemetry(state, { code, edits = [], pastes = [], lineUpdates = [], tabEvents = [] }) {
    if (code !== undefined) state.currentCode = code;

    // receivedAt is server time, so detection's 3-min window doesn't depend on the browser's clock
    const receivedAt = Date.now();
    const lineVersions = lineUpdates.map((update) => ({ ...update, receivedAt })); // stored too, so the window survives a restart
    for (const { line, ...version } of lineVersions) {
        if (!state.lineHistory.has(line)) state.lineHistory.set(line, []);
        state.lineHistory.get(line).push(version);
    }

    // moving your own code around is not worth counting; code brought in from elsewhere is
    const externalPastes = pastes.filter((p) => p.source === 'external');
    state.pasteCount += externalPastes.length;

    for (const tab of tabEvents) {
        state.tabEvents.push(tab);
        if (tab.type === 'TAB_AWAY') {
            state.tabAwayCount++;
            state.lastTabAwayTs = tab.timestamp;
        } else {
            state.tabAwayTotalMs += tab.durationMs ?? 0;
            state.lastTabAwayTs = null;
        }
    }

    flagPaste(state, externalPastes, receivedAt); // after the tab events, so a tab switch just before is known

    bufferTelemetry(state.sessionId, {
        events: [
            ...edits.map(({ timestamp, ...payload }) => ({ timestamp, type: 'EDIT', payload })),
            ...pastes.map(({ timestamp, ...payload }) => ({ timestamp, type: 'PASTE', payload })),
        ],
        lineVersions,
        tabEvents,
    });
}

// a big paste from outside the page: tell the interviewer, at most once per cooldown
function flagPaste(state, pastes, now) {
    const { minChars, cooldownMs, tabReturnWindowMs } = defaults.paste;
    const size = (p) => p.text.replace(/\s/g, '').length;
    const biggest = pastes.reduce((a, b) => (a && size(a) >= size(b) ? a : b), null);
    if (!biggest || size(biggest) < minChars) return;
    if (state.lastPasteFlagAt && now - state.lastPasteFlagAt < cooldownMs) return;
    state.lastPasteFlagAt = now;

    // both timestamps are the browser's, so they compare fine with each other
    const back = state.tabEvents.findLast((t) => t.type === 'TAB_RETURN');
    const sinceReturn = back ? biggest.timestamp - back.timestamp : null;
    const followedTabSwitch = sinceReturn !== null && sinceReturn >= 0 && sinceReturn <= tabReturnWindowMs;
    bus.emit(EVENTS.EXTERNAL_PASTE, { sessionId: state.sessionId, text: biggest.text, awayMs: followedTabSwitch ? (back.durationMs ?? 0) : null });
}

// every Run and Submit. Detection reads failureStreak / lastRunError from here.
export async function recordRun(state, { code, result, isSubmission }) {
    const submission = {
        code,
        status: result.status,
        output: result.output,
        error: result.error,
        testResults: result.testResults,
        isSubmission,
        timestamp: Date.now(),
    };

    state.currentCode = code;
    state.submissions.push(submission);
    const allPassed = result.status === 'ok' && result.passed === result.total;
    state.failureStreak = allPassed ? 0 : state.failureStreak + 1;
    state.lastRunError = result.error;
    state.lastRunTestResults = result.testResults;

    try {
        await Session.updateOne({ sessionId: state.sessionId }, { $push: { allSubmissions: submission } });
    } catch (err) {
        console.error(`could not save run for session ${state.sessionId}:`, err.message);
    }
}

// submit stops the clock when it's clicked, so the timeout can't fire while hidden tests are grading
export function stopClock(sessionId) {
    clearTimer(sessionId);
}

// safe to call twice (submit racing the timeout): only the first call does anything
export async function endSession(sessionId, status, { finalResults } = {}) {
    const state = getSessionState(sessionId);
    if (!state || state.status !== 'active') return null;

    state.status = status;
    state.endTime = Date.now();
    clearTimer(sessionId);

    await flushSession(sessionId);
    try {
        await Session.updateOne({ sessionId }, { $set: { status, endTime: state.endTime, ...(finalResults && { finalResults }) }, $unset: { live: 1 } });
    } catch (err) {
        console.error(`could not save end of session ${sessionId}:`, err.message);
    }

    deleteSessionState(sessionId);
    bus.emit(EVENTS.SESSION_ENDED, { sessionId, status, state, finalResults });
    return state;
}

// evaluation writes its result here, after the session has left memory
export function saveInterviewSummary(sessionId, interviewSummary) {
    return Session.updateOne({ sessionId }, { $set: { interviewSummary } });
}

// REST reads below come from Mongo, so they also work for ended interviews (the in-memory state is gone by then)

const isAdmin = (user) => user.role === 'admin';

// candidates see their own interviews, admins see everyone's. Not-yours is a 404, so ids can't be probed.
export async function assertCanView(sessionId, user) {
    const session = await Session.findOne({ sessionId }).select('userId').lean();
    if (!session || (!isAdmin(user) && String(session.userId) !== user.id)) {
        throw new NotFoundError('Session not found', 'SESSION_NOT_FOUND');
    }
}

export async function listSessions(user, { page, limit }) {
    const filter = isAdmin(user) ? {} : { userId: user.id };
    const [items, total] = await Promise.all([
        Session.find(filter)
            .select('sessionId questionId language difficulty status startTime endTime timeLimit candidate finalResults interviewSummary.rating')
            .populate('questionId', 'title')
            .sort({ startTime: -1 })
            .skip((page - 1) * limit)
            .limit(limit)
            .lean(),
        Session.countDocuments(filter),
    ]);
    return { items, page, limit, total };
}

// the result page. Keystroke events / line history / tab events are replay data, too heavy for this view.
export async function getSessionDetail(sessionId, user) {
    await assertCanView(sessionId, user);
    return Session.findOne({ sessionId })
        .select('-events -lineHistory -tabEvents')
        .populate('questionId', 'title fullQuestion difficulty')
        .lean();
}
