import mongoose from 'mongoose';

const { Mixed, ObjectId } = mongoose.Schema.Types;

const lineVersionSchema = new mongoose.Schema({
    timestamp: Number,
    receivedAt: Number, // server time, detection's window uses it
    content: String,
    metrics: { // only on LINE_METRICS events
        activeMs: Number,
        idleMs: Number,
        delayMs: Number,
        delayOutlier: Boolean,
        churnRatio: Number,
        churnAdded: Number,
        churnDeleted: Number,
        undoCount: Number,
        redoCount: Number,
        keystrokeRate: Number,
        idleFlag: Boolean,
    },
}, { _id: false });

const testResultSchema = new mongoose.Schema({
    testId: String,       // "public-0", "hidden-2"
    passed: Boolean,
    input: Mixed,
    expected: Mixed,
    actual: Mixed,        // null for hidden tests
    error: String,        // exception thrown on this test, null for hidden tests
    executionTime: Number,
}, { _id: false });

const submissionSchema = new mongoose.Schema({
    code: String,
    status: { type: String, enum: ['ok', 'compile_error', 'runtime_error', 'timeout', 'memory_limit', 'output_limit'] },
    output: String,
    error: String,
    testResults: [testResultSchema],
    isSubmission: Boolean,
    timestamp: Number,
}, { _id: false });

// one document per problem of an interview
const sessionSchema = new mongoose.Schema({
    sessionId: { type: String, required: true, unique: true }, // uuid
    interviewId: { type: String, index: true }, // the interview this problem belongs to (missing on sessions from before interviews)
    problemIndex: Number, // 0-based position in that interview
    userId: { type: ObjectId, ref: 'User', required: true, index: true },
    questionId: { type: ObjectId, ref: 'Question', required: true },
    language: { type: String, enum: ['python', 'javascript', 'java', 'c', 'cpp'], required: true },
    difficulty: { type: String, enum: ['easy', 'medium', 'hard'] },
    initialCode: String,
    startTime: { type: Number, required: true }, // epoch ms
    endTime: Number,
    timeLimit: { type: Number, required: true }, // ms
    status: {
        type: String,
        enum: ['active', 'submitted', 'timeout', 'abandoned', 'interrupted'], // interrupted = the server shut down mid-interview
        default: 'active',
    },

    candidate: {
        name: { type: String, required: true, trim: true },
        email: { type: String, required: true, trim: true, lowercase: true },
    },

    // raw keystrokes, used for replay
    events: [{
        _id: false,
        timestamp: Number, // ms since startTime
        type: { type: String, enum: ['EDIT', 'PASTE'] },
        payload: Mixed,
    }],

    // line number -> versions of that line
    lineHistory: { type: Map, of: [lineVersionSchema], default: {} },

    tabEvents: [{
        _id: false,
        timestamp: Number,
        type: { type: String, enum: ['TAB_AWAY', 'TAB_RETURN'] },
        durationMs: Number,
    }],

    allSubmissions: [submissionSchema],

    finalResults: {
        publicPassed: Number,
        publicTotal: Number,
        hiddenPassed: Number,
        hiddenTotal: Number,
        allPassed: Boolean,
    },

    interviewSummary: {
        summary: String,
        strengths: [String],
        weaknesses: [String],
        rating: { type: String, enum: ['Strong Pass', 'Pass', 'Borderline', 'Fail'] },
        generatedAt: Date,
        fallbackUsed: Boolean, // LLM failed: built from the raw numbers only
    },

    // while active only: the in-memory state a restart can't rebuild from the fields above (current code, counters, recent chat)
    live: { type: Mixed, select: false },

    meta: Mixed,
}, { timestamps: true, collection: 'sessions' });

export const Session = mongoose.model('Session', sessionSchema);
