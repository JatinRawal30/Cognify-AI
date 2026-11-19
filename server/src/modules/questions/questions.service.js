import { Question } from './questions.model.js';

export function listQuestions() {
    return Question.find()
        .select('title shortDescription difficulty concepts')
        .sort({ 'difficulty.numeric': 1, title: 1 });
}

export function getQuestionById(id) {
    return Question.findById(id);
}

// server-side only: includes hidden tests and harnesses, never send this to the client
export function getQuestionForGrading(id) {
    return Question.findById(id).select('+hiddenTests +testHarness');
}
