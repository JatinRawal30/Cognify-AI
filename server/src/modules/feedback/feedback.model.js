import mongoose from 'mongoose';

// one document per proactive intervention
const rlFeedbackSchema = new mongoose.Schema({
    sessionId: { type: String, required: true, index: true },
    stuckIndex: Number,
    slmShouldCallLlm: Boolean,
    interviewerMessage: String,
    helpLevel: { type: Number, min: 0, max: 3 },
    candidateResponse: {
        type: String,
        enum: ['engaged', 'silent_progressed', 'silent_stuck', 'asked_more_help'],
    },
    observationWindowMs: Number,
    postOutcome: { type: String, enum: ['progressed', 'still_stuck'] },
    reward: { type: Number, enum: [-1, 0, 1] },
    stuckIndexAfter: Number,
    passRateBefore: Number, // 0-1, tests passed in the last run before the hint
    passRateAfter: Number,  // best run during the window
    weightsAtTime: [Number], // w1..w7
    thresholdAtTime: Number,
    problemDifficulty: { type: String, enum: ['easy', 'medium', 'hard'] },
    problemId: { type: mongoose.Schema.Types.ObjectId, ref: 'Question' },
    resolvedAt: Date,
}, { timestamps: { createdAt: true, updatedAt: false }, collection: 'rl_feedback' });

export const RlFeedback = mongoose.model('RlFeedback', rlFeedbackSchema);
