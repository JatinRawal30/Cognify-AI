import mongoose from 'mongoose';

const { ObjectId } = mongoose.Schema.Types;

// one interview = 2 problems back to back on one clock. Each problem is its own Session (interviewId links them).
const interviewSchema = new mongoose.Schema({
    interviewId: { type: String, required: true, unique: true }, // uuid
    userId: { type: ObjectId, ref: 'User', required: true, index: true },
    level: { type: String, enum: ['easy', 'medium', 'hard', 'extreme'], required: true },
    language: { type: String, enum: ['python', 'javascript', 'java', 'c', 'cpp'], required: true },
    questionIds: [{ type: ObjectId, ref: 'Question' }], // picked at the start, in order
    sessionIds: [String], // one per problem started so far
    startTime: { type: Number, required: true }, // epoch ms
    endTime: Number,
    timeLimit: { type: Number, required: true }, // ms, for the whole interview
    status: {
        type: String,
        enum: ['active', 'completed', 'timeout', 'abandoned', 'interrupted'], // completed = every problem submitted
        default: 'active',
    },
    solvedCount: { type: Number, default: 0 }, // problems submitted with every test passing
}, { timestamps: true, collection: 'interviews' });

export const Interview = mongoose.model('Interview', interviewSchema);
