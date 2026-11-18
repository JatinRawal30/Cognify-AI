import { User } from './users.model.js';

export function createUser({ name, email, passwordHash }) {
    return User.create({ name, email, passwordHash });
}

export function getUserById(id) {
    return User.findById(id);
}

// login only
export function getUserWithPasswordByEmail(email) {
    return User.findOne({ email: email.toLowerCase().trim() }).select('+passwordHash');
}

export function toPublicUser(user) {
    return { id: user._id, name: user.name, email: user.email, role: user.role };
}
