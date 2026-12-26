interface RollTextProps {
  children: string;
  className?: string;
}

/**
 * Reusable rolling button/link text from DESIGN.md.
 * Screen readers read the plain label once; visual letters are aria-hidden.
 */
export function RollText({ children, className = "" }: RollTextProps) {
  const chars = Array.from(children);

  return (
    <span className={`inline-flex items-center ${className}`}>
      <span className="sr-only">{children}</span>
      <span className="sl-roll-text" aria-hidden="true">
        {chars.map((char, i) => {
          const display = char === " " ? "\u00A0" : char;
          const delay = `${Math.min(i, 20) * 15}ms`;
          return (
            <span key={`${i}-${char}`} className="sl-roll-char">
              <span style={{ transitionDelay: delay }}>{display}</span>
              <span style={{ transitionDelay: delay }}>{display}</span>
            </span>
          );
        })}
      </span>
    </span>
  );
}
