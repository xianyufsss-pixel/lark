export function Logo({ className = '', inverted = false }: { className?: string; inverted?: boolean }) {
  return (
    <div
      data-lark-logo=""
      className={`flex items-center justify-center overflow-hidden rounded-[11px] ${
        inverted ? 'bg-white text-ink' : 'bg-ink text-white'
      } ${className}`}
    >
      <svg viewBox="0 0 24 24" className="h-[58%] w-[58%]" fill="none">
        <path
          d="M12 2.5c0 5.2 4.3 9.5 9.5 9.5-5.2 0-9.5 4.3-9.5 9.5 0-5.2-4.3-9.5-9.5-9.5 5.2 0 9.5-4.3 9.5-9.5Z"
          fill="currentColor"
        />
      </svg>
    </div>
  );
}
