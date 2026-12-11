import type { OnMount } from '@monaco-editor/react';
import { useEffect, useRef } from 'react';
import { TelemetryCollector, type TelemetryBatch } from './telemetry';

export type MonacoEditor = Parameters<OnMount>[0];

const SEND_EVERY_MS = 1_000; // the server asks for a batch every 0.5-2 s while something changes

// Watches the editor and the tab while the interview is active and sends what it saw.
// send() returns false while disconnected; the batch then stays here and goes with the next one.
export function useTelemetry(editor: MonacoEditor | null, active: boolean, send: (build: () => TelemetryBatch | null) => boolean) {
  const sendRef = useRef(send);
  useEffect(() => {
    sendRef.current = send;
  });

  useEffect(() => {
    const model = editor?.getModel();
    if (!editor || !model || !active) return;

    const collector = new TelemetryCollector((line) => (line <= model.getLineCount() ? model.getLineContent(line) : ''));
    const flush = () => sendRef.current(() => collector.take(() => model.getValue()));

    const subscriptions = [
      editor.onDidChangeModelContent((e) => {
        if (e.isFlush) return; // the whole value was replaced by code (a restore), not typed
        collector.recordChange(e.changes, { now: Date.now(), undo: e.isUndoing, redo: e.isRedoing });
      }),
      editor.onDidChangeCursorPosition((e) => collector.recordCursor(e.position.lineNumber, Date.now())),
      editor.onDidPaste((e) => collector.recordPaste(e.range.startLineNumber, model.getValueInRange(e.range), Date.now())),
    ];

    const onVisibility = () => {
      collector.recordVisibility(document.hidden, Date.now());
      flush(); // tab switches go out at once
    };
    document.addEventListener('visibilitychange', onVisibility);
    const timer = setInterval(flush, SEND_EVERY_MS);

    return () => {
      flush(); // what's left, e.g. when the interview ends
      clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
      subscriptions.forEach((s) => s.dispose());
    };
  }, [editor, active]);
}
