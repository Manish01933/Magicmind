export function GoogleWordmark({ size = 'md' }: { size?: 'md' | 'lg' }) {
  const sizeClass =
    size === 'lg'
      ? 'text-[40px] sm:text-[48px] leading-none'
      : 'text-[34px] sm:text-[40px] leading-none';

  return (
    <span className={`${sizeClass} font-semibold tracking-tight select-none`} aria-label="Google">
      <span className="text-[#4285F4]">G</span>
      <span className="text-[#EA4335]">o</span>
      <span className="text-[#FBBC05]">o</span>
      <span className="text-[#4285F4]">g</span>
      <span className="text-[#34A853]">l</span>
      <span className="text-[#EA4335]">e</span>
    </span>
  );
}
