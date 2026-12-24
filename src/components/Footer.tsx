interface FooterProps {
  onOpenPrivacy: () => void;
  hasBottomBar?: boolean;
}

export function Footer({ onOpenPrivacy, hasBottomBar = false }: FooterProps) {
  return (
    <footer
      className={`mt-auto border-t px-4 pt-6 text-center text-xs leading-relaxed sm:px-6 ${
        hasBottomBar ? 'pb-32' : 'pb-10'
      }`}
      style={{
        borderColor: 'var(--rule)',
        color: 'var(--ink-muted)',
      }}
    >
      <p>AI can make mistakes. Check important points in your textbook.</p>
      <p className="mt-1 font-semibold" style={{ color: 'var(--ink)' }}>
        Built at Build with AI: 0→1, BGIEM Jabalpur
      </p>
      <div className="mt-3">
        <button
          type="button"
          onClick={onOpenPrivacy}
          className="pressable min-h-[44px] rounded-full border px-4 py-2 text-xs font-semibold"
          style={{
            borderColor: 'var(--rule)',
            backgroundColor: 'var(--surface)',
            color: 'var(--accent-text)',
          }}
        >
          Privacy &amp; security
        </button>
      </div>
    </footer>
  );
}
