import { useRef } from "react";
import gsap from "gsap";
import { useGSAP } from "@gsap/react";
import { LoadingDots } from "./LoadingDots";

gsap.registerPlugin(useGSAP);

interface LockerOpeningProps {
  onDone: () => void;
}

/**
 * Brief, smooth GSAP locker-door-opening transition after login (~0.55s).
 * Never delays data loading; instantly skipped under prefers-reduced-motion.
 */
export function LockerOpening({ onDone }: LockerOpeningProps) {
  const scopeRef = useRef<HTMLDivElement>(null);

  useGSAP(
    () => {
      const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (reduce) {
        onDone();
        return;
      }

      const tl = gsap.timeline({
        onComplete: onDone,
      });

      tl.fromTo(
        ".sl-locker-badge",
        { scale: 0.86, opacity: 0 },
        { scale: 1, opacity: 1, duration: 0.22, ease: "power3.out" },
      )
        .to(
          ".sl-locker-badge",
          { scale: 1.08, opacity: 0, duration: 0.16, ease: "power2.in" },
          "+=0.14",
        )
        .to(
          ".sl-door-left",
          { xPercent: -100, duration: 0.36, ease: "expo.inOut" },
          "-=0.06",
        )
        .to(
          ".sl-door-right",
          { xPercent: 100, duration: 0.36, ease: "expo.inOut" },
          "<",
        );
    },
    { scope: scopeRef },
  );

  return (
    <div
      ref={scopeRef}
      aria-hidden="true"
      className="fixed inset-0 z-50 pointer-events-none flex overflow-hidden"
    >
      <div className="sl-door-left h-full w-1/2 bg-[#0B0B0B] border-r border-[#2A2A2A] will-change-transform" />
      <div className="sl-door-right h-full w-1/2 bg-[#0B0B0B] border-l border-[#2A2A2A] will-change-transform" />

      <div className="sl-locker-badge absolute inset-0 flex flex-col items-center justify-center gap-3">
        <span className="inline-flex h-14 w-14 items-center justify-center rounded-2xl bg-[#0A66F5] text-[#F2F2F2] shadow-2xl">
          <svg viewBox="0 0 24 24" fill="currentColor" className="h-7 w-7">
            <path d="M12 2a5 5 0 0 0-5 5v3H6a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-8a2 2 0 0 0-2-2h-1V7a5 5 0 0 0-5-5Zm-3 8V7a3 3 0 1 1 6 0v3H9Z" />
          </svg>
        </span>
        <span className="font-display font-semibold text-lg tracking-tight text-[#F2F2F2] inline-flex items-center gap-2">
          <span>Opening your locker</span>
          <LoadingDots label="Opening your locker" className="text-[#0A66F5]" />
        </span>
      </div>
    </div>
  );
}
