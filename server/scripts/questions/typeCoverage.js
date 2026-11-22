// reference solutions in Java, C and C++ for the questions that between them use every param and return type.
// They prove the generated harness reads and writes each type correctly in each language.
export default {
    'Two Sum': {
        java: `import java.util.*;
class Solution {
    public int[] twoSum(int[] nums, int target) {
        Map<Integer, Integer> seen = new HashMap<>();
        for (int i = 0; i < nums.length; i++) {
            Integer j = seen.get(target - nums[i]);
            if (j != null) return new int[]{j, i};
            seen.put(nums[i], i);
        }
        return new int[0];
    }
}`,
        c: `#include <stdlib.h>
typedef struct { long long v; int i; } P;
static int cmp(const void *a, const void *b) { long long x = ((P *) a)->v, y = ((P *) b)->v; return x < y ? -1 : x > y; }
int* twoSum(int* nums, int numsSize, int target, int* returnSize) {
    P *p = malloc(numsSize * sizeof(P));
    for (int i = 0; i < numsSize; i++) { p[i].v = nums[i]; p[i].i = i; }
    qsort(p, numsSize, sizeof(P), cmp);
    int l = 0, r = numsSize - 1;
    while (l < r) {
        long long s = p[l].v + p[r].v;
        if (s == target) { int *out = malloc(2 * sizeof(int)); out[0] = p[l].i; out[1] = p[r].i; *returnSize = 2; free(p); return out; }
        if (s < target) l++; else r--;
    }
    free(p); *returnSize = 0; return NULL;
}`,
        cpp: `#include <unordered_map>
#include <vector>
using namespace std;
class Solution {
public:
    vector<int> twoSum(vector<int>& nums, int target) {
        unordered_map<int, int> seen;
        for (int i = 0; i < (int) nums.size(); i++) {
            auto it = seen.find(target - nums[i]);
            if (it != seen.end()) return {it->second, i};
            seen[nums[i]] = i;
        }
        return {};
    }
};`,
    },
    'Valid Parentheses': {
        java: `import java.util.*;
class Solution {
    public boolean isValid(String s) {
        Deque<Character> st = new ArrayDeque<>();
        for (char c : s.toCharArray()) {
            if (c == '(') st.push(')'); else if (c == '[') st.push(']'); else if (c == '{') st.push('}');
            else if (st.isEmpty() || st.pop() != c) return false;
        }
        return st.isEmpty();
    }
}`,
        c: `#include <stdbool.h>
#include <stdlib.h>
#include <string.h>
bool isValid(char* s) {
    int n = strlen(s), top = 0; char *st = malloc(n + 1);
    for (int i = 0; i < n; i++) {
        char c = s[i];
        if (c == '(' || c == '[' || c == '{') { st[top++] = c; continue; }
        char want = c == ')' ? '(' : c == ']' ? '[' : '{';
        if (top == 0 || st[--top] != want) { free(st); return false; }
    }
    free(st); return top == 0;
}`,
        cpp: `#include <string>
#include <stack>
using namespace std;
class Solution {
public:
    bool isValid(string s) {
        stack<char> st;
        for (char c : s) {
            if (c == '(' || c == '[' || c == '{') st.push(c);
            else {
                if (st.empty()) return false;
                char o = st.top(); st.pop();
                if ((c == ')' && o != '(') || (c == ']' && o != '[') || (c == '}' && o != '{')) return false;
            }
        }
        return st.empty();
    }
};`,
    },
    'Merge Intervals': {
        java: `import java.util.*;
class Solution {
    public int[][] merge(int[][] intervals) {
        Arrays.sort(intervals, (a, b) -> Integer.compare(a[0], b[0]));
        List<int[]> out = new ArrayList<>();
        for (int[] iv : intervals) {
            if (!out.isEmpty() && iv[0] <= out.get(out.size() - 1)[1]) out.get(out.size() - 1)[1] = Math.max(out.get(out.size() - 1)[1], iv[1]);
            else out.add(new int[]{iv[0], iv[1]});
        }
        return out.toArray(new int[0][]);
    }
}`,
        c: `#include <stdlib.h>
static int cmp(const void *a, const void *b) { return (*(int **) a)[0] - (*(int **) b)[0]; }
int** merge(int** intervals, int intervalsSize, int* intervalsColSize, int* returnSize, int** returnColumnSizes) {
    qsort(intervals, intervalsSize, sizeof(int *), cmp);
    int **out = malloc(intervalsSize * sizeof(int *)); *returnColumnSizes = malloc(intervalsSize * sizeof(int)); int n = 0;
    for (int i = 0; i < intervalsSize; i++) {
        if (n && intervals[i][0] <= out[n - 1][1]) { if (intervals[i][1] > out[n - 1][1]) out[n - 1][1] = intervals[i][1]; }
        else { out[n] = malloc(2 * sizeof(int)); out[n][0] = intervals[i][0]; out[n][1] = intervals[i][1]; (*returnColumnSizes)[n] = 2; n++; }
    }
    *returnSize = n; return out;
}`,
        cpp: `#include <vector>
#include <algorithm>
using namespace std;
class Solution {
public:
    vector<vector<int>> merge(vector<vector<int>>& intervals) {
        sort(intervals.begin(), intervals.end());
        vector<vector<int>> out;
        for (auto &iv : intervals) {
            if (!out.empty() && iv[0] <= out.back()[1]) out.back()[1] = max(out.back()[1], iv[1]);
            else out.push_back(iv);
        }
        return out;
    }
};`,
    },
    'Number of Islands': {
        java: `import java.util.*;
class Solution {
    public int numIslands(String[] grid) {
        int rows = grid.length, cols = grid[0].length(), count = 0;
        boolean[][] seen = new boolean[rows][cols];
        int[] dr = {1, -1, 0, 0}, dc = {0, 0, 1, -1};
        for (int r = 0; r < rows; r++) for (int c = 0; c < cols; c++) {
            if (grid[r].charAt(c) != '1' || seen[r][c]) continue;
            count++; seen[r][c] = true;
            ArrayDeque<int[]> q = new ArrayDeque<>(); q.add(new int[]{r, c});
            while (!q.isEmpty()) {
                int[] p = q.poll();
                for (int k = 0; k < 4; k++) {
                    int y = p[0] + dr[k], x = p[1] + dc[k];
                    if (y >= 0 && y < rows && x >= 0 && x < cols && grid[y].charAt(x) == '1' && !seen[y][x]) { seen[y][x] = true; q.add(new int[]{y, x}); }
                }
            }
        }
        return count;
    }
}`,
        c: `#include <stdlib.h>
#include <string.h>
int numIslands(char** grid, int gridSize) {
    int rows = gridSize, cols = strlen(grid[0]), count = 0;
    int *stack = malloc(rows * cols * sizeof(int));
    for (int r = 0; r < rows; r++) for (int c = 0; c < cols; c++) {
        if (grid[r][c] != '1') continue;
        count++; int top = 0; stack[top++] = r * cols + c; grid[r][c] = '0';
        while (top) {
            int p = stack[--top], y = p / cols, x = p % cols;
            int ys[4] = {y + 1, y - 1, y, y}, xs[4] = {x, x, x + 1, x - 1};
            for (int k = 0; k < 4; k++) if (ys[k] >= 0 && ys[k] < rows && xs[k] >= 0 && xs[k] < cols && grid[ys[k]][xs[k]] == '1') { grid[ys[k]][xs[k]] = '0'; stack[top++] = ys[k] * cols + xs[k]; }
        }
    }
    free(stack); return count;
}`,
        cpp: `#include <vector>
#include <string>
#include <functional>
using namespace std;
class Solution {
public:
    int numIslands(vector<string>& grid) {
        int rows = grid.size(), cols = grid[0].size(), count = 0;
        vector<int> parent(rows * cols);
        for (int i = 0; i < rows * cols; i++) parent[i] = i;
        function<int(int)> find = [&](int x) { while (parent[x] != x) x = parent[x] = parent[parent[x]]; return x; };
        int land = 0, unions = 0;
        for (int r = 0; r < rows; r++) for (int c = 0; c < cols; c++) {
            if (grid[r][c] != '1') continue;
            land++;
            if (r + 1 < rows && grid[r + 1][c] == '1') { int a = find(r * cols + c), b = find((r + 1) * cols + c); if (a != b) { parent[a] = b; unions++; } }
            if (c + 1 < cols && grid[r][c + 1] == '1') { int a = find(r * cols + c), b = find(r * cols + c + 1); if (a != b) { parent[a] = b; unions++; } }
        }
        return land - unions;
    }
};`,
    },
    'Median of Two Sorted Arrays': {
        java: `class Solution {
    public double findMedianSortedArrays(int[] a, int[] b) {
        if (a.length > b.length) return findMedianSortedArrays(b, a);
        int m = a.length, n = b.length, lo = 0, hi = m, half = (m + n + 1) / 2;
        while (true) {
            int i = (lo + hi) / 2, j = half - i;
            int aL = i > 0 ? a[i - 1] : Integer.MIN_VALUE, aR = i < m ? a[i] : Integer.MAX_VALUE;
            int bL = j > 0 ? b[j - 1] : Integer.MIN_VALUE, bR = j < n ? b[j] : Integer.MAX_VALUE;
            if (aL <= bR && bL <= aR) {
                if ((m + n) % 2 == 1) return Math.max(aL, bL);
                return ((double) Math.max(aL, bL) + Math.min(aR, bR)) / 2;
            }
            if (aL > bR) hi = i - 1; else lo = i + 1;
        }
    }
}`,
        c: `double findMedianSortedArrays(int* nums1, int nums1Size, int* nums2, int nums2Size) {
    int total = nums1Size + nums2Size, i = 0, j = 0, prev = 0, cur = 0;
    for (int k = 0; k <= total / 2; k++) {
        prev = cur;
        if (j >= nums2Size || (i < nums1Size && nums1[i] <= nums2[j])) cur = nums1[i++]; else cur = nums2[j++];
    }
    return total % 2 ? cur : (prev + cur) / 2.0;
}`,
        cpp: `#include <vector>
#include <algorithm>
using namespace std;
class Solution {
public:
    double findMedianSortedArrays(vector<int>& nums1, vector<int>& nums2) {
        vector<int> all(nums1);
        all.insert(all.end(), nums2.begin(), nums2.end());
        sort(all.begin(), all.end());
        int n = all.size();
        return n % 2 ? all[n / 2] : (all[n / 2 - 1] + (double) all[n / 2]) / 2;
    }
};`,
    },
    'Minimum Window Substring': {
        java: `class Solution {
    public String minWindow(String s, String t) {
        int[] need = new int[128];
        for (char c : t.toCharArray()) need[c]++;
        int missing = t.length(), left = 0, bestL = 0, bestLen = Integer.MAX_VALUE;
        for (int right = 0; right < s.length(); right++) {
            if (need[s.charAt(right)]-- > 0) missing--;
            while (missing == 0) {
                if (right - left + 1 < bestLen) { bestLen = right - left + 1; bestL = left; }
                if (++need[s.charAt(left++)] > 0) missing++;
            }
        }
        return bestLen == Integer.MAX_VALUE ? "" : s.substring(bestL, bestL + bestLen);
    }
}`,
        c: `#include <stdlib.h>
#include <string.h>
char* minWindow(char* s, char* t) {
    int need[128] = {0}, n = strlen(s), missing = strlen(t), left = 0, bestL = 0, bestLen = n + 1;
    for (int i = 0; t[i]; i++) need[(int) t[i]]++;
    for (int right = 0; right < n; right++) {
        if (need[(int) s[right]]-- > 0) missing--;
        while (missing == 0) {
            if (right - left + 1 < bestLen) { bestLen = right - left + 1; bestL = left; }
            if (++need[(int) s[left++]] > 0) missing++;
        }
    }
    if (bestLen > n) bestLen = 0;
    char *out = malloc(bestLen + 1); memcpy(out, s + bestL, bestLen); out[bestLen] = 0;
    return out;
}`,
        cpp: `#include <string>
#include <climits>
using namespace std;
class Solution {
public:
    string minWindow(string s, string t) {
        int need[128] = {0};
        for (char c : t) need[(int) c]++;
        int missing = t.size(), left = 0, bestL = 0, bestLen = INT_MAX;
        for (int right = 0; right < (int) s.size(); right++) {
            if (need[(int) s[right]]-- > 0) missing--;
            while (missing == 0) {
                if (right - left + 1 < bestLen) { bestLen = right - left + 1; bestL = left; }
                if (++need[(int) s[left++]] > 0) missing++;
            }
        }
        return bestLen == INT_MAX ? "" : s.substr(bestL, bestLen);
    }
};`,
    },
};
