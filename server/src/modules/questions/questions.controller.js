import mongoose from 'mongoose';
import * as questionsService from './questions.service.js';

export async function list(req, res) {
    const questions = await questionsService.listQuestions();
    res.json(questions);
}

export async function getById(req, res) {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) {
        return res.status(400).json({ error: 'Invalid question id' });
    }

    const question = await questionsService.getQuestionById(id);
    if (!question) {
        return res.status(404).json({ error: 'Question not found' });
    }

    res.json(question);
}
