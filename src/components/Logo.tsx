export function Arch({ className }: { className?: string }) {
  return (
    <svg className={className} viewBox="0 0 100 120" fill="none" aria-hidden="true">
      <path className="arch-a" d="M14 116 C14 56 34 18 74 8" stroke="#A7A57E" strokeWidth="22" strokeLinecap="round" />
      <path className="arch-b" d="M30 116 C30 66 46 34 78 22" stroke="#3A7C97" strokeWidth="9" strokeLinecap="round" />
    </svg>
  );
}
