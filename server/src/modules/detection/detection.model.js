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
    zone: { type: String, enum: ['calm', 'warm', 'breach'] },
    blockedBy: { type: String, enum: ['grace', 'observation', 'cooldown'] }, // why we held back, if we did
    helpLevel: Number,
    prompt: String, // null if the SLM wasn't called
    systemPrompt: String,
    response: String,
    shouldCallLlm: { type: Boolean, index: true },
    reasoning: String,
    fallbackUsed: Boolean,
}, { timestamps: { createdAt: true, updatedAt: false }, collection: 'snapshots' });

// ~90 snapshots per interview, each with the full code: expire them so they don't fill the database.
// The evaluation reads them right when the interview ends, long before this.
snapshotSchema.index({ createdAt: 1 }, { expireAfterSeconds: 30 * 24 * 60 * 60 });

export const Snapshot = mongoose.model('Snapshot', snapshotSchema);
