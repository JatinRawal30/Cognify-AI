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

    // What the candidate has selected on this page right now: in the editor, or in the problem statement or chat.
    // Read when they copy, cut or start dragging it, so a later paste of the same text counts as internal.
    const selectedOnPage = () => {
      if (!editor.hasTextFocus()) return document.getSelection()?.toString() ?? '';
      const text = (editor.getSelections() ?? []).map((s) => model.getValueInRange(s)).join('\n');
      return text || model.getLineContent(editor.getPosition()?.lineNumber ?? 1); // nothing selected: Monaco copies the whole line
    };
    const onCopy = () => collector.recordCopy(selectedOnPage());
    // text dragged into the editor never fires a paste event, so it is recorded here
    const onDrop = (e: DragEvent) => {
      const text = e.dataTransfer?.getData('text/plain');
      if (text) collector.recordPaste(editor.getPosition()?.lineNumber ?? 1, text, Date.now());
    };
    const editorNode = editor.getDomNode();
    // capture phase: a cut must be read before the editor removes the text
    document.addEventListener('copy', onCopy, true);
    document.addEventListener('cut', onCopy, true);
    document.addEventListener('dragstart', onCopy, true);
    editorNode?.addEventListener('drop', onDrop, true);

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
      document.removeEventListener('copy', onCopy, true);
      document.removeEventListener('cut', onCopy, true);
      document.removeEventListener('dragstart', onCopy, true);
      editorNode?.removeEventListener('drop', onDrop, true);
      subscriptions.forEach((s) => s.dispose());
    };
  }, [editor, active]);
}
