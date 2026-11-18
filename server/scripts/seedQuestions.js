// npm run seed:questions (safe to re-run, upserts by title)
import { readFile } from 'node:fs/promises';
import mongoose from 'mongoose';
import config from '../src/config/index.js';
import { connectDB } from '../src/shared/db/connection.js';
import { Question } from '../src/modules/questions/questions.model.js';

const questions = JSON.parse(await readFile(new URL('./data/questions.json', import.meta.url), 'utf8'));

try {
    await connectDB(config.mongoUri);
    await Question.init();

    for (const data of questions) {
        await new Question(data).validate();
        const res = await Question.updateOne({ title: data.title }, { $set: data }, { upsert: true, runValidators: true });
        console.log(`${res.upsertedCount ? 'added  ' : 'updated'} ${data.title}`);
    }
    console.log(`Done: ${questions.length} question(s) seeded.`);
} catch (err) {
    console.error('Seeding failed:', err.message);
    process.exitCode = 1;
} finally {
    await mongoose.disconnect();
}
