// small stroke icons for panel tabs and buttons; decorative, so hidden from screen readers
const PATHS = {
  description: 'M7 3h7l5 5v13H7zM14 3v5h5M10 13h6M10 17h6',
  code: 'M8 7l-5 5 5 5M16 7l5 5-5 5',
  chat: 'M4 5h16v11H9l-5 4z',
  play: 'M7 5l12 7-12 7z',
  upload: 'M12 16V4M7 9l5-5 5 5M5 20h14',
  check: 'M4 4h16v16H4zM8 12l3 3 5-6',
  terminal: 'M4 6l6 6-6 6M12 19h8',
  expand: 'M4 9V4h5M15 4h5v5M20 15v5h-5M9 20H4v-5',
  shrink: 'M9 4v5H4M20 9h-5V4M15 20v-5h5M4 15h5v5',
  chevronUp: 'M6 15l6-6 6 6',
  chevronDown: 'M6 9l6 6 6-6',
};

export function Icon({ name, className }: { name: keyof typeof PATHS; className?: string }) {
  return (
    <svg className={className} width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor"
      strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={PATHS[name]} />
    </svg>
  );
}
