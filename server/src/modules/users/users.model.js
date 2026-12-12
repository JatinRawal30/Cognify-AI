import mongoose from 'mongoose';

const userSchema = new mongoose.Schema({
    name: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, trim: true, lowercase: true },
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: ['candidate', 'admin'], default: 'candidate' },
    solvedQuestions: [{ type: mongoose.Schema.Types.ObjectId, ref: 'Question' }], // passed every test; never picked again
}, { timestamps: true, collection: 'users' });

export const User = mongoose.model('User', userSchema);
