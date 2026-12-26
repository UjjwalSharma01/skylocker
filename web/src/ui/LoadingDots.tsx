import { useRef } from "react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";

gsap.registerPlugin(useGSAP);

interface LoadingDotsProps {
  className?: string;
  label?: string;
}

/**
 * GSAP-animated three running dots shown while connecting or submitting.
 * Respects prefers-reduced-motion.
 */
export function LoadingDots({ className = "", label = "Loading" }: LoadingDotsProps) {
  const scopeRef = useRef<HTMLSpanElement>(null);

  useGSAP(
    () => {
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (reduce) return;

      gsap.to(".sl-dot", {
        y: -4,
        opacity: 1,
        duration: 0.36,
        stagger: {
          each: 0.14,
          repeat: -1,
          yoyo: true,
        },
        ease: "power2.inOut",
      });
    },
    { scope: scopeRef }
  );

  return (
    <span
      ref={scopeRef}
      role="status"
      aria-label={label}
      className={`inline-flex items-center gap-1.5 align-middle ${className}`}
    >
      <span className="sl-dot h-1.5 w-1.5 rounded-full bg-current opacity-40" aria-hidden="true" />
      <span className="sl-dot h-1.5 w-1.5 rounded-full bg-current opacity-40" aria-hidden="true" />
      <span className="sl-dot h-1.5 w-1.5 rounded-full bg-current opacity-40" aria-hidden="true" />
    </span>
  );
}
