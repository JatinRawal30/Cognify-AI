// ---- test harness ----
#include <iostream>
#include <iterator>
#include <string>
#include <vector>
#include <chrono>
#include <cmath>
#include <cstdio>
#include <cstdlib>
#include <exception>
#include <stdexcept>

// minimal JSON reader for the test inputs: type 0 null, 1 bool, 2 number, 3 string, 4 array, 5 object
struct CgJ { int type = 0; double num = 0; long long inum = 0; std::string str; std::vector<CgJ> items; std::vector<std::string> keys; };
static std::string cg_in;
static size_t cg_p = 0;

static void cg_ws() { while (cg_p < cg_in.size() && (cg_in[cg_p] == ' ' || cg_in[cg_p] == '\n' || cg_in[cg_p] == '\r' || cg_in[cg_p] == '\t')) cg_p++; }
static std::string cg_str() {
    std::string s; cg_p++;
    while (cg_p < cg_in.size() && cg_in[cg_p] != '"') {
        char c = cg_in[cg_p++];
        if (c == '\\') {
            char e = cg_in[cg_p++];
            c = e == 'n' ? '\n' : e == 't' ? '\t' : e == 'r' ? '\r' : e == 'b' ? '\b' : e == 'f' ? '\f' : e;
            if (e == 'u') { long u = std::strtol(cg_in.substr(cg_p, 4).c_str(), nullptr, 16); cg_p += 4; c = u < 128 ? (char) u : '?'; }
        }
        s += c;
    }
    cg_p++; return s;
}
static CgJ cg_parse() {
    cg_ws(); CgJ v; char c = cg_in[cg_p];
    if (c == '[' || c == '{') {
        bool obj = c == '{'; cg_p++; v.type = obj ? 5 : 4; cg_ws();
        if (cg_in[cg_p] == (obj ? '}' : ']')) { cg_p++; return v; }
        for (;;) {
            if (obj) { cg_ws(); v.keys.push_back(cg_str()); cg_ws(); cg_p++; }
            v.items.push_back(cg_parse()); cg_ws();
            if (cg_in[cg_p++] != ',') return v;
        }
    }
    if (c == '"') { v.type = 3; v.str = cg_str(); return v; }
    if (cg_in.compare(cg_p, 4, "true") == 0) { v.type = 1; v.inum = 1; cg_p += 4; return v; }
    if (cg_in.compare(cg_p, 5, "false") == 0) { v.type = 1; cg_p += 5; return v; }
    if (cg_in.compare(cg_p, 4, "null") == 0) { cg_p += 4; return v; }
    const char *start = cg_in.c_str() + cg_p; char *end;
    v.type = 2; v.inum = std::strtoll(start, nullptr, 10); v.num = std::strtod(start, &end); cg_p += end - start;
    return v;
}
static const CgJ &cg_get(const CgJ &o, const std::string &k) {
    for (size_t i = 0; i < o.keys.size(); i++) if (o.keys[i] == k) return o.items[i];
    throw std::runtime_error("missing input " + k);
}

static int cg_int(const CgJ &v) { return (int) v.inum; }
static std::vector<int> cg_ints(const CgJ &v) { std::vector<int> a; for (const CgJ &x : v.items) a.push_back((int) x.inum); return a; }
static std::vector<std::vector<int>> cg_mat(const CgJ &v) { std::vector<std::vector<int>> m; for (const CgJ &x : v.items) m.push_back(cg_ints(x)); return m; }
static std::vector<std::string> cg_strs(const CgJ &v) { std::vector<std::string> a; for (const CgJ &x : v.items) a.push_back(x.str); return a; }

static std::string cg_ser(int x) { return std::to_string(x); }
static std::string cg_ser(long long x) { return std::to_string(x); }
static std::string cg_ser(bool b) { return b ? "true" : "false"; }
static std::string cg_ser(double d) {
    if (!std::isfinite(d)) return "null";
    char b[64]; std::snprintf(b, sizeof b, "%.17g", d); return b;
}
static std::string cg_ser(const std::string &s) {
    std::string o = "\"";
    for (unsigned char c : s) {
        if (c == '"' || c == '\\') { o += '\\'; o += (char) c; }
        else if (c < 0x20) { char b[8]; std::snprintf(b, sizeof b, "\\u%04x", c); o += b; }
        else o += (char) c;
    }
    return o + "\"";
}
static std::string cg_ser(const std::vector<int> &a) {
    std::string o = "[";
    for (size_t i = 0; i < a.size(); i++) { if (i) o += ","; o += std::to_string(a[i]); }
    return o + "]";
}
static std::string cg_ser(const std::vector<std::vector<int>> &m) {
    std::string o = "[";
    for (size_t i = 0; i < m.size(); i++) { if (i) o += ","; o += cg_ser(m[i]); }
    return o + "]";
}

// results are collected here and printed once at the end, so the candidate's own cout can't land inside the JSON
static std::string cg_out;
static CgJ cg_tests() { cg_in.assign(std::istreambuf_iterator<char>(std::cin), std::istreambuf_iterator<char>()); return cg_parse(); }
static void cg_ok(size_t i, const std::string &out, std::chrono::steady_clock::time_point s) {
    long long ms = std::chrono::duration_cast<std::chrono::milliseconds>(std::chrono::steady_clock::now() - s).count();
    cg_out += (i ? ",{\"output\":" : "{\"output\":") + out + ",\"error\":null,\"time_ms\":" + std::to_string(ms) + "}";
}
static void cg_err(size_t i, const std::string &msg) { cg_out += (i ? ",{\"output\":null,\"error\":" : "{\"output\":null,\"error\":") + cg_ser(msg) + ",\"time_ms\":0}"; }
static void cg_finish() { std::cout << std::flush; std::printf("\n[%s]\n", cg_out.c_str()); }
