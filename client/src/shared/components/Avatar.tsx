interface AvatarProps {
  name: string;
  url: string | null;
  size?: 'sm' | 'lg';
}

const sizes = { sm: 'size-7 text-xs', lg: 'size-20 text-2xl' } as const;

export function Avatar({ name, url, size = 'sm' }: AvatarProps) {
  if (url) {
    return (
      <img
        src={url}
        alt="Foto de perfil"
        className={`${sizes[size]} shrink-0 rounded-full object-cover`}
      />
    );
  }
  return (
    <span
      data-testid="avatar-initial"
      aria-hidden
      className={`${sizes[size]} grid shrink-0 place-items-center rounded-full bg-accent font-semibold text-on-accent`}
    >
      {name.trim().charAt(0).toUpperCase() || '?'}
    </span>
  );
}
