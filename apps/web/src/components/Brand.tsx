/** Logo: el cuadrado negro con el "libro" amarillo + "Estante" en serif. */
export function Brand({ size = 'md' }: { size?: 'md' | 'lg' }) {
  const lg = size === 'lg';
  return (
    <div className="flex items-center gap-[9px]">
      <span className={`relative shrink-0 rounded-[3px] bg-night dark:ring-1 dark:ring-ink/25 ${lg ? 'size-7' : 'size-5'}`}>
        <i
          className={`absolute rounded-t-[1px] bg-accent ${lg ? 'top-1 left-1 h-[15px] w-[11px]' : 'top-[3px] left-[3px] h-[11px] w-2'}`}
        />
      </span>
      <span className={`font-serif leading-none tracking-[-.01em] ${lg ? 'text-[26px]' : 'text-[19px]'}`}>
        Estante
      </span>
    </div>
  );
}
