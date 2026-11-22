// the question bank. `npm run build:questions` turns this into data/questions.json:
// expected outputs are computed by reference.python and must match reference.javascript on every test.
// A test's `output` is only given where it's worth pinning by hand (examples, tricky edge cases).

// deterministic random data, so a rebuild produces the same hidden tests
function rng(seed) {
    let a = seed;
    return () => {
        a = (a + 0x6d2b79f5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}
const ints = (seed, n, lo, hi) => { const r = rng(seed); return Array.from({ length: n }, () => lo + Math.floor(r() * (hi - lo + 1))); };
const word = (seed, n, alphabet) => { const r = rng(seed); return Array.from({ length: n }, () => alphabet[Math.floor(r() * alphabet.length)]).join(''); };
const shuffle = (seed, arr) => { const r = rng(seed); const a = [...arr]; for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(r() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
const sortedDistinct = (seed, n, lo, hi) => [...new Set(ints(seed, n * 2, lo, hi))].sort((x, y) => x - y).slice(0, n);
const sorted = (seed, n, lo, hi) => ints(seed, n, lo, hi).sort((x, y) => x - y);

const LIMITS = { timeMs: 5000, memoryMb: 256 };

export default [
    // ───────────────────────────── EASY ─────────────────────────────
    {
        title: 'Two Sum',
        shortDescription: 'Find two numbers in an array that sum up to a specific target.',
        fullQuestion: `Given an array of integers nums and an integer target, return the indices of the two numbers that add up to target.

Each input has exactly one solution, and you may not use the same element twice. You can return the two indices in any order.

Example 1: nums = [2, 7, 11, 15], target = 9 → [0, 1] (2 + 7 = 9)
Example 2: nums = [3, 2, 4], target = 6 → [1, 2]

Constraints:
- 2 <= nums.length <= 50,000
- -10^9 <= nums[i] <= 10^9
- -10^9 <= target <= 10^9
- Exactly one valid answer exists.`,
        difficulty: { label: 'easy', numeric: 2 },
        concepts: ['array', 'hashing'],
        signature: { fn: 'twoSum', params: [['nums', 'int[]'], ['target', 'int']], returns: 'int[]' },
        orderInsensitive: true,
        edgeCases: ['Negative numbers and zero', 'Duplicate values forming the pair', 'Pair at the very end of a large array', 'Values near ±10^9'],
        hint: {
            nudge: 'For each number, which other value would you need to have seen already?',
            guide: 'Use a hash map from value to index. For each number, check whether target minus that number is already in the map.',
            direction: 'Walk the array once. For each index i, compute need = target - nums[i]. If need is in the map, return [map[need], i]. Otherwise store nums[i] -> i and continue.',
        },
        publicTests: [
            { input: { nums: [2, 7, 11, 15], target: 9 }, output: [0, 1] },
            { input: { nums: [3, 2, 4], target: 6 }, output: [1, 2] },
            { input: { nums: [3, 3], target: 6 }, output: [0, 1] },
        ],
        hiddenTests: [
            { input: { nums: [-1, -3, 5, 9], target: 4 }, output: [0, 2] },
            { input: { nums: [0, 4, 3, 0], target: 0 }, output: [0, 3] },
            { input: { nums: [-1000000000, 7, 1000000000], target: 0 }, output: [0, 2] },
            { input: { nums: [5, 75, 25], target: 100 }, output: [1, 2] },
            { input: { nums: [1, 2], target: 3 }, output: [0, 1] },
            // large: only the last two elements pair up, so checking every pair is too slow
            { input: { nums: [...ints(11, 49998, 1, 250000).map((x) => x * 4), 1, 2], target: 3 }, output: [49998, 49999] },
        ],
        reference: {
            python: `def two_sum(nums, target):
    seen = {}
    for i, x in enumerate(nums):
        if target - x in seen:
            return [seen[target - x], i]
        seen[x] = i`,
            javascript: `function twoSum(nums, target) {
    const seen = new Map();
    for (let i = 0; i < nums.length; i++) {
        if (seen.has(target - nums[i])) return [seen.get(target - nums[i]), i];
        seen.set(nums[i], i);
    }
}`,
        },
    },
    {
        title: 'Valid Parentheses',
        shortDescription: 'Check whether a string of brackets is correctly opened and closed.',
        fullQuestion: `Given a string s containing only the characters '(', ')', '{', '}', '[' and ']', decide whether it is valid.

A string is valid when:
- every opening bracket is closed by the same type of bracket,
- brackets are closed in the correct order,
- every closing bracket has a matching opening bracket before it.

Example 1: s = "()[]{}" → true
Example 2: s = "(]" → false
Example 3: s = "{[]}" → true

Constraints:
- 1 <= s.length <= 50,000
- s consists only of the six bracket characters.`,
        difficulty: { label: 'easy', numeric: 1 },
        concepts: ['stack', 'string'],
        signature: { fn: 'isValid', params: [['s', 'string']], returns: 'bool' },
        edgeCases: ['Single character', 'Starts with a closing bracket', 'Only opening brackets', 'Correct counts but wrong nesting order', 'Very deep nesting'],
        hint: {
            nudge: 'When you meet a closing bracket, which opening bracket must it match?',
            guide: 'Use a stack: push opening brackets, and on a closing bracket check that the top of the stack is its partner.',
            direction: 'Map each closing bracket to its opener. Loop through s: push openers; for a closer, fail if the stack is empty or the popped opener does not match. At the end the string is valid only if the stack is empty.',
        },
        publicTests: [
            { input: { s: '()' }, output: true },
            { input: { s: '()[]{}' }, output: true },
            { input: { s: '(]' }, output: false },
            { input: { s: '{[]}' }, output: true },
        ],
        hiddenTests: [
            { input: { s: '(' }, output: false },
            { input: { s: ']' }, output: false },
            { input: { s: '([)]' }, output: false },
            { input: { s: '))((' }, output: false },
            { input: { s: '((((' }, output: false },
            { input: { s: '(){}}{' }, output: false },
            { input: { s: '[({})]{}' }, output: true },
            { input: { s: `${'('.repeat(25000)}${')'.repeat(25000)}` }, output: true },
            { input: { s: `${'[{('.repeat(10000)}${')}]'.repeat(9999)})]}` }, output: false },
        ],
        reference: {
            python: `def is_valid(s):
    pairs = {')': '(', ']': '[', '}': '{'}
    stack = []
    for c in s:
        if c in pairs:
            if not stack or stack.pop() != pairs[c]:
                return False
        else:
            stack.append(c)
    return not stack`,
            javascript: `function isValid(s) {
    const open = { ')': '(', ']': '[', '}': '{' };
    const st = [];
    for (const c of s) {
        if (c in open) { if (st.pop() !== open[c]) return false; }
        else st.push(c);
    }
    return st.length === 0;
}`,
        },
    },
    {
        title: 'Best Time to Buy and Sell Stock',
        shortDescription: 'Find the maximum profit from one buy followed by one sell.',
        fullQuestion: `You are given an array prices where prices[i] is the price of a stock on day i.

Choose one day to buy and a later day to sell. Return the maximum profit you can make. If no profit is possible, return 0.

Example 1: prices = [7, 1, 5, 3, 6, 4] → 5 (buy at 1, sell at 6)
Example 2: prices = [7, 6, 4, 3, 1] → 0 (prices only fall)

Constraints:
- 1 <= prices.length <= 50,000
- 0 <= prices[i] <= 10^4`,
        difficulty: { label: 'easy', numeric: 2 },
        concepts: ['array', 'greedy'],
        signature: { fn: 'maxProfit', params: [['prices', 'int[]']], returns: 'int' },
        edgeCases: ['Single day', 'Strictly decreasing prices', 'All prices equal', 'Lowest price comes after the highest', 'Large input'],
        hint: {
            nudge: 'If you sell on a given day, what is the best day to have bought?',
            guide: 'Track the lowest price seen so far while scanning, and the best profit if you sold today.',
            direction: 'Keep minPrice (start very large) and best = 0. For each price: update minPrice = min(minPrice, price), then best = max(best, price - minPrice). Return best.',
        },
        publicTests: [
            { input: { prices: [7, 1, 5, 3, 6, 4] }, output: 5 },
            { input: { prices: [7, 6, 4, 3, 1] }, output: 0 },
        ],
        hiddenTests: [
            { input: { prices: [5] }, output: 0 },
            { input: { prices: [3, 3, 3, 3] }, output: 0 },
            { input: { prices: [1, 2] }, output: 1 },
            { input: { prices: [2, 1] }, output: 0 },
            { input: { prices: [9, 11, 1, 2] }, output: 2 },
            { input: { prices: [2, 4, 1, 7] }, output: 6 },
            { input: { prices: [0, 10000] }, output: 10000 },
            { input: { prices: ints(31, 50000, 0, 10000) } },
        ],
        reference: {
            python: `def max_profit(prices):
    low, best = float('inf'), 0
    for p in prices:
        low = min(low, p)
        best = max(best, p - low)
    return best`,
            javascript: `function maxProfit(prices) {
    let best = 0;
    for (let i = 1, low = prices[0]; i < prices.length; i++) {
        best = Math.max(best, prices[i] - low);
        low = Math.min(low, prices[i]);
    }
    return best;
}`,
        },
    },
    {
        title: 'Valid Anagram',
        shortDescription: 'Check whether two strings use exactly the same letters.',
        fullQuestion: `Given two strings s and t, return true if t is an anagram of s, and false otherwise.

An anagram uses exactly the same characters the same number of times, in any order.

Example 1: s = "anagram", t = "nagaram" → true
Example 2: s = "rat", t = "car" → false

Constraints:
- 1 <= s.length, t.length <= 50,000
- s and t consist of lowercase English letters.`,
        difficulty: { label: 'easy', numeric: 1 },
        concepts: ['hashing', 'string', 'sorting'],
        signature: { fn: 'isAnagram', params: [['s', 'string'], ['t', 'string']], returns: 'bool' },
        edgeCases: ['Different lengths', 'Same letters but different counts', 'Identical strings', 'Single character', 'Large input'],
        hint: {
            nudge: 'What has to be true about how often each letter appears?',
            guide: 'Count the letters of s, then subtract the letters of t. Every count must end at zero.',
            direction: 'If the lengths differ, return false. Use a 26-slot count array: add 1 for each letter of s, subtract 1 for each letter of t, then check that every slot is 0.',
        },
        publicTests: [
            { input: { s: 'anagram', t: 'nagaram' }, output: true },
            { input: { s: 'rat', t: 'car' }, output: false },
        ],
        hiddenTests: [
            { input: { s: 'a', t: 'a' }, output: true },
            { input: { s: 'a', t: 'b' }, output: false },
            { input: { s: 'ab', t: 'a' }, output: false },
            { input: { s: 'aacc', t: 'ccac' }, output: false },
            { input: { s: 'abc', t: 'abcd' }, output: false },
            { input: { s: 'listen', t: 'silent' }, output: true },
            { input: { s: word(41, 50000, 'abcdefghijklmnopqrstuvwxyz'), t: shuffle(42, [...word(41, 50000, 'abcdefghijklmnopqrstuvwxyz')]).join('') }, output: true },
            { input: { s: `${word(43, 49999, 'abc')}a`, t: `${word(43, 49999, 'abc')}b` }, output: false },
        ],
        reference: {
            python: `from collections import Counter

def is_anagram(s, t):
    return len(s) == len(t) and Counter(s) == Counter(t)`,
            javascript: `function isAnagram(s, t) {
    return s.length === t.length && [...s].sort().join('') === [...t].sort().join('');
}`,
        },
    },
    {
        title: 'Binary Search',
        shortDescription: 'Find the index of a target in a sorted array.',
        fullQuestion: `Given an array of distinct integers nums sorted in ascending order and an integer target, return the index of target in nums, or -1 if it is not there.

Aim for O(log n) time.

Example 1: nums = [-1, 0, 3, 5, 9, 12], target = 9 → 4
Example 2: nums = [-1, 0, 3, 5, 9, 12], target = 2 → -1

Constraints:
- 1 <= nums.length <= 100,000
- -10^9 <= nums[i], target <= 10^9
- All values in nums are distinct and sorted ascending.`,
        difficulty: { label: 'easy', numeric: 1 },
        concepts: ['binary search', 'array'],
        signature: { fn: 'search', params: [['nums', 'int[]'], ['target', 'int']], returns: 'int' },
        edgeCases: ['Single element, found and not found', 'Target smaller than every value', 'Target larger than every value', 'Target at the first or last index', 'Large values (mid overflow in some languages)'],
        hint: {
            nudge: 'If you look at the middle element, which half can you rule out?',
            guide: 'Keep two pointers lo and hi. Compare the middle with target and move one pointer past the middle each time.',
            direction: 'lo = 0, hi = n - 1. While lo <= hi: mid = lo + (hi - lo) / 2. If nums[mid] == target return mid; if it is smaller set lo = mid + 1, otherwise hi = mid - 1. Return -1 when the loop ends.',
        },
        publicTests: [
            { input: { nums: [-1, 0, 3, 5, 9, 12], target: 9 }, output: 4 },
            { input: { nums: [-1, 0, 3, 5, 9, 12], target: 2 }, output: -1 },
        ],
        hiddenTests: [
            { input: { nums: [5], target: 5 }, output: 0 },
            { input: { nums: [5], target: -5 }, output: -1 },
            { input: { nums: [1, 3], target: 3 }, output: 1 },
            { input: { nums: [1, 3, 5, 7], target: 1 }, output: 0 },
            { input: { nums: [1, 3, 5, 7], target: 0 }, output: -1 },
            { input: { nums: [1, 3, 5, 7], target: 8 }, output: -1 },
            { input: { nums: [1, 3, 5, 7], target: 4 }, output: -1 },
            { input: { nums: [-1000000000, 0, 1000000000], target: 1000000000 }, output: 2 },
            { input: { nums: sortedDistinct(51, 100000, -1000000000, 1000000000), target: sortedDistinct(51, 100000, -1000000000, 1000000000)[77777] }, output: 77777 },
        ],
        reference: {
            python: `def search(nums, target):
    lo, hi = 0, len(nums) - 1
    while lo <= hi:
        mid = (lo + hi) // 2
        if nums[mid] == target:
            return mid
        if nums[mid] < target:
            lo = mid + 1
        else:
            hi = mid - 1
    return -1`,
            javascript: `function search(nums, target) {
    return nums.indexOf(target);
}`,
        },
    },

    // ──────────────────────────── MEDIUM ────────────────────────────
    {
        title: 'Longest Substring Without Repeating Characters',
        shortDescription: 'Find the length of the longest substring with all distinct characters.',
        fullQuestion: `Given a string s, return the length of the longest substring (a contiguous block of characters) that contains no repeated character.

Example 1: s = "abcabcbb" → 3 ("abc")
Example 2: s = "bbbbb" → 1 ("b")
Example 3: s = "pwwkew" → 3 ("wke"; "pwke" is a subsequence, not a substring)

Constraints:
- 0 <= s.length <= 50,000
- s consists of English letters, digits, symbols and spaces.`,
        difficulty: { label: 'medium', numeric: 4 },
        concepts: ['sliding window', 'hashing', 'string'],
        signature: { fn: 'lengthOfLongestSubstring', params: [['s', 'string']], returns: 'int' },
        edgeCases: ['Empty string', 'A single space', 'All characters the same', 'Repeat that is outside the current window ("abba")', 'Restart in the middle ("dvdf")', 'Large input'],
        hint: {
            nudge: 'When you hit a repeated character, does the window have to restart from scratch?',
            guide: 'Use a sliding window with a map from character to its last index. On a repeat, move the left edge just past the previous occurrence, but never backwards.',
            direction: 'Keep start = 0 and a map last. For each index i with character c: if c is in last and last[c] >= start, set start = last[c] + 1. Then set last[c] = i and best = max(best, i - start + 1).',
        },
        publicTests: [
            { input: { s: 'abcabcbb' }, output: 3 },
            { input: { s: 'bbbbb' }, output: 1 },
            { input: { s: 'pwwkew' }, output: 3 },
        ],
        hiddenTests: [
            { input: { s: '' }, output: 0 },
            { input: { s: ' ' }, output: 1 },
            { input: { s: 'au' }, output: 2 },
            { input: { s: 'dvdf' }, output: 3 },
            { input: { s: 'abba' }, output: 2 },
            { input: { s: 'tmmzuxt' }, output: 5 },
            { input: { s: 'a b!a' }, output: 4 },
            { input: { s: word(61, 50000, 'abcdefghijklmnopqrstuvwxyz') } },
            { input: { s: `${'ab'.repeat(20000)}${'abcdefghijklmnopqrstuvwxyz0123456789'}` }, output: 36 },
        ],
        reference: {
            python: `def length_of_longest_substring(s):
    last = {}
    start = best = 0
    for i, c in enumerate(s):
        if c in last and last[c] >= start:
            start = last[c] + 1
        last[c] = i
        best = max(best, i - start + 1)
    return best`,
            javascript: `function lengthOfLongestSubstring(s) {
    const inWindow = new Set();
    let left = 0, best = 0;
    for (let right = 0; right < s.length; right++) {
        while (inWindow.has(s[right])) inWindow.delete(s[left++]);
        inWindow.add(s[right]);
        best = Math.max(best, right - left + 1);
    }
    return best;
}`,
        },
    },
    {
        title: 'Product of Array Except Self',
        shortDescription: 'For each position, multiply every other element without using division.',
        fullQuestion: `Given an integer array nums, return an array answer where answer[i] is the product of every element of nums except nums[i].

Solve it in O(n) time without using division.

Example 1: nums = [1, 2, 3, 4] → [24, 12, 8, 6]
Example 2: nums = [-1, 1, 0, -3, 3] → [0, 0, 9, 0, 0]

Constraints:
- 2 <= nums.length <= 20,000
- -30 <= nums[i] <= 30
- Every product of a prefix or suffix fits in a 32-bit integer.`,
        difficulty: { label: 'medium', numeric: 5 },
        concepts: ['array', 'prefix sums'],
        signature: { fn: 'productExceptSelf', params: [['nums', 'int[]']], returns: 'int[]' },
        edgeCases: ['Exactly one zero', 'Two or more zeros', 'Negative numbers', 'Two elements', 'Large input'],
        hint: {
            nudge: 'Could you split "everything except i" into the part before i and the part after i?',
            guide: 'answer[i] = (product of everything left of i) × (product of everything right of i). Both can be built in one pass each.',
            direction: 'First pass left to right: answer[i] = running product before i. Second pass right to left: multiply answer[i] by a running product of everything after i. No division needed, and zeros just work.',
        },
        publicTests: [
            { input: { nums: [1, 2, 3, 4] }, output: [24, 12, 8, 6] },
            { input: { nums: [-1, 1, 0, -3, 3] }, output: [0, 0, 9, 0, 0] },
        ],
        hiddenTests: [
            { input: { nums: [2, 3] }, output: [3, 2] },
            { input: { nums: [0, 0] }, output: [0, 0] },
            { input: { nums: [0, 4, 0] }, output: [0, 0, 0] },
            { input: { nums: [5, 0, 2] }, output: [0, 10, 0] },
            { input: { nums: [-2, -3, 4] }, output: [-12, -8, 6] },
            { input: { nums: [1, 1, 1, 1] }, output: [1, 1, 1, 1] },
            // large: ±1 everywhere plus one 30, so products stay small
            { input: { nums: (() => { const a = ints(71, 20000, 0, 1).map((x) => (x ? 1 : -1)); a[12345] = 30; return a; })() } },
        ],
        reference: {
            python: `def product_except_self(nums):
    n = len(nums)
    out = [1] * n
    p = 1
    for i in range(n):
        out[i] = p
        p *= nums[i]
    p = 1
    for i in range(n - 1, -1, -1):
        out[i] *= p
        p *= nums[i]
    return out`,
            javascript: `function productExceptSelf(nums) {
    const zeros = nums.filter((x) => x === 0).length;
    const product = nums.reduce((p, x) => (x === 0 ? p : p * x), 1);
    return nums.map((x) => {
        if (zeros > 1) return 0;
        if (zeros === 1) return x === 0 ? product : 0;
        return product / x;
    });
}`,
        },
    },
    {
        title: 'Merge Intervals',
        shortDescription: 'Merge every group of overlapping intervals.',
        fullQuestion: `Given an array of intervals where intervals[i] = [start, end], merge all overlapping intervals and return the result sorted by start.

Two intervals overlap when one starts at or before the other ends, so [1, 4] and [4, 5] merge into [1, 5].

Example 1: intervals = [[1, 3], [2, 6], [8, 10], [15, 18]] → [[1, 6], [8, 10], [15, 18]]
Example 2: intervals = [[1, 4], [4, 5]] → [[1, 5]]

Constraints:
- 1 <= intervals.length <= 20,000
- 0 <= start <= end <= 10^6
- The input is not necessarily sorted.`,
        difficulty: { label: 'medium', numeric: 4 },
        concepts: ['sorting', 'array', 'intervals'],
        signature: { fn: 'merge', params: [['intervals', 'int[][]']], returns: 'int[][]' },
        edgeCases: ['Single interval', 'Unsorted input', 'Intervals that only touch at an end point', 'One interval containing another', 'Everything merges into one', 'Zero-length intervals', 'Large input'],
        hint: {
            nudge: 'Would the overlaps be easier to spot if the intervals were in some order?',
            guide: 'Sort by start. Then each interval either overlaps the last merged one or starts a new one.',
            direction: 'Sort intervals by start. Walk through them: if the current start <= the end of the last merged interval, extend that end to max(end, current end); otherwise append the current interval as a new merged interval.',
        },
        publicTests: [
            { input: { intervals: [[1, 3], [2, 6], [8, 10], [15, 18]] }, output: [[1, 6], [8, 10], [15, 18]] },
            { input: { intervals: [[1, 4], [4, 5]] }, output: [[1, 5]] },
        ],
        hiddenTests: [
            { input: { intervals: [[5, 7]] }, output: [[5, 7]] },
            { input: { intervals: [[4, 7], [1, 4]] }, output: [[1, 7]] },
            { input: { intervals: [[1, 10], [2, 3], [4, 5]] }, output: [[1, 10]] },
            { input: { intervals: [[8, 10], [1, 3], [2, 6], [15, 18]] }, output: [[1, 6], [8, 10], [15, 18]] },
            { input: { intervals: [[1, 2], [3, 4], [5, 6]] }, output: [[1, 2], [3, 4], [5, 6]] },
            { input: { intervals: [[2, 3], [2, 2], [3, 3], [1, 3], [5, 7], [2, 2], [4, 6]] }, output: [[1, 3], [4, 7]] },
            { input: { intervals: [[0, 0], [0, 0]] }, output: [[0, 0]] },
            { input: { intervals: [[1, 4], [0, 0]] }, output: [[0, 0], [1, 4]] },
            { input: { intervals: (() => { const s = ints(81, 20000, 0, 1000000); const l = ints(82, 20000, 0, 60); return s.map((x, i) => [x, Math.min(1000000, x + l[i])]); })() } },
        ],
        reference: {
            python: `def merge(intervals):
    out = []
    for start, end in sorted(intervals):
        if out and start <= out[-1][1]:
            out[-1][1] = max(out[-1][1], end)
        else:
            out.append([start, end])
    return out`,
            javascript: `function merge(intervals) {
    const sorted = intervals.map((x) => [...x]).sort((a, b) => a[0] - b[0]);
    const out = [];
    for (const [s, e] of sorted) {
        const last = out[out.length - 1];
        if (last && s <= last[1]) last[1] = Math.max(last[1], e);
        else out.push([s, e]);
    }
    return out;
}`,
        },
    },
    {
        title: 'Number of Islands',
        shortDescription: 'Count the groups of connected land cells in a grid.',
        fullQuestion: `You are given a grid as a list of strings, where each character is '1' (land) or '0' (water). Return the number of islands.

An island is a group of land cells connected horizontally or vertically (not diagonally). Everything outside the grid is water.

Example 1:
grid = ["11110",
        "11010",
        "11000",
        "00000"] → 1

Example 2:
grid = ["11000",
        "11000",
        "00100",
        "00011"] → 3

Constraints:
- 1 <= rows, columns <= 100
- Every string has the same length and contains only '0' and '1'.`,
        difficulty: { label: 'medium', numeric: 5 },
        concepts: ['graph', 'depth-first search', 'breadth-first search', 'matrix'],
        signature: { fn: 'numIslands', params: [['grid', 'string[]']], returns: 'int' },
        edgeCases: ['Single cell of land or water', 'All water', 'All land', 'Diagonal cells are not connected', 'One row or one column', 'A long winding island', 'Large grid'],
        hint: {
            nudge: 'When you find a land cell you have not seen, how much of the grid belongs to that same island?',
            guide: 'Scan every cell. Each time you find unvisited land, count one island and flood-fill (DFS or BFS) all land connected to it so it is not counted again.',
            direction: 'Loop over every cell. On an unvisited "1": increment the count, then use a stack or queue to visit its up/down/left/right neighbours that are "1", marking each as visited. Use your own stack rather than recursion to avoid running out of stack on big islands.',
        },
        publicTests: [
            { input: { grid: ['11110', '11010', '11000', '00000'] }, output: 1 },
            { input: { grid: ['11000', '11000', '00100', '00011'] }, output: 3 },
        ],
        hiddenTests: [
            { input: { grid: ['1'] }, output: 1 },
            { input: { grid: ['0'] }, output: 0 },
            { input: { grid: ['000', '000'] }, output: 0 },
            { input: { grid: ['111', '111', '111'] }, output: 1 },
            { input: { grid: ['101', '010', '101'] }, output: 5 },
            { input: { grid: ['1011011'] }, output: 3 },
            { input: { grid: ['1', '1', '0', '1'] }, output: 2 },
            { input: { grid: ['11111', '00001', '11101', '10001', '11111'] }, output: 1 },
            { input: { grid: Array.from({ length: 100 }, (_, r) => word(91 + r, 100, '0001100')) } },
            { input: { grid: Array.from({ length: 100 }, () => '1'.repeat(100)) }, output: 1 },
        ],
        reference: {
            python: `def num_islands(grid):
    rows, cols = len(grid), len(grid[0])
    seen = set()
    count = 0
    for r in range(rows):
        for c in range(cols):
            if grid[r][c] == '1' and (r, c) not in seen:
                count += 1
                seen.add((r, c))
                stack = [(r, c)]
                while stack:
                    y, x = stack.pop()
                    for ny, nx in ((y + 1, x), (y - 1, x), (y, x + 1), (y, x - 1)):
                        if 0 <= ny < rows and 0 <= nx < cols and grid[ny][nx] == '1' and (ny, nx) not in seen:
                            seen.add((ny, nx))
                            stack.append((ny, nx))
    return count`,
            javascript: `function numIslands(grid) {
    const g = grid.map((row) => [...row]);
    let count = 0;
    for (let r = 0; r < g.length; r++) {
        for (let c = 0; c < g[0].length; c++) {
            if (g[r][c] !== '1') continue;
            count++;
            const queue = [[r, c]];
            g[r][c] = '0';
            for (let i = 0; i < queue.length; i++) {
                const [y, x] = queue[i];
                for (const [ny, nx] of [[y + 1, x], [y - 1, x], [y, x + 1], [y, x - 1]]) {
                    if (g[ny] && g[ny][nx] === '1') { g[ny][nx] = '0'; queue.push([ny, nx]); }
                }
            }
        }
    }
    return count;
}`,
        },
    },
    {
        title: 'Coin Change',
        shortDescription: 'Find the fewest coins that add up to an amount.',
        fullQuestion: `You are given coin denominations coins and a target amount. Return the fewest number of coins needed to make exactly that amount, or -1 if it cannot be made. You have an unlimited supply of each coin.

Example 1: coins = [1, 2, 5], amount = 11 → 3 (5 + 5 + 1)
Example 2: coins = [2], amount = 3 → -1
Example 3: coins = [1], amount = 0 → 0

Constraints:
- 1 <= coins.length <= 12
- 1 <= coins[i] <= 2^31 - 1
- 0 <= amount <= 10^4`,
        difficulty: { label: 'medium', numeric: 6 },
        concepts: ['dynamic programming', 'breadth-first search'],
        signature: { fn: 'coinChange', params: [['coins', 'int[]'], ['amount', 'int']], returns: 'int' },
        edgeCases: ['Amount 0', 'Amount that cannot be made', 'Greedy (largest coin first) gives the wrong answer', 'Coins larger than the amount', 'Very large coin values', 'Large amount'],
        hint: {
            nudge: 'If you knew the best answer for every smaller amount, how would you get the answer for this one?',
            guide: 'Dynamic programming: best[a] = 1 + min(best[a - coin]) over the coins that fit. Taking the biggest coin first does not always work.',
            direction: 'Make an array best of size amount + 1 filled with "infinity", best[0] = 0. For a from 1 to amount, for each coin <= a: best[a] = min(best[a], best[a - coin] + 1). Return best[amount], or -1 if it is still infinity.',
        },
        publicTests: [
            { input: { coins: [1, 2, 5], amount: 11 }, output: 3 },
            { input: { coins: [2], amount: 3 }, output: -1 },
            { input: { coins: [1], amount: 0 }, output: 0 },
        ],
        hiddenTests: [
            { input: { coins: [1, 3, 4], amount: 6 }, output: 2 },
            { input: { coins: [2, 5, 10, 1], amount: 27 }, output: 4 },
            { input: { coins: [5], amount: 0 }, output: 0 },
            { input: { coins: [3, 7], amount: 1 }, output: -1 },
            { input: { coins: [2147483647], amount: 2 }, output: -1 },
            { input: { coins: [7, 2147483647, 3], amount: 13 }, output: 3 },
            { input: { coins: [186, 419, 83, 408], amount: 6249 }, output: 20 },
            { input: { coins: [1, 7, 13, 999, 4097], amount: 10000 } },
            { input: { coins: [9973, 9967], amount: 10000 }, output: -1 },
        ],
        reference: {
            python: `def coin_change(coins, amount):
    best = [0] + [amount + 1] * amount
    for a in range(1, amount + 1):
        for c in coins:
            if c <= a and best[a - c] + 1 < best[a]:
                best[a] = best[a - c] + 1
    return best[amount] if best[amount] <= amount else -1`,
            javascript: `function coinChange(coins, amount) {
    const dist = new Array(amount + 1).fill(-1);
    dist[0] = 0;
    const queue = [0];
    for (let i = 0; i < queue.length; i++) {
        const v = queue[i];
        for (const c of coins) {
            const next = v + c;
            if (next <= amount && dist[next] === -1) { dist[next] = dist[v] + 1; queue.push(next); }
        }
    }
    return dist[amount];
}`,
        },
    },

    // ───────────────────────────── HARD ─────────────────────────────
    {
        title: 'Trapping Rain Water',
        shortDescription: 'Compute how much rain water an elevation map can hold.',
        fullQuestion: `Given n non-negative integers representing an elevation map where every bar has width 1, compute how much water it can trap after raining.

Example 1: height = [0, 1, 0, 2, 1, 0, 1, 3, 2, 1, 2, 1] → 6
Example 2: height = [4, 2, 0, 3, 2, 5] → 9

Constraints:
- 1 <= height.length <= 50,000
- 0 <= height[i] <= 10^4`,
        difficulty: { label: 'hard', numeric: 7 },
        concepts: ['two pointers', 'stack', 'dynamic programming'],
        signature: { fn: 'trap', params: [['height', 'int[]']], returns: 'int' },
        edgeCases: ['Fewer than 3 bars', 'Strictly increasing or decreasing', 'Flat ground', 'A single deep valley', 'Several separate pools', 'Large input'],
        hint: {
            nudge: 'How much water can stand above one particular bar? What does that depend on?',
            guide: 'Water above bar i = min(highest bar to its left, highest bar to its right) - height[i]. You can get both maxima without an extra O(n²) scan.',
            direction: 'Use two pointers from both ends with leftMax and rightMax. Always move the side with the smaller height: update that side’s max, add max - height to the total, and step inward. This is O(n) time and O(1) space.',
        },
        publicTests: [
            { input: { height: [0, 1, 0, 2, 1, 0, 1, 3, 2, 1, 2, 1] }, output: 6 },
            { input: { height: [4, 2, 0, 3, 2, 5] }, output: 9 },
        ],
        hiddenTests: [
            { input: { height: [5] }, output: 0 },
            { input: { height: [2, 0] }, output: 0 },
            { input: { height: [1, 2, 3, 4, 5] }, output: 0 },
            { input: { height: [5, 4, 3, 2, 1] }, output: 0 },
            { input: { height: [3, 3, 3, 3] }, output: 0 },
            { input: { height: [5, 0, 5] }, output: 5 },
            { input: { height: [2, 0, 2, 0, 3, 0, 1] }, output: 5 },
            { input: { height: [0, 0, 0] }, output: 0 },
            { input: { height: [10000, ...new Array(49998).fill(0), 10000] }, output: 499980000 },
            { input: { height: ints(101, 50000, 0, 10000) } },
        ],
        reference: {
            python: `def trap(height):
    l, r = 0, len(height) - 1
    left_max = right_max = water = 0
    while l < r:
        if height[l] < height[r]:
            left_max = max(left_max, height[l])
            water += left_max - height[l]
            l += 1
        else:
            right_max = max(right_max, height[r])
            water += right_max - height[r]
            r -= 1
    return water`,
            javascript: `function trap(height) {
    const n = height.length;
    const right = new Array(n + 1).fill(0);
    for (let i = n - 1; i >= 0; i--) right[i] = Math.max(right[i + 1], height[i]);
    let left = 0, water = 0;
    for (let i = 0; i < n; i++) {
        left = Math.max(left, height[i]);
        water += Math.min(left, right[i]) - height[i];
    }
    return water;
}`,
        },
    },
    {
        title: 'Median of Two Sorted Arrays',
        shortDescription: 'Find the median of two sorted arrays combined.',
        fullQuestion: `Given two sorted arrays nums1 and nums2, return the median of all their numbers combined.

If the total count is odd, the median is the middle value. If it is even, it is the average of the two middle values.

Aim for O(log(m + n)) time.

Example 1: nums1 = [1, 3], nums2 = [2] → 2.0
Example 2: nums1 = [1, 2], nums2 = [3, 4] → 2.5

Constraints:
- 0 <= nums1.length, nums2.length <= 50,000
- 1 <= nums1.length + nums2.length
- -10^6 <= nums1[i], nums2[i] <= 10^6
- Both arrays are sorted ascending and may contain duplicates.`,
        difficulty: { label: 'hard', numeric: 8 },
        concepts: ['binary search', 'divide and conquer', 'array'],
        signature: { fn: 'findMedianSortedArrays', params: [['nums1', 'int[]'], ['nums2', 'int[]']], returns: 'double' },
        edgeCases: ['One array empty', 'Total length 1', 'Every value of one array below the other', 'Even and odd total length', 'Negative numbers and duplicates', 'Very different lengths', 'Large input'],
        hint: {
            nudge: 'The median splits all the numbers into a left half and a right half. Can you find that split without merging?',
            guide: 'Binary search on how many elements of the shorter array go into the left half. The rest of the left half comes from the other array.',
            direction: 'Make nums1 the shorter array. Binary search i in [0, m]; set j = (m + n + 1) / 2 - i. The split is right when nums1[i-1] <= nums2[j] and nums2[j-1] <= nums1[i] (treat out-of-range as -∞/+∞). Then the median comes from max of the left side and min of the right side.',
        },
        publicTests: [
            { input: { nums1: [1, 3], nums2: [2] }, output: 2 },
            { input: { nums1: [1, 2], nums2: [3, 4] }, output: 2.5 },
        ],
        hiddenTests: [
            { input: { nums1: [], nums2: [1] }, output: 1 },
            { input: { nums1: [2], nums2: [] }, output: 2 },
            { input: { nums1: [], nums2: [2, 3] }, output: 2.5 },
            { input: { nums1: [0, 0], nums2: [0, 0] }, output: 0 },
            { input: { nums1: [1, 2, 3], nums2: [4, 5, 6, 7] }, output: 4 },
            { input: { nums1: [5, 6, 7, 8], nums2: [1, 2] }, output: 5.5 },
            { input: { nums1: [-5, -3, -1], nums2: [-4, -2] }, output: -3 },
            { input: { nums1: [1, 1, 1], nums2: [1, 1, 2] }, output: 1 },
            { input: { nums1: [100], nums2: [1, 2, 3, 4, 5, 6, 7, 8, 9] }, output: 5.5 },
            { input: { nums1: [-1000000, 1000000], nums2: [999999] }, output: 999999 },
            { input: { nums1: sorted(111, 50000, -1000000, 1000000), nums2: sorted(112, 49999, -1000000, 1000000) } },
            { input: { nums1: sorted(113, 3, -1000000, 1000000), nums2: sorted(114, 50000, -1000000, 1000000) } },
        ],
        reference: {
            python: `def find_median_sorted_arrays(nums1, nums2):
    merged = sorted(nums1 + nums2)
    n = len(merged)
    if n % 2:
        return float(merged[n // 2])
    return (merged[n // 2 - 1] + merged[n // 2]) / 2`,
            javascript: `function findMedianSortedArrays(nums1, nums2) {
    const all = [];
    let i = 0, j = 0;
    while (i < nums1.length || j < nums2.length) {
        if (j >= nums2.length || (i < nums1.length && nums1[i] <= nums2[j])) all.push(nums1[i++]);
        else all.push(nums2[j++]);
    }
    const mid = all.length >> 1;
    return all.length % 2 ? all[mid] : (all[mid - 1] + all[mid]) / 2;
}`,
        },
    },
    {
        title: 'Edit Distance',
        shortDescription: 'Find the fewest single-character edits that turn one word into another.',
        fullQuestion: `Given two strings word1 and word2, return the minimum number of operations needed to turn word1 into word2.

Allowed operations, each counting as one:
- insert a character
- delete a character
- replace a character

Example 1: word1 = "horse", word2 = "ros" → 3 (horse → rorse → rose → ros)
Example 2: word1 = "intention", word2 = "execution" → 5

Constraints:
- 0 <= word1.length, word2.length <= 400
- Both consist of lowercase English letters.`,
        difficulty: { label: 'hard', numeric: 7 },
        concepts: ['dynamic programming', 'string'],
        signature: { fn: 'minDistance', params: [['word1', 'string'], ['word2', 'string']], returns: 'int' },
        edgeCases: ['Both empty', 'One empty', 'Identical words', 'No characters in common', 'One word inside the other', 'Long words (plain recursion is far too slow)'],
        hint: {
            nudge: 'If the last characters match, what is left to solve? If they do not, what are your three choices?',
            guide: 'Let dp[i][j] be the distance between the first i characters of word1 and the first j of word2. Each cell depends only on its left, upper and upper-left neighbours.',
            direction: 'dp[i][0] = i and dp[0][j] = j. For i, j >= 1: if word1[i-1] == word2[j-1] then dp[i][j] = dp[i-1][j-1], otherwise 1 + min(dp[i-1][j] (delete), dp[i][j-1] (insert), dp[i-1][j-1] (replace)). The answer is dp[m][n].',
        },
        publicTests: [
            { input: { word1: 'horse', word2: 'ros' }, output: 3 },
            { input: { word1: 'intention', word2: 'execution' }, output: 5 },
        ],
        hiddenTests: [
            { input: { word1: '', word2: '' }, output: 0 },
            { input: { word1: '', word2: 'abc' }, output: 3 },
            { input: { word1: 'abc', word2: '' }, output: 3 },
            { input: { word1: 'same', word2: 'same' }, output: 0 },
            { input: { word1: 'abc', word2: 'xyz' }, output: 3 },
            { input: { word1: 'a', word2: 'b' }, output: 1 },
            { input: { word1: 'ab', word2: 'ba' }, output: 2 },
            { input: { word1: 'kitten', word2: 'sitting' }, output: 3 },
            { input: { word1: 'abcdef', word2: 'xxabcdefxx' }, output: 4 },
            { input: { word1: word(121, 400, 'abcd'), word2: word(122, 400, 'abcd') } },
            { input: { word1: 'a'.repeat(400), word2: 'b'.repeat(399) }, output: 400 },
        ],
        reference: {
            python: `def min_distance(word1, word2):
    prev = list(range(len(word2) + 1))
    for i, a in enumerate(word1, 1):
        cur = [i] + [0] * len(word2)
        for j, b in enumerate(word2, 1):
            cur[j] = prev[j - 1] if a == b else 1 + min(prev[j - 1], prev[j], cur[j - 1])
        prev = cur
    return prev[-1]`,
            javascript: `function minDistance(word1, word2) {
    const m = word1.length, n = word2.length;
    const dp = Array.from({ length: m + 1 }, (_, i) => Array.from({ length: n + 1 }, (_, j) => (i === 0 ? j : j === 0 ? i : 0)));
    for (let i = 1; i <= m; i++) {
        for (let j = 1; j <= n; j++) {
            dp[i][j] = word1[i - 1] === word2[j - 1]
                ? dp[i - 1][j - 1]
                : 1 + Math.min(dp[i - 1][j], dp[i][j - 1], dp[i - 1][j - 1]);
        }
    }
    return dp[m][n];
}`,
        },
    },
    {
        title: 'Minimum Window Substring',
        shortDescription: 'Find the shortest substring that contains every character of another string.',
        fullQuestion: `Given strings s and t, return the shortest substring of s that contains every character of t, including duplicates. If there is no such substring, return the empty string "".

The tests are built so the shortest window is unique.

Example 1: s = "ADOBECODEBANC", t = "ABC" → "BANC"
Example 2: s = "a", t = "a" → "a"
Example 3: s = "a", t = "aa" → "" (s has only one 'a')

Constraints:
- 1 <= s.length, t.length <= 50,000
- s and t consist of upper- and lowercase English letters.`,
        difficulty: { label: 'hard', numeric: 8 },
        concepts: ['sliding window', 'hashing', 'string'],
        signature: { fn: 'minWindow', params: [['s', 'string'], ['t', 'string']], returns: 'string' },
        edgeCases: ['t longer than s', 'No valid window', 'Duplicate characters in t', 'Window is the whole string', 'Window at the very start or end', 'Upper and lowercase are different characters', 'Large input'],
        hint: {
            nudge: 'Once a window contains everything you need, can you make it smaller from the left?',
            guide: 'Use a sliding window with counts of what t still needs. Grow the right edge until the window is valid, then shrink the left edge while it stays valid, recording the shortest.',
            direction: 'Count the characters of t into need, and missing = len(t). Move right over s: if need[c] > 0, missing--; then need[c]--. When missing == 0, advance left while need[s[left]] < 0 (restoring counts), record the window if it is the shortest so far, then give up s[left] (need++, missing++) and move left one step.',
        },
        publicTests: [
            { input: { s: 'ADOBECODEBANC', t: 'ABC' }, output: 'BANC' },
            { input: { s: 'a', t: 'a' }, output: 'a' },
            { input: { s: 'a', t: 'aa' }, output: '' },
        ],
        hiddenTests: [
            { input: { s: 'ab', t: 'abc' }, output: '' },
            { input: { s: 'abc', t: 'd' }, output: '' },
            { input: { s: 'aa', t: 'aa' }, output: 'aa' },
            { input: { s: 'abcxa', t: 'aa' }, output: 'abcxa' },
            { input: { s: 'bba', t: 'ab' }, output: 'ba' },
            { input: { s: 'abcde', t: 'ea' }, output: 'abcde' },
            { input: { s: 'xyzab', t: 'b' }, output: 'b' },
            { input: { s: 'aA', t: 'A' }, output: 'A' },
            { input: { s: 'aaaaaaaaaaaabbbbbcdd', t: 'abcdd' }, output: 'abbbbbcdd' },
            // large: X, Y and Z appear only once, close together, so that is the only window
            { input: { s: `${word(131, 30000, 'abcdefghij')}XmmYnZ${word(132, 19994, 'abcdefghij')}`, t: 'ZYX' }, output: 'XmmYnZ' },
            { input: { s: word(133, 50000, 'ab'), t: `${'a'.repeat(30000)}c` }, output: '' },
        ],
        // the problem promises one shortest window; check that by brute force on the small tests
        check({ s, t }) {
            if (s.length > 200) return;
            const need = {};
            for (const c of t) need[c] = (need[c] ?? 0) + 1;
            const covers = (w) => { const have = {}; for (const c of w) have[c] = (have[c] ?? 0) + 1; return Object.keys(need).every((c) => (have[c] ?? 0) >= need[c]); };
            for (let len = 1; len <= s.length; len++) {
                const found = new Set();
                for (let i = 0; i + len <= s.length; i++) if (covers(s.slice(i, i + len))) found.add(i);
                if (found.size > 1) throw new Error(`minWindow test ${JSON.stringify({ s, t })} has ${found.size} shortest windows`);
                if (found.size === 1) return;
            }
        },
        reference: {
            python: `from collections import Counter

def min_window(s, t):
    need = Counter(t)
    missing = len(t)
    left = 0
    best = None
    for right, c in enumerate(s):
        if need[c] > 0:
            missing -= 1
        need[c] -= 1
        if missing == 0:
            while need[s[left]] < 0:
                need[s[left]] += 1
                left += 1
            if best is None or right - left + 1 < best[1] - best[0]:
                best = (left, right + 1)
            need[s[left]] += 1
            missing += 1
            left += 1
    return s[best[0]:best[1]] if best else ''`,
            javascript: `function minWindow(s, t) {
    const need = new Map();
    for (const c of t) need.set(c, (need.get(c) || 0) + 1);
    let have = 0, left = 0, bestLen = Infinity, bestStart = 0;
    const window = new Map();
    for (let right = 0; right < s.length; right++) {
        const c = s[right];
        window.set(c, (window.get(c) || 0) + 1);
        if (need.has(c) && window.get(c) === need.get(c)) have++;
        while (have === need.size) {
            if (right - left + 1 < bestLen) { bestLen = right - left + 1; bestStart = left; }
            const d = s[left++];
            window.set(d, window.get(d) - 1);
            if (need.has(d) && window.get(d) < need.get(d)) have--;
        }
    }
    return bestLen === Infinity ? '' : s.slice(bestStart, bestStart + bestLen);
}`,
        },
    },
    {
        title: 'Largest Rectangle in Histogram',
        shortDescription: 'Find the area of the largest rectangle that fits under a histogram.',
        fullQuestion: `Given an array heights where heights[i] is the height of a bar of width 1, return the area of the largest rectangle that fits entirely inside the histogram.

Example 1: heights = [2, 1, 5, 6, 2, 3] → 10 (the bars of height 5 and 6, width 2)
Example 2: heights = [2, 4] → 4

Constraints:
- 1 <= heights.length <= 50,000
- 0 <= heights[i] <= 10^4`,
        difficulty: { label: 'hard', numeric: 9 },
        concepts: ['monotonic stack', 'array'],
        signature: { fn: 'largestRectangleArea', params: [['heights', 'int[]']], returns: 'int' },
        edgeCases: ['Single bar', 'All bars the same height', 'Strictly increasing', 'Strictly decreasing', 'Zero-height bars splitting the histogram', 'Large input (O(n²) is too slow)'],
        hint: {
            nudge: 'For each bar, how far could a rectangle of exactly that bar’s height stretch to the left and right?',
            guide: 'A bar’s rectangle stretches until the first shorter bar on each side. A stack of increasing heights finds those boundaries in one pass.',
            direction: 'Keep a stack of indices with increasing heights. For each i (plus a final sentinel of height 0): while the bar on top of the stack is taller than heights[i], pop it; its width runs from the new stack top + 1 to i - 1, so area = height × (i - top - 1). Track the maximum.',
        },
        publicTests: [
            { input: { heights: [2, 1, 5, 6, 2, 3] }, output: 10 },
            { input: { heights: [2, 4] }, output: 4 },
        ],
        hiddenTests: [
            { input: { heights: [7] }, output: 7 },
            { input: { heights: [0] }, output: 0 },
            { input: { heights: [3, 3, 3, 3] }, output: 12 },
            { input: { heights: [1, 2, 3, 4, 5] }, output: 9 },
            { input: { heights: [5, 4, 3, 2, 1] }, output: 9 },
            { input: { heights: [2, 0, 2] }, output: 2 },
            { input: { heights: [4, 2, 0, 3, 2, 5] }, output: 6 },
            { input: { heights: [6, 2, 5, 4, 5, 1, 6] }, output: 12 },
            { input: { heights: new Array(50000).fill(10000) }, output: 500000000 },
            { input: { heights: Array.from({ length: 50000 }, (_, i) => i % 10000) } },
            { input: { heights: ints(141, 50000, 0, 10000) } },
        ],
        reference: {
            python: `def largest_rectangle_area(heights):
    stack = []
    best = 0
    for i, h in enumerate(heights + [0]):
        while stack and heights[stack[-1]] > h:
            top = stack.pop()
            width = i - stack[-1] - 1 if stack else i
            best = max(best, heights[top] * width)
        stack.append(i)
    return best`,
            javascript: `function largestRectangleArea(heights) {
    // divide and conquer on the lowest bar, with a sparse table for range-minimum lookups
    const n = heights.length;
    const lg = new Array(n + 1).fill(0);
    for (let i = 2; i <= n; i++) lg[i] = lg[i >> 1] + 1;
    const table = [heights.map((_, i) => i)];
    for (let k = 1; (1 << k) <= n; k++) {
        const prev = table[k - 1], row = [];
        for (let i = 0; i + (1 << k) <= n; i++) {
            const a = prev[i], b = prev[i + (1 << (k - 1))];
            row.push(heights[a] <= heights[b] ? a : b);
        }
        table.push(row);
    }
    const minIdx = (l, r) => { const k = lg[r - l + 1]; const a = table[k][l], b = table[k][r - (1 << k) + 1]; return heights[a] <= heights[b] ? a : b; };
    let best = 0;
    const stack = [[0, n - 1]];
    while (stack.length) {
        const [l, r] = stack.pop();
        if (l > r) continue;
        const m = minIdx(l, r);
        best = Math.max(best, heights[m] * (r - l + 1));
        stack.push([l, m - 1], [m + 1, r]);
    }
    return best;
}`,
        },
    },
];
