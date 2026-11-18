import bcrypt from 'bcrypt';
import config from '../../config/index.js';

export function hashPassword(password) {
    return bcrypt.hash(password, config.bcryptRounds);
}

export function verifyPassword(password, hash) {
    return bcrypt.compare(password, hash);
}

// so a login for an unknown email takes as long as a wrong password
const DUMMY_HASH = bcrypt.hashSync('dummy-password-for-timing', config.bcryptRounds);

export async function burnPasswordCheck(password) {
    await bcrypt.compare(password, DUMMY_HASH);
}
