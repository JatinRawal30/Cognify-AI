import mongoose from 'mongoose';
import { BadRequestError, NotFoundError } from '../../shared/errors/AppError.js';
import * as questionsService from './questions.service.js';

export async function list(req, res) {
    const questions = await questionsService.listQuestions();
    res.json(questions);
}

export async function getById(req, res) {
    const { id } = req.params;
    if (!mongoose.isValidObjectId(id)) throw new BadRequestError('Invalid question id', 'INVALID_ID');

    const question = await questionsService.getQuestionById(id);
    if (!question) throw new NotFoundError('Question not found', 'QUESTION_NOT_FOUND');

    res.json(question);
}
