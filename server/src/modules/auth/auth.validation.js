import { z } from 'zod';

const email = z.string().trim().toLowerCase().pipe(z.email('Enter a valid email').max(254));

// bcrypt ignores anything past 72 bytes
const fitsBcrypt = (p) => Buffer.byteLength(p, 'utf8') <= 72;

// unknown keys like `role` get stripped
export const registerSchema = z.object({
    name: z.string().trim().min(1, 'Name is required').max(100),
    email,
    password: z.string()
        .min(8, 'Password must be at least 8 characters')
        .refine(fitsBcrypt, 'Password is too long (max 72 bytes)')
        .regex(/[a-zA-Z]/, 'Password must contain a letter')
        .regex(/[0-9]/, 'Password must contain a number'),
});

export const loginSchema = z.object({
    email,
    password: z.string().min(1, 'Password is required').refine(fitsBcrypt, 'Invalid email or password'),
});
