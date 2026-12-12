import mongoose from 'mongoose';

// one document per interviewer LLM call
const chatLogSchema = new mongoose.Schema({
    sessionId: { type: String, required: true, index: true },
    trigger: {
        type: String,
        enum: ['CANDIDATE_MESSAGE', 'CODE_RUN', 'PROACTIVE_GUIDANCE', 'PASTE_DETECTED'],
        required: true,
    },
    priority: { type: Number, enum: [1, 2, 3] },
    prompt: String,
    rawResponse: String,
    extractedJson: {
        outputChat: String, // what the candidate actually saw
    },
    helpLevel: { type: Number, min: 0, max: 3 },
    struggleScore: { type: Number, min: 0, max: 100 },
    userMessage: String, // null for system triggers
    codeSnapshot: String,
    codeBlockDetected: Boolean,
    fallbackUsed: Boolean, // LLM failed, sent the hint template
}, { timestamps: { createdAt: true, updatedAt: false }, collection: 'chat_logs' });

export const ChatLog = mongoose.model('ChatLog', chatLogSchema);
