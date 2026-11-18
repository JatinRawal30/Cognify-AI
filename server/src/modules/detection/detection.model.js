import mongoose from 'mongoose';

// one document per 30s analysis cycle
const snapshotSchema = new mongoose.Schema({
    sessionId: { type: String, required: true, index: true },
    code: String,
    metrics: {
        progressiveSeconds: Number,
        stuckIndex: Number, // S
        threshold: Number, // T
        avgChurnRatio: Number,
        failureStreak: Number,
        pasteCount: Number,
        tabAwayCount: Number,
        tabAwayTotalMs: Number,
        idlePercent: Number,
        undoFrequency: Number,
        keystrokeRateDrop: Number,
        sameLineOscillation: Number,
        delayOutlierFreq: Number,
    },
    prompt: String, // null if the SLM wasn't called
    systemPrompt: String,
    response: String,
    shouldCallLlm: { type: Boolean, index: true },
    reasoning: String,
    fallbackUsed: Boolean,
}, { timestamps: { createdAt: true, updatedAt: false }, collection: 'snapshots' });

export const Snapshot = mongoose.model('Snapshot', snapshotSchema);
