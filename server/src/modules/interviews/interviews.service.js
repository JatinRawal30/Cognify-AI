import { randomUUID } from 'crypto';
import { ConflictError, NotFoundError } from '../../shared/errors/AppError.js';
import { pickRandomQuestion } from '../questions/index.js';
import { Session } from '../sessions/index.js';
import { getSolvedQuestionIds, markQuestionSolved } from '../users/index.js';
import { Interview } from './interviews.model.js';

// the problems (by difficulty, in order) and the time for each level
export const LEVELS = {
    easy: { difficulties: ['easy', 'medium'], minutes: 40 },
    medium: { difficulties: ['medium', 'medium'], minutes: 60 },
    hard: { difficulties: ['medium', 'hard'], minutes: 90 },
    extreme: { difficulties: ['hard', 'hard'], minutes: 120 },
};

// running interviews only. In memory like the session store; loadActiveInterviews brings them back after a restart.
const active = new Map(); // interviewId -> state

export const getInterviewState = (interviewId) => active.get(interviewId);
export const getActiveInterviewForUser = (userId) => [...active.values()].find((i) => i.userId === userId);
export const remainingMs = (interview) => Math.max(0, interview.startTime + interview.timeLimit - Date.now());

function assertNoActiveInterview(userId) {
    const running = getActiveInterviewForUser(userId);
    if (running) {
        const err = new ConflictError('You already have an interview in progress', 'INTERVIEW_ALREADY_ACTIVE');
        err.details = { interviewId: running.interviewId };
        throw err;
    }
}

// picks one unsolved question per slot. A solved question is never picked again; attempted ones can come back.
export async function createInterview({ userId, level, language }) {
    assertNoActiveInterview(userId);

    const solved = await getSolvedQuestionIds(userId);
    const questionIds = [];
    for (const difficulty of LEVELS[level].difficulties) {
        const id = await pickRandomQuestion(difficulty, [...solved, ...questionIds]);
        if (!id) throw new ConflictError(`You've solved every ${difficulty} problem we have. Try another level.`, 'NO_QUESTIONS_LEFT');
        questionIds.push(id);
    }

    assertNoActiveInterview(userId); // again after the awaits, so two start events at once can't both pass
    const interview = {
        interviewId: randomUUID(),
        userId,
        level,
        language,
        questionIds: questionIds.map(String),
        problemIndex: 0,
        currentSessionId: null, // null between problems
        startTime: Date.now(),
        timeLimit: LEVELS[level].minutes * 60_000,
        status: 'active',
    };
    active.set(interview.interviewId, interview);
    try {
        await Interview.create({ ...interview, sessionIds: [] });
    } catch (err) {
        active.delete(interview.interviewId);
        throw err;
    }
    return interview;
}

// after a restart: every interview Mongo still has as active, back in memory. All of its state is in the document.
export async function loadActiveInterviews() {
    const docs = await Interview.find({ status: 'active' }).lean();
    return docs.map((doc) => {
        const interview = {
            interviewId: doc.interviewId,
            userId: String(doc.userId),
            level: doc.level,
            language: doc.language,
            questionIds: doc.questionIds.map(String),
            problemIndex: Math.max(0, doc.sessionIds.length - 1),
            currentSessionId: doc.sessionIds.at(-1) ?? null,
            startTime: doc.startTime,
            timeLimit: doc.timeLimit,
            status: 'active',
        };
        active.set(interview.interviewId, interview);
        return interview;
    });
}

export async function attachSession(interview, sessionId, problemIndex) {
    interview.problemIndex = problemIndex;
    interview.currentSessionId = sessionId;
    await Interview.updateOne({ interviewId: interview.interviewId }, { $push: { sessionIds: sessionId } });
}

export async function recordSolved(interview, questionId) {
    await Promise.all([
        markQuestionSolved(interview.userId, questionId),
        Interview.updateOne({ interviewId: interview.interviewId }, { $inc: { solvedCount: 1 } }),
    ]);
}

// safe to call twice: only the first call does anything
export async function finishInterview(interview, status) {
    if (interview.status !== 'active') return false;
    interview.status = status;
    active.delete(interview.interviewId);
    try {
        await Interview.updateOne({ interviewId: interview.interviewId }, { $set: { status, endTime: Date.now() } });
    } catch (err) {
        console.error(`could not save end of interview ${interview.interviewId}:`, err.message);
    }
    return true;
}

// what the client needs to know about the interview around the current problem
export const describeInterview = (i) => ({
    interviewId: i.interviewId,
    level: i.level,
    problemIndex: i.problemIndex,
    problemCount: i.questionIds.length,
    timeLimit: i.timeLimit,
});

// REST reads below come from Mongo, so they work for finished interviews too

const isAdmin = (user) => user.role === 'admin';

export async function listInterviews(user, { page, limit }) {
    const filter = isAdmin(user) ? {} : { userId: user.id };
    const [items, total] = await Promise.all([
        Interview.find(filter)
            .select('interviewId level language status startTime endTime timeLimit solvedCount questionIds')
            .sort({ startTime: -1 })
            .skip((page - 1) * limit)
            .limit(limit)
            .lean(),
        Interview.countDocuments(filter),
    ]);
    return {
        items: items.map(({ questionIds, _id, ...rest }) => ({ ...rest, problemCount: questionIds.length })),
        page,
        limit,
        total,
    };
}

// the results page: the interview plus each problem's session (runs, final results, evaluation)
export async function getInterviewDetail(interviewId, user) {
    const interview = await Interview.findOne({ interviewId }).lean();
    // not-yours is a 404, like a missing one, so ids can't be probed
    if (!interview || (!isAdmin(user) && String(interview.userId) !== user.id)) {
        throw new NotFoundError('Interview not found', 'INTERVIEW_NOT_FOUND');
    }
    const problems = await Session.find({ interviewId })
        .select('-events -lineHistory -tabEvents')
        .populate('questionId', 'title fullQuestion difficulty')
        .sort({ problemIndex: 1 })
        .lean();
    return { ...interview, problemCount: interview.questionIds.length, problems };
}
