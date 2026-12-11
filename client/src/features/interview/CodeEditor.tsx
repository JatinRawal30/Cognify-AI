import Editor, { type BeforeMount, type OnMount } from '@monaco-editor/react';
import type { Language } from '../../shared/types';

// Monaco's dark theme with our editor background
const defineTheme: BeforeMount = (monaco) => {
  monaco.editor.defineTheme('cognify', {
    base: 'vs-dark',
    inherit: true,
    rules: [],
    colors: { 'editor.background': '#262626' },
  });
};

type Props = { language: Language; value: string; onChange: (code: string) => void; onReady?: OnMount };

export function CodeEditor({ language, value, onChange, onReady }: Props) {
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
      onChange={(v) => onChange(v ?? '')}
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
      }}
    />
  );
}
