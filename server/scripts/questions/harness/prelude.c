/* ---- test harness ---- */
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <stdarg.h>
#include <stdbool.h>
#include <math.h>
#include <time.h>

/* minimal JSON reader for the test inputs: type 0 null, 1 bool, 2 number, 3 string, 4 array, 5 object */
typedef struct CgJ { int type; double num; long long inum; char *str; struct CgJ **items; char **keys; int n; } CgJ;
static const char *cg_p;

/* results are collected here and printed once at the end, so the candidate's own printf can't land inside the JSON */
static char *cg_out; static size_t cg_len, cg_cap;
static void cg_put(const char *s) {
    size_t l = strlen(s);
    while (cg_len + l + 1 > cg_cap) { cg_cap = cg_cap ? cg_cap * 2 : 65536; cg_out = realloc(cg_out, cg_cap); }
    memcpy(cg_out + cg_len, s, l + 1); cg_len += l;
}
static void cg_putf(const char *fmt, ...) { char b[64]; va_list ap; va_start(ap, fmt); vsnprintf(b, sizeof b, fmt, ap); va_end(ap); cg_put(b); }

static void cg_ws(void) { while (*cg_p == ' ' || *cg_p == '\n' || *cg_p == '\r' || *cg_p == '\t') cg_p++; }
static char *cg_str(void) {
    size_t cap = 16, n = 0; char *s = malloc(cap); cg_p++;
    while (*cg_p && *cg_p != '"') {
        char c = *cg_p++;
        if (c == '\\') {
            char e = *cg_p++;
            c = e == 'n' ? '\n' : e == 't' ? '\t' : e == 'r' ? '\r' : e == 'b' ? '\b' : e == 'f' ? '\f' : e;
            if (e == 'u') { char h[5] = {0}; memcpy(h, cg_p, 4); cg_p += 4; long u = strtol(h, NULL, 16); c = u < 128 ? (char) u : '?'; }
        }
        if (n + 2 > cap) s = realloc(s, cap *= 2);
        s[n++] = c;
    }
    cg_p++; s[n] = '\0'; return s;
}
static CgJ *cg_parse(void) {
    cg_ws(); CgJ *v = calloc(1, sizeof(CgJ)); int cap = 0;
    if (*cg_p == '[' || *cg_p == '{') {
        int obj = *cg_p++ == '{'; v->type = obj ? 5 : 4; cg_ws();
        if (*cg_p == (obj ? '}' : ']')) { cg_p++; return v; }
        for (;;) {
            if (v->n == cap) {
                cap = cap ? cap * 2 : 8;
                v->items = realloc(v->items, cap * sizeof(CgJ *));
                if (obj) v->keys = realloc(v->keys, cap * sizeof(char *));
            }
            if (obj) { cg_ws(); v->keys[v->n] = cg_str(); cg_ws(); cg_p++; }
            v->items[v->n++] = cg_parse(); cg_ws();
            if (*cg_p++ != ',') return v;
        }
    }
    if (*cg_p == '"') { v->type = 3; v->str = cg_str(); return v; }
    if (!strncmp(cg_p, "true", 4)) { v->type = 1; v->inum = 1; cg_p += 4; return v; }
    if (!strncmp(cg_p, "false", 5)) { v->type = 1; cg_p += 5; return v; }
    if (!strncmp(cg_p, "null", 4)) { cg_p += 4; return v; }
    char *e; v->type = 2; v->inum = strtoll(cg_p, NULL, 10); v->num = strtod(cg_p, &e); cg_p = e; return v;
}
static CgJ *cg_get(CgJ *o, const char *k) { for (int i = 0; i < o->n; i++) if (!strcmp(o->keys[i], k)) return o->items[i]; return NULL; }

static int *cg_ints(CgJ *v, int *n) {
    *n = v->n; int *a = malloc((v->n + 1) * sizeof(int));
    for (int i = 0; i < v->n; i++) a[i] = (int) v->items[i]->inum;
    return a;
}
static int **cg_mat(CgJ *v, int *rows, int **cols) {
    *rows = v->n; int **m = malloc((v->n + 1) * sizeof(int *)); *cols = malloc((v->n + 1) * sizeof(int));
    for (int i = 0; i < v->n; i++) m[i] = cg_ints(v->items[i], &(*cols)[i]);
    return m;
}
static char **cg_strs(CgJ *v, int *n) {
    *n = v->n; char **a = malloc((v->n + 1) * sizeof(char *));
    for (int i = 0; i < v->n; i++) a[i] = v->items[i]->str;
    return a;
}

static void cg_ser_int(long long x) { cg_putf("%lld", x); }
static void cg_ser_bool(bool b) { cg_put(b ? "true" : "false"); }
static void cg_ser_double(double d) { if (isfinite(d)) cg_putf("%.17g", d); else cg_put("null"); }
static void cg_ser_str(const char *s) {
    if (!s) { cg_put("null"); return; }
    cg_put("\"");
    for (; *s; s++) {
        unsigned char c = (unsigned char) *s;
        if (c == '"' || c == '\\') cg_putf("\\%c", c);
        else if (c < 0x20) cg_putf("\\u%04x", c);
        else cg_putf("%c", c);
    }
    cg_put("\"");
}
static void cg_ser_ints(const int *a, int n) { cg_put("["); for (int i = 0; a && i < n; i++) cg_putf(i ? ",%d" : "%d", a[i]); cg_put("]"); }
static void cg_ser_mat(int **m, int rows, const int *cols) {
    cg_put("[");
    for (int i = 0; m && i < rows; i++) { if (i) cg_put(","); cg_ser_ints(m[i], cols ? cols[i] : 0); }
    cg_put("]");
}

static CgJ *cg_tests(void) {
    size_t cap = 65536, len = 0; char *buf = malloc(cap); size_t r;
    while ((r = fread(buf + len, 1, cap - len - 1, stdin)) > 0) { len += r; if (len + 1 >= cap) buf = realloc(buf, cap *= 2); }
    buf[len] = '\0'; cg_p = buf; return cg_parse();
}
static long cg_ms(clock_t s) { return (long) ((clock() - s) * 1000 / CLOCKS_PER_SEC); }
static void cg_begin(int i) { cg_put(i ? ",{\"output\":" : "{\"output\":"); }
static void cg_end(long ms) { cg_putf(",\"error\":null,\"time_ms\":%ld}", ms); }
static void cg_finish(void) { printf("\n[%s]\n", cg_out ? cg_out : ""); }
