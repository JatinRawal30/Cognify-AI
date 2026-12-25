import { User } from './users.model.js';

export function createUser({ name, email, passwordHash }) {
    return User.create({ name, email, passwordHash });
}

export function getUserById(id) {
    return User.findById(id);
}

export function markQuestionSolved(userId, questionId) {
    return User.updateOne({ _id: userId }, { $addToSet: { solvedQuestions: questionId } });
}

export async function getSolvedQuestionIds(userId) {
    const user = await User.findById(userId).select('solvedQuestions').lean();
    return user?.solvedQuestions ?? [];
}

export function getUserByEmail(email) {
    return User.findOne({ email });
}

export function setPasswordHash(userId, passwordHash) {
    return User.updateOne({ _id: userId }, { $set: { passwordHash } });
}

// login only
export function getUserWithPasswordByEmail(email) {
    return User.findOne({ email: email.toLowerCase().trim() }).select('+passwordHash');
}

export function toPublicUser(user) {
    return { id: user._id, name: user.name, email: user.email, role: user.role };
}
