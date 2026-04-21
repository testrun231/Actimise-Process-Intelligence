interface LogoProps {
  className?: string;
  alt?: string;
}

export function Logo({ className = "h-6 w-auto object-contain", alt = "Actimise" }: LogoProps) {
  const base = import.meta.env.BASE_URL;
  return (
    <>
      <img
        src={`${base}actimise-logo-black.png`}
        alt={alt}
        className={`${className} dark:hidden`}
      />
      <img
        src={`${base}actimise-logo.png`}
        alt={alt}
        className={`${className} !hidden dark:!block`}
      />
    </>
  );
}
