import Editor, { type BeforeMount, type OnMount } from '@monaco-editor/react';
import type { Language } from '../../shared/types';

// Monaco's dark theme with our panel background, purple keywords and quiet comments and line numbers
const defineTheme: BeforeMount = (monaco) => {
  monaco.editor.defineTheme('cognify', {
    base: 'vs-dark',
    inherit: true,
    rules: [
      { token: 'keyword', foreground: 'c792ea' },
      { token: 'comment', foreground: '7a7a7a', fontStyle: 'italic' },
      { token: 'string', foreground: 'c3e88d' },
      { token: 'number', foreground: 'f78c6c' },
    ],
    colors: {
      'editor.background': '#262626',
      'editorLineNumber.foreground': '#5a5a5a',
      'editorLineNumber.activeForeground': '#a0a0a0',
      'editor.lineHighlightBackground': '#2d2d2d',
    },
  });
};

type Props = { language: Language; value: string; onChange?: (code: string) => void; onReady?: OnMount; readOnly?: boolean };

export function CodeEditor({ language, value, onChange, onReady, readOnly = false }: Props) {
  const handleMount: OnMount = (editor, monaco) => {
    // Monaco measures character widths on start; if the web font arrives later the cursor drifts, so measure again
    document.fonts.ready.then(() => monaco.editor.remeasureFonts());
    onReady?.(editor, monaco);
  };

  return (
    <Editor
      height="100%"
      language={language} // our language names match Monaco's ids
      value={value}
      onChange={(v) => onChange?.(v ?? '')}
      theme="cognify"
      beforeMount={defineTheme}
      onMount={handleMount}
      loading="Loading editor…"
      options={{
        fontFamily: "'Fragment Mono', ui-monospace, monospace",
        fontSize: 14,
        lineHeight: 22,
        tabSize: 4,
        minimap: { enabled: false },
        scrollBeyondLastLine: false,
        automaticLayout: true, // re-fit when the chat panel opens or closes
        padding: { top: 16 },
        readOnly,
        domReadOnly: readOnly,
        scrollbar: { alwaysConsumeMouseWheel: !readOnly }, // a read-only editor sits in a scrolling page
      }}
    />
  );
}
