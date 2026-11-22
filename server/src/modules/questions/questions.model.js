import mongoose from 'mongoose';

const perLanguage = {
    python: String,
    javascript: String,
    java: String,
    c: String,
    cpp: String,
};

const testCaseSchema = new mongoose.Schema({
    input: { type: mongoose.Schema.Types.Mixed, required: true },
    output: { type: mongoose.Schema.Types.Mixed, required: true },
    explanation: String,
}, { _id: false });

const hintSchema = new mongoose.Schema({
    nudge: String,      // level 1
    guide: String,      // level 2
    direction: String,  // level 3
}, { _id: false });

const questionSchema = new mongoose.Schema({
    title: { type: String, required: true, trim: true, unique: true },
    fullQuestion: { type: String, required: true },
    shortDescription: String,
    difficulty: {
        label: { type: String, enum: ['easy', 'medium', 'hard'], required: true },
        numeric: Number,
    },
    concepts: [String],

    canonicalSkeleton: perLanguage,
    functionName: perLanguage,

    publicTests: [testCaseSchema],

    // never sent to the candidate
    hiddenTests: { type: [testCaseSchema], select: false },
    testHarness: { type: new mongoose.Schema(perLanguage, { _id: false }), select: false },
    hintTemplates: { type: [hintSchema], select: false },
    orderInsensitive: { type: Boolean, default: false }, // true when any order of the output is accepted (Two Sum's indices)

    constraints: {
        timeMs: Number,
        memoryMb: Number,
    },
    edgeCases: [String],
}, { timestamps: true, collection: 'questions' });

export const Question = mongoose.model('Question', questionSchema);
