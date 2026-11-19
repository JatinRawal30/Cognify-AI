// runs untrusted code in a locked-down, throwaway docker container (LLD 8.2, 8.3)
import { spawn } from 'child_process';
import { randomUUID } from 'crypto';
import { mkdtemp, writeFile, chmod, rm } from 'fs/promises';
import { tmpdir } from 'os';
import { join } from 'path';
import { LANGUAGES } from './execution.languages.js';

const MAX_OUTPUT_BYTES = 1024 * 1024;
const COMPILE_FAILED_EXIT = 213; // our own marker, set by the shell wrapper below
const DOCKER_ERROR_EXIT = 125;   // docker couldn't start the container at all
const KILLED_EXIT = 137;         // SIGKILL: our kill, or the kernel's OOM killer
// daemon down: the CLI exits 1 (not 125) with one of these, before any candidate code has run
const DAEMON_DOWN = /failed to connect to the docker API|Cannot connect to the Docker daemon/;

// shortcut: in-process limit, fine for one server. Move to a job queue (BullMQ) when running several.
const MAX_CONCURRENT = 4;
let running = 0;
const waiting = [];

async function acquireSlot() {
    if (running < MAX_CONCURRENT) {
        running++;
        return;
    }
    await new Promise((resolve) => waiting.push(resolve)); // slot handed over by releaseSlot
}

function releaseSlot() {
    const next = waiting.shift();
    if (next) next();
    else running--;
}

function buildCommand({ compile, run }, timeoutMs) {
    const cmd = compile ? `{ ${compile} ; } >&2 || exit ${COMPILE_FAILED_EXIT}; ${run}` : run;
    // backstop inside the container: kills the code even if the host timer fires before the container exists
    const innerSecs = Math.ceil(timeoutMs / 1000) + 2;
    return ['timeout', '-s', 'KILL', String(innerSecs), 'sh', '-c', cmd];
}

function dockerArgs(name, dir, cfg) {
    return [
        'run', '--rm', '-i',
        '--name', name,
        '--network=none',
        '--memory=256m', '--memory-swap=256m', // swap = memory, so no extra swap
        '--cpus=0.5',
        '--pids-limit=50',
        '--read-only',
        '--tmpfs', '/tmp:rw,exec,size=64m',
        '--user', '65534:65534', // nobody
        '--cap-drop', 'ALL',
        '--security-opt', 'no-new-privileges',
        '-v', `${dir}:/work:ro`,
        cfg.image,
        ...buildCommand(cfg, cfg.timeoutMs),
    ];
}

function killContainer(name) {
    spawn('docker', ['kill', name], { stdio: 'ignore' }).on('error', () => {});
}

function execute(name, dir, cfg, stdin) {
    return new Promise((resolve, reject) => {
        const child = spawn('docker', dockerArgs(name, dir, cfg));
        const out = { stdout: [], stderr: [], bytes: 0 };
        let timedOut = false;
        let outputLimitExceeded = false;
        let killedByUs = false;

        const stop = () => {
            killedByUs = true;
            killContainer(name);
        };

        const timer = setTimeout(() => {
            timedOut = true;
            stop();
        }, cfg.timeoutMs);

        const collect = (stream) => (chunk) => {
            if (outputLimitExceeded) return;
            out.bytes += chunk.length;
            if (out.bytes > MAX_OUTPUT_BYTES) {
                outputLimitExceeded = true;
                stop();
                return;
            }
            out[stream].push(chunk);
        };
        child.stdout.on('data', collect('stdout'));
        child.stderr.on('data', collect('stderr'));

        child.on('error', (err) => {
            clearTimeout(timer);
            reject(err); // e.g. ENOENT: docker isn't installed or not on PATH
        });

        child.on('close', (exitCode) => {
            clearTimeout(timer);
            const stderr = Buffer.concat(out.stderr).toString('utf8');
            if ((exitCode === DOCKER_ERROR_EXIT || DAEMON_DOWN.test(stderr)) && !killedByUs) {
                return reject(new Error(`docker run failed: ${stderr.trim()}`));
            }
            resolve({
                stdout: Buffer.concat(out.stdout).toString('utf8'),
                stderr,
                exitCode,
                timedOut,
                outputLimitExceeded,
                compileError: exitCode === COMPILE_FAILED_EXIT,
                memoryLimitExceeded: exitCode === KILLED_EXIT && !killedByUs,
            });
        });

        // the program may exit without reading stdin, which makes this write fail with EPIPE
        child.stdin.on('error', () => {});
        child.stdin.end(stdin);
    });
}

export async function runInSandbox({ language, code, stdin = '' }) {
    const cfg = LANGUAGES[language];
    if (!cfg) throw new Error(`Unsupported language: ${language}`);

    await acquireSlot();
    const dir = await mkdtemp(join(tmpdir(), 'cognify-'));
    const startedAt = Date.now();
    try {
        await writeFile(join(dir, cfg.filename), code);
        await chmod(dir, 0o755); // mkdtemp makes it 700, and the container runs as nobody
        const result = await execute(`cognify-${randomUUID()}`, dir, cfg, stdin);
        return { ...result, durationMs: Date.now() - startedAt };
    } finally {
        releaseSlot();
        await rm(dir, { recursive: true, force: true });
    }
}
