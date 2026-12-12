import mongoose from 'mongoose';
import { Question } from './questions.model.js';

export function listQuestions() {
    return Question.find()
        .select('title shortDescription difficulty concepts')
        .sort({ 'difficulty.numeric': 1, title: 1 });
}

export function getQuestionById(id) {
    return Question.findById(id);
}

// one random question of this difficulty that isn't in excludeIds, or null if none is left
export async function pickRandomQuestion(difficulty, excludeIds) {
    const exclude = excludeIds.map((id) => new mongoose.Types.ObjectId(String(id)));
    const [picked] = await Question.aggregate([
        { $match: { 'difficulty.label': difficulty, _id: { $nin: exclude } } },
        { $sample: { size: 1 } },
        { $project: { _id: 1 } },
    ]);
    return picked?._id ?? null;
}

// server-side only: includes hidden tests and harnesses, never send this to the client
export function getQuestionForGrading(id) {
    return Question.findById(id).select('+hiddenTests +testHarness');
}

// server-side only: hint templates are for the interviewer LLM to rephrase, never sent to the client as-is
export function getQuestionForInterviewer(id) {
    return Question.findById(id).select('+hintTemplates').lean();
}
