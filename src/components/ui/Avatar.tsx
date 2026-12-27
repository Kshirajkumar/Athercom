export type AvatarSize = 'sm' | 'md' | 'lg' | 'xl';

export interface AvatarProps {
  /** Single letter or glyph displayed inside the avatar. */
  glyph: string;
  /** Diameter token. Defaults to `'md'` (36px). */
  size?: AvatarSize;
  /** Soft tinted surface or prominent solid accent surface. Defaults to `'soft'`. */
  variant?: 'soft' | 'solid';
  /** Circular for people or rounded-square for groups/spaces. Defaults to `'circle'`. */
  shape?: 'circle' | 'rounded';
  /** Accessible label if avatar conveys identity independently. */
  label?: string;
  className?: string;
}

const SIZE_MAP: Record<AvatarSize, string> = {
  sm: 'h-8 w-8 text-[12.5px]',
  md: 'h-9 w-9 text-[13.5px]',
  lg: 'h-12 w-12 text-[18px]',
  xl: 'h-16 w-16 text-[24px]',
};

/**
 * Consistent monogram avatar used across chats, contacts, alerts, profiles, and groups.
 */
export function Avatar({
  glyph,
  size = 'md',
  variant = 'soft',
  shape = 'circle',
  label,
  className = '',
}: AvatarProps) {
  const shapeClass =
    shape === 'circle'
      ? 'rounded-full'
      : size === 'xl'
      ? 'rounded-[16px]'
      : size === 'lg'
      ? 'rounded-[14px]'
      : 'rounded-[10px]';

  const variantClass =
    variant === 'solid'
      ? 'bg-[var(--accent-fill)] text-[var(--accent-ink)]'
      : 'hig-avatar';

  return (
    <span
      role={label ? 'img' : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
      className={`grid shrink-0 place-items-center font-bold select-none ${SIZE_MAP[size]} ${shapeClass} ${variantClass} ${className}`.trim()}
    >
      {glyph}
    </span>
  );
}
