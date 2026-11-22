// builds the starter code + test harness for every language from one typed signature:
//   { fn: 'twoSum', params: [['nums', 'int[]'], ['target', 'int']], returns: 'int[]' }
// Types: int, bool, double (return only), string, int[], int[][], string[] (param only).
// The harness reads the tests as JSON on stdin and prints [{ output, error, time_ms }, ...] once, on the last line.
import { readFileSync } from 'node:fs';

const prelude = (ext) => readFileSync(new URL(`./prelude.${ext}`, import.meta.url), 'utf8');
const PRELUDE = { c: prelude('c'), cpp: prelude('cpp'), java: prelude('java') };

export const snake = (name) => name.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);

const PY = { int: 'int', bool: 'bool', double: 'float', string: 'str', 'int[]': 'list[int]', 'int[][]': 'list[list[int]]', 'string[]': 'list[str]' };
const JS = { int: 'number', bool: 'boolean', double: 'number', string: 'string', 'int[]': 'number[]', 'int[][]': 'number[][]', 'string[]': 'string[]' };
const JAVA = { int: 'int', bool: 'boolean', double: 'double', string: 'String', 'int[]': 'int[]', 'int[][]': 'int[][]', 'string[]': 'String[]' };
const JAVA_DEFAULT = { int: '0', bool: 'false', double: '0.0', string: '""', 'int[]': 'new int[0]', 'int[][]': 'new int[0][]' };
const JAVA_READ = { int: 'cgInt', string: '(String)', 'int[]': 'cgInts', 'int[][]': 'cgMat', 'string[]': 'cgStrs' };
const CPP_PARAM = { int: 'int', string: 'string', 'int[]': 'vector<int>&', 'int[][]': 'vector<vector<int>>&', 'string[]': 'vector<string>&' };
const CPP_RET = { int: 'int', bool: 'bool', double: 'double', string: 'string', 'int[]': 'vector<int>', 'int[][]': 'vector<vector<int>>' };
const CPP_TYPE = { int: 'int', string: 'std::string', 'int[]': 'std::vector<int>', 'int[][]': 'std::vector<std::vector<int>>', 'string[]': 'std::vector<std::string>' };
const CPP_READ = { int: 'cg_int', string: '', 'int[]': 'cg_ints', 'int[][]': 'cg_mat', 'string[]': 'cg_strs' };
const CPP_DEFAULT = { int: '0', bool: 'false', double: '0.0', string: '""', 'int[]': '{}', 'int[][]': '{}' };

// C follows the usual judge conventions: arrays come with their sizes, returned arrays report theirs through pointers
const C_PARAMS = {
    int: (n) => [`int ${n}`],
    string: (n) => [`char* ${n}`],
    'int[]': (n) => [`int* ${n}`, `int ${n}Size`],
    'string[]': (n) => [`char** ${n}`, `int ${n}Size`],
    'int[][]': (n) => [`int** ${n}`, `int ${n}Size`, `int* ${n}ColSize`],
};
const C_RET = { int: 'int', bool: 'bool', double: 'double', string: 'char*', 'int[]': 'int*', 'int[][]': 'int**' };
const C_RET_PARAMS = { 'int[]': ['int* returnSize'], 'int[][]': ['int* returnSize', 'int** returnColumnSizes'] };
const C_DEFAULT = {
    int: 'return 0;', bool: 'return false;', double: 'return 0.0;', string: 'return "";',
    'int[]': '*returnSize = 0;\n    return NULL;',
    'int[][]': '*returnSize = 0;\n    *returnColumnSizes = NULL;\n    return NULL;',
};

function checkSignature({ fn, params, returns }) {
    if (!/^[a-z][A-Za-z0-9]*$/.test(fn)) throw new Error(`bad function name ${fn}`);
    for (const [name, type] of params) {
        if (!JAVA_READ[type]) throw new Error(`${fn}: unsupported param type ${type} for ${name}`);
    }
    if (!JAVA_DEFAULT[returns]) throw new Error(`${fn}: unsupported return type ${returns}`);
}

export function skeletons(sig) {
    checkSignature(sig);
    const { fn, params, returns } = sig;
    const names = params.map(([n]) => n);
    const cParams = [...params.flatMap(([n, t]) => C_PARAMS[t](n)), ...(C_RET_PARAMS[returns] ?? [])];

    return {
        python: `def ${snake(fn)}(${params.map(([n, t]) => `${snake(n)}: ${PY[t]}`).join(', ')}) -> ${PY[returns]}:\n    # Write your solution here\n    pass\n`,
        javascript: `/**\n${params.map(([n, t]) => ` * @param {${JS[t]}} ${n}\n`).join('')} * @return {${JS[returns]}}\n */\nfunction ${fn}(${names.join(', ')}) {\n    // Write your solution here\n}\n`,
        java: `import java.util.*;\n\nclass Solution {\n    public ${JAVA[returns]} ${fn}(${params.map(([n, t]) => `${JAVA[t]} ${n}`).join(', ')}) {\n        // Write your solution here\n        return ${JAVA_DEFAULT[returns]};\n    }\n}\n`,
        c: `#include <stdio.h>\n#include <stdlib.h>\n#include <string.h>\n#include <stdbool.h>\n\n${C_RET[returns]} ${fn}(${cParams.join(', ')}) {\n    // Write your solution here\n    ${C_DEFAULT[returns]}\n}\n`,
        cpp: `#include <algorithm>\n#include <climits>\n#include <map>\n#include <queue>\n#include <set>\n#include <stack>\n#include <string>\n#include <unordered_map>\n#include <unordered_set>\n#include <vector>\nusing namespace std;\n\nclass Solution {\npublic:\n    ${CPP_RET[returns]} ${fn}(${params.map(([n, t]) => `${CPP_PARAM[t]} ${n}`).join(', ')}) {\n        // Write your solution here\n        return ${CPP_DEFAULT[returns]};\n    }\n};\n`,
    };
}

export function harnesses(sig) {
    checkSignature(sig);
    const { fn, params, returns } = sig;
    const key = (n) => JSON.stringify(n);

    const python = `import json as _json, sys as _sys, time as _time
_sys.setrecursionlimit(10000)
_tests = _json.loads(_sys.stdin.read())
_results = []
for _t in _tests:
    try:
        _s = _time.time()
        _out = ${snake(fn)}(${params.map(([n]) => `_t[${key(n)}]`).join(', ')})
        _results.append({'output': _out, 'error': None, 'time_ms': round((_time.time() - _s) * 1000)})
    except Exception as _e:
        _results.append({'output': None, 'error': f'{type(_e).__name__}: {_e}', 'time_ms': 0})
print('\\n' + _json.dumps(_results))
`;

    const javascript = `;(() => {
    const tests = JSON.parse(require('fs').readFileSync(0, 'utf8'));
    const results = tests.map((t) => {
        try {
            const s = Date.now();
            const out = ${fn}(${params.map(([n]) => `t[${key(n)}]`).join(', ')});
            return { output: out === undefined ? null : out, error: null, time_ms: Date.now() - s };
        } catch (e) {
            return { output: null, error: String(e && e.message ? e.message : e), time_ms: 0 };
        }
    });
    process.stdout.write('\\n' + JSON.stringify(results) + '\\n');
})();
`;

    const javaArgs = params.map(([n, t], i) => `${JAVA[t]} a${i} = ${JAVA_READ[t]}(t.get(${key(n)}));`).join(' ');
    const java = `public class Main {
${PRELUDE.java}
    @SuppressWarnings("unchecked")
    public static void main(String[] args) throws Exception {
        java.util.List<Object> tests = cgTests();
        StringBuilder sb = new StringBuilder();
        for (int i = 0; i < tests.size(); i++) {
            java.util.Map<String, Object> t = (java.util.Map<String, Object>) tests.get(i);
            try {
                ${javaArgs}
                long s = System.nanoTime();
                ${JAVA[returns]} out = new Solution().${fn}(${params.map((_, i) => `a${i}`).join(', ')});
                cgOk(sb, i, cgSer(out), (System.nanoTime() - s) / 1_000_000);
            } catch (Throwable e) {
                cgErr(sb, i, e);
            }
        }
        cgFinish(sb);
    }
}
`;

    const cppArgs = params.map(([n, t], i) => `${CPP_TYPE[t]} a${i} = ${t === 'string' ? `cg_get(t, ${key(n)}).str` : `${CPP_READ[t]}(cg_get(t, ${key(n)}))`};`).join(' ');
    const cpp = `${PRELUDE.cpp}
int main() {
    CgJ tests = cg_tests();
    for (size_t i = 0; i < tests.items.size(); i++) {
        const CgJ &t = tests.items[i];
        try {
            ${cppArgs}
            auto s = std::chrono::steady_clock::now();
            auto out = Solution().${fn}(${params.map((_, i) => `a${i}`).join(', ')});
            cg_ok(i, cg_ser(out), s);
        } catch (const std::exception &e) {
            cg_err(i, e.what());
        } catch (...) {
            cg_err(i, "unknown exception");
        }
    }
    cg_finish();
    return 0;
}
`;

    // C has no exceptions: a crash ends the whole run, which the runner reports as runtime_error
    const cRead = {
        int: (n, i) => [`int a${i} = (int) cg_get(t, ${key(n)})->inum;`, [`a${i}`]],
        string: (n, i) => [`char *a${i} = cg_get(t, ${key(n)})->str;`, [`a${i}`]],
        'int[]': (n, i) => [`int a${i}n; int *a${i} = cg_ints(cg_get(t, ${key(n)}), &a${i}n);`, [`a${i}`, `a${i}n`]],
        'string[]': (n, i) => [`int a${i}n; char **a${i} = cg_strs(cg_get(t, ${key(n)}), &a${i}n);`, [`a${i}`, `a${i}n`]],
        'int[][]': (n, i) => [`int a${i}n; int *a${i}c; int **a${i} = cg_mat(cg_get(t, ${key(n)}), &a${i}n, &a${i}c);`, [`a${i}`, `a${i}n`, `a${i}c`]],
    };
    const reads = params.map(([n, t], i) => cRead[t](n, i));
    const cArgs = reads.flatMap(([, args]) => args);
    const cCall = {
        int: [`int out = ${fn}(${cArgs.join(', ')});`, 'cg_ser_int(out);'],
        bool: [`bool out = ${fn}(${cArgs.join(', ')});`, 'cg_ser_bool(out);'],
        double: [`double out = ${fn}(${cArgs.join(', ')});`, 'cg_ser_double(out);'],
        string: [`char *out = ${fn}(${cArgs.join(', ')});`, 'cg_ser_str(out);'],
        'int[]': [`int rs = 0; int *out = ${fn}(${[...cArgs, '&rs'].join(', ')});`, 'cg_ser_ints(out, rs);'],
        'int[][]': [`int rs = 0; int *rcs = NULL; int **out = ${fn}(${[...cArgs, '&rs', '&rcs'].join(', ')});`, 'cg_ser_mat(out, rs, rcs);'],
    }[returns];
    const c = `${PRELUDE.c}
int main(void) {
    CgJ *tests = cg_tests();
    for (int i = 0; i < tests->n; i++) {
        CgJ *t = tests->items[i];
        ${reads.map(([code]) => code).join(' ')}
        clock_t s = clock();
        ${cCall[0]}
        long ms = cg_ms(s);
        cg_begin(i); ${cCall[1]} cg_end(ms);
    }
    cg_finish();
    return 0;
}
`;

    return { python, javascript, java, c, cpp };
}
