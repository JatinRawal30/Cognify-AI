// per-language sandbox config (LLD 8.1). Code is mounted read-only at /work, so compiled output goes to /tmp.
// timeoutMs covers compile + run. compile is kept separate so a compile error can be told apart from a crash.
export const LANGUAGES = {
    python: {
        image: 'python:3.12-alpine',
        filename: 'main.py',
        timeoutMs: 10_000,
        run: 'python3 /work/main.py',
    },
    javascript: {
        image: 'node:22-alpine',
        filename: 'main.js',
        timeoutMs: 10_000,
        run: 'node /work/main.js',
    },
    java: {
        image: 'eclipse-temurin:21-jdk-alpine',
        filename: 'Main.java', // harness declares public class Main
        timeoutMs: 15_000,
        compile: 'javac -d /tmp /work/Main.java',
        run: 'java -cp /tmp Main',
    },
    c: {
        image: 'gcc:14',
        filename: 'main.c',
        timeoutMs: 15_000,
        compile: 'gcc -O2 -o /tmp/main /work/main.c -lm',
        run: '/tmp/main',
    },
    cpp: {
        image: 'gcc:14',
        filename: 'main.cpp',
        timeoutMs: 15_000,
        compile: 'g++ -O2 -std=c++17 -o /tmp/main /work/main.cpp',
        run: '/tmp/main',
    },
};

export const SUPPORTED_LANGUAGES = Object.keys(LANGUAGES);
