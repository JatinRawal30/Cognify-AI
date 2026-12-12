// Turns editor activity into the 'telemetry' batches the server's stuck detection reads (server docs/api.md, section 7).
// No React or Monaco in here, so the maths can be tested on its own.

const IDLE_GAP_MS = 2_000; // a longer gap between keystrokes counts as idle
const LINE_FLUSH_MS = 5_000; // a line that keeps changing is reported at least this often
const MAX_ITEMS = 500; // per array per batch: the server rejects a bigger batch whole
const MAX_TEXT = 10_000;
const MAX_CODE = 50_000;
const MAX_COPIES = 20; // how many things copied on this page are remembered

export type Range = { startLineNumber: number; startColumn: number; endLineNumber: number; endColumn: number };
export type Change = { range: Range; rangeLength: number; text: string };

type Edit = { timestamp: number; changes: Change[] };
// internal: the text was copied on this page (own code, the problem statement, the chat); external: brought in from elsewhere
type Paste = { timestamp: number; line: number; text: string; source: 'internal' | 'external' };
type TabEvent = { type: 'TAB_AWAY' | 'TAB_RETURN'; timestamp: number; durationMs?: number };
type LineUpdate = {
  line: number;
  timestamp: number;
  content: string;
  metrics: {
    activeMs: number; idleMs: number; delayMs: number; delayOutlier: boolean;
    churnRatio: number; churnAdded: number; churnDeleted: number;
    undoCount: number; redoCount: number; keystrokeRate: number; idleFlag: boolean;
  };
};

export type TelemetryBatch = { code?: string; edits: Edit[]; pastes: Paste[]; lineUpdates: LineUpdate[]; tabEvents: TabEvent[] };

// what happened on one line since its last lineUpdate
type Interval = {
  startedAt: number; activeMs: number; idleMs: number; delayMs: number;
  added: number; deleted: number; undo: number; redo: number; keys: number; idleFlag: boolean;
};

export class TelemetryCollector {
  private edits: Edit[] = [];
  private pastes: Paste[] = [];
  private lineUpdates: LineUpdate[] = [];
  private tabEvents: TabEvent[] = [];
  private codeChanged = false;
  private intervals = new Map<number, Interval>();
  private lastKeyAt: number | null = null;
  private pauses: number[] = []; // every delayMs so far, for the outlier check
  private awayAt: number | null = null;
  private copies: string[] = []; // what was copied on this page, without whitespace, oldest first

  private getLine: (line: number) => string;

  // getLine reads a line's current text when its update is sent
  constructor(getLine: (line: number) => string) {
    this.getLine = getLine;
  }

  // one editor change event = one keystroke (or one undo, paste, ...)
  recordChange(changes: Change[], { now, undo = false, redo = false }: { now: number; undo?: boolean; redo?: boolean }) {
    if (changes.length === 0) return;
    this.codeChanged = true;
    this.edits.push({
      timestamp: now,
      changes: changes.slice(0, 50).map((c) => ({ range: pickRange(c.range), rangeLength: c.rangeLength, text: c.text.slice(0, MAX_TEXT) })),
    });

    const gap = this.lastKeyAt === null ? 0 : now - this.lastKeyAt;
    this.lastKeyAt = now;

    const line = changes[0].range.startLineNumber;
    let interval = this.intervals.get(line);
    if (!interval) {
      interval = { startedAt: now, activeMs: 0, idleMs: 0, delayMs: gap, added: 0, deleted: 0, undo: 0, redo: 0, keys: 0, idleFlag: false };
      this.intervals.set(line, interval);
    }
    if (gap > IDLE_GAP_MS) {
      interval.idleMs += gap;
      interval.idleFlag = true;
    } else {
      interval.activeMs += gap;
    }
    for (const c of changes) {
      interval.added += c.text.length;
      interval.deleted += c.rangeLength;
    }
    if (undo) interval.undo++;
    if (redo) interval.redo++;
    interval.keys++;

    if (now - interval.startedAt >= LINE_FLUSH_MS) this.closeLine(line, now);
  }

  // the cursor moved: every line it left that has unsent changes gets reported
  recordCursor(line: number, now: number) {
    for (const changed of [...this.intervals.keys()]) if (changed !== line) this.closeLine(changed, now);
  }

  // text copied, cut or dragged on this page, so pasting it back isn't mistaken for code from outside
  recordCopy(text: string) {
    const flat = squash(text);
    if (!flat) return;
    this.copies.push(flat);
    if (this.copies.length > MAX_COPIES) this.copies.shift();
  }

  // the browser never says where clipboard text came from, so: anything not copied on this page is external.
  // Whitespace is ignored because the editor re-indents what it pastes.
  recordPaste(line: number, text: string, now: number) {
    const flat = squash(text);
    const source = !flat || this.copies.some((copy) => copy.includes(flat)) ? 'internal' : 'external';
    this.pastes.push({ timestamp: now, line, text: text.slice(0, MAX_TEXT), source });
  }

  recordVisibility(hidden: boolean, now: number) {
    if (hidden) {
      this.awayAt = now;
      this.tabEvents.push({ type: 'TAB_AWAY', timestamp: now });
    } else if (this.awayAt !== null) {
      this.tabEvents.push({ type: 'TAB_RETURN', timestamp: now, durationMs: now - this.awayAt });
      this.awayAt = null;
    }
  }

  // everything collected since the last take, or null if nothing happened. Over-limit items wait for the next batch.
  take(getCode: () => string): TelemetryBatch | null {
    const code = this.codeChanged ? getCode() : undefined;
    this.codeChanged = false;
    const batch: TelemetryBatch = {
      ...(code !== undefined && code.length <= MAX_CODE && { code }),
      edits: this.edits.splice(0, MAX_ITEMS),
      pastes: this.pastes.splice(0, MAX_ITEMS),
      lineUpdates: this.lineUpdates.splice(0, MAX_ITEMS),
      tabEvents: this.tabEvents.splice(0, MAX_ITEMS),
    };
    const empty = batch.code === undefined && !batch.edits.length && !batch.pastes.length && !batch.lineUpdates.length && !batch.tabEvents.length;
    return empty ? null : batch;
  }

  private closeLine(line: number, now: number) {
    const i = this.intervals.get(line);
    if (!i) return;
    this.intervals.delete(line);
    if (line > 10_000) return; // the server's limit; a file that long isn't an interview answer

    const median = medianOf(this.pauses);
    this.pauses.push(i.delayMs);
    const activeSeconds = i.activeMs / 1000;

    this.lineUpdates.push({
      line,
      timestamp: now,
      content: this.getLine(line).slice(0, 2_000),
      metrics: {
        activeMs: i.activeMs,
        idleMs: i.idleMs,
        delayMs: i.delayMs,
        delayOutlier: this.pauses.length > 5 && i.delayMs > 3 * median, // too few pauses so far to call one unusual
        churnRatio: (i.added + i.deleted) / Math.max(1, i.added - i.deleted), // 1 = typed straight through
        churnAdded: i.added,
        churnDeleted: i.deleted,
        undoCount: i.undo,
        redoCount: i.redo,
        keystrokeRate: activeSeconds > 0 ? i.keys / activeSeconds : 0,
        idleFlag: i.idleFlag,
      },
    });
  }
}

// Monaco's ranges are class instances with extra fields; the server's schema wants exactly these four
const pickRange = ({ startLineNumber, startColumn, endLineNumber, endColumn }: Range): Range =>
  ({ startLineNumber, startColumn, endLineNumber, endColumn });

function medianOf(values: number[]) {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  return sorted[Math.floor(sorted.length / 2)];
}

const squash = (text: string) => text.replace(/\s+/g, '');
