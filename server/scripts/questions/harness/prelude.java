// ---- test harness ----
// (the body of `public class Main`; the generator adds the class line and main())
    // minimal JSON reader for the test inputs. Fully qualified names: imports must sit above the candidate's code.
    static String cgIn;
    static int cgPos;

    static void cgWs() { while (cgPos < cgIn.length() && Character.isWhitespace(cgIn.charAt(cgPos))) cgPos++; }

    static String cgStr() {
        StringBuilder sb = new StringBuilder();
        cgPos++;
        while (cgIn.charAt(cgPos) != '"') {
            char c = cgIn.charAt(cgPos++);
            if (c == '\\') {
                char e = cgIn.charAt(cgPos++);
                switch (e) {
                    case 'n': c = '\n'; break;
                    case 't': c = '\t'; break;
                    case 'r': c = '\r'; break;
                    case 'b': c = '\b'; break;
                    case 'f': c = '\f'; break;
                    case 'u': c = (char) Integer.parseInt(cgIn.substring(cgPos, cgPos + 4), 16); cgPos += 4; break;
                    default: c = e;
                }
            }
            sb.append(c);
        }
        cgPos++;
        return sb.toString();
    }

    static Object cgParse() {
        cgWs();
        char c = cgIn.charAt(cgPos);
        if (c == '[') {
            cgPos++;
            java.util.List<Object> list = new java.util.ArrayList<>();
            cgWs();
            if (cgIn.charAt(cgPos) == ']') { cgPos++; return list; }
            while (true) { list.add(cgParse()); cgWs(); if (cgIn.charAt(cgPos++) != ',') return list; }
        }
        if (c == '{') {
            cgPos++;
            java.util.Map<String, Object> map = new java.util.HashMap<>();
            cgWs();
            if (cgIn.charAt(cgPos) == '}') { cgPos++; return map; }
            while (true) {
                cgWs(); String key = cgStr(); cgWs(); cgPos++;
                map.put(key, cgParse()); cgWs();
                if (cgIn.charAt(cgPos++) != ',') return map;
            }
        }
        if (c == '"') return cgStr();
        if (cgIn.startsWith("true", cgPos)) { cgPos += 4; return Boolean.TRUE; }
        if (cgIn.startsWith("false", cgPos)) { cgPos += 5; return Boolean.FALSE; }
        if (cgIn.startsWith("null", cgPos)) { cgPos += 4; return null; }
        int start = cgPos;
        while (cgPos < cgIn.length() && "+-0123456789.eE".indexOf(cgIn.charAt(cgPos)) >= 0) cgPos++;
        String num = cgIn.substring(start, cgPos);
        return num.matches("-?\\d+") ? (Object) Long.valueOf(num) : (Object) Double.valueOf(num);
    }

    @SuppressWarnings("unchecked")
    static java.util.List<Object> cgTests() throws java.io.IOException {
        cgIn = new String(System.in.readAllBytes(), java.nio.charset.StandardCharsets.UTF_8);
        cgPos = 0;
        return (java.util.List<Object>) cgParse();
    }

    static int cgInt(Object v) { return ((Number) v).intValue(); }

    @SuppressWarnings("unchecked")
    static int[] cgInts(Object v) {
        java.util.List<Object> l = (java.util.List<Object>) v;
        int[] a = new int[l.size()];
        for (int i = 0; i < a.length; i++) a[i] = ((Number) l.get(i)).intValue();
        return a;
    }

    @SuppressWarnings("unchecked")
    static int[][] cgMat(Object v) {
        java.util.List<Object> l = (java.util.List<Object>) v;
        int[][] m = new int[l.size()][];
        for (int i = 0; i < m.length; i++) m[i] = cgInts(l.get(i));
        return m;
    }

    @SuppressWarnings("unchecked")
    static String[] cgStrs(Object v) {
        java.util.List<Object> l = (java.util.List<Object>) v;
        String[] a = new String[l.size()];
        for (int i = 0; i < a.length; i++) a[i] = (String) l.get(i);
        return a;
    }

    static String cgSer(int x) { return Integer.toString(x); }
    static String cgSer(long x) { return Long.toString(x); }
    static String cgSer(boolean b) { return b ? "true" : "false"; }
    static String cgSer(double d) { return Double.isFinite(d) ? Double.toString(d) : "null"; }

    static String cgSer(String s) {
        if (s == null) return "null";
        StringBuilder sb = new StringBuilder("\"");
        for (char c : s.toCharArray()) {
            if (c == '"' || c == '\\') sb.append('\\').append(c);
            else if (c < 0x20) sb.append(String.format("\\u%04x", (int) c));
            else sb.append(c);
        }
        return sb.append('"').toString();
    }

    static String cgSer(int[] a) {
        if (a == null) return "null";
        StringBuilder sb = new StringBuilder("[");
        for (int i = 0; i < a.length; i++) sb.append(i > 0 ? "," : "").append(a[i]);
        return sb.append(']').toString();
    }

    static String cgSer(int[][] m) {
        if (m == null) return "null";
        StringBuilder sb = new StringBuilder("[");
        for (int i = 0; i < m.length; i++) sb.append(i > 0 ? "," : "").append(cgSer(m[i]));
        return sb.append(']').toString();
    }

    // results are collected here and printed once at the end, so the candidate's own prints can't land inside the JSON
    static void cgOk(StringBuilder sb, int i, String out, long ms) {
        sb.append(i > 0 ? "," : "").append("{\"output\":").append(out).append(",\"error\":null,\"time_ms\":").append(ms).append('}');
    }

    static void cgErr(StringBuilder sb, int i, Throwable e) {
        sb.append(i > 0 ? "," : "").append("{\"output\":null,\"error\":").append(cgSer(e.toString())).append(",\"time_ms\":0}");
    }

    static void cgFinish(StringBuilder sb) {
        System.out.flush();
        System.out.println("\n[" + sb + "]");
    }
