import { useEffect, useMemo, useRef, useState } from "react";

export interface CountryOption {
  code: string;
  name: string;
  dial: string;
}

const COUNTRIES: CountryOption[] = [
  { code: "IN", name: "India", dial: "+91" },
  { code: "US", name: "United States / Canada", dial: "+1" },
  { code: "GB", name: "United Kingdom", dial: "+44" },
  { code: "AE", name: "United Arab Emirates", dial: "+971" },
  { code: "DE", name: "Germany", dial: "+49" },
  { code: "FR", name: "France", dial: "+33" },
  { code: "AU", name: "Australia", dial: "+61" },
  { code: "SG", name: "Singapore", dial: "+65" },
  { code: "JP", name: "Japan", dial: "+81" },
  { code: "KR", name: "South Korea", dial: "+82" },
  { code: "BR", name: "Brazil", dial: "+55" },
  { code: "MX", name: "Mexico", dial: "+52" },
  { code: "ID", name: "Indonesia", dial: "+62" },
  { code: "PH", name: "Philippines", dial: "+63" },
  { code: "MY", name: "Malaysia", dial: "+60" },
  { code: "PK", name: "Pakistan", dial: "+92" },
  { code: "BD", name: "Bangladesh", dial: "+880" },
  { code: "NP", name: "Nepal", dial: "+977" },
  { code: "LK", name: "Sri Lanka", dial: "+94" },
  { code: "SA", name: "Saudi Arabia", dial: "+966" },
  { code: "TR", name: "Turkey", dial: "+90" },
  { code: "IT", name: "Italy", dial: "+39" },
  { code: "ES", name: "Spain", dial: "+34" },
  { code: "NL", name: "Netherlands", dial: "+31" },
  { code: "RU", name: "Russia / Kazakhstan", dial: "+7" },
  { code: "UA", name: "Ukraine", dial: "+380" },
  { code: "PL", name: "Poland", dial: "+48" },
  { code: "NG", name: "Nigeria", dial: "+234" },
  { code: "ZA", name: "South Africa", dial: "+27" },
  { code: "EG", name: "Egypt", dial: "+20" },
  { code: "OTHER", name: "Other country", dial: "+" },
];

interface CountryPickerProps {
  value: string;
  onChange: (dial: string) => void;
}

export function CountryPicker({ value, onChange }: CountryPickerProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const containerRef = useRef<HTMLDivElement>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  const selected = useMemo(
    () => COUNTRIES.find((c) => c.dial === value) ?? COUNTRIES[COUNTRIES.length - 1],
    [value],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return COUNTRIES;
    return COUNTRIES.filter(
      (c) =>
        c.name.toLowerCase().includes(q) ||
        c.code.toLowerCase().includes(q) ||
        c.dial.includes(q),
    );
  }, [query]);

  useEffect(() => {
    if (!open) return;
    searchRef.current?.focus();

    const onMouseDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") setOpen(false);
    };

    document.addEventListener("mousedown", onMouseDown);
    document.addEventListener("keydown", onKeyDown);
    return () => {
      document.removeEventListener("mousedown", onMouseDown);
      document.removeEventListener("keydown", onKeyDown);
    };
  }, [open]);

  return (
    <div ref={containerRef} className="relative shrink-0">
      <button
        type="button"
        aria-label="Country code"
        aria-haspopup="listbox"
        aria-expanded={open}
        onClick={() => {
          setQuery("");
          setOpen((v) => !v);
        }}
        className="h-full inline-flex items-center gap-2 rounded-[14px] border border-[var(--color-border-subtle)] bg-[var(--color-panel)] px-3.5 py-3 text-sm font-medium text-[var(--color-ink)] hover:border-[#3A3A3A] focus:border-[#0A66F5] focus:outline-none transition-colors cursor-pointer"
      >
        <span className="text-[11px] font-mono text-[var(--color-muted)]">
          {selected.code === "OTHER" ? "🌐" : selected.code}
        </span>
        <span className="tabular-nums">{selected.dial}</span>
        <svg
          viewBox="0 0 20 20"
          fill="currentColor"
          className={`h-3.5 w-3.5 text-[var(--color-muted)] transition-transform ${open ? "rotate-180" : ""}`}
          aria-hidden="true"
        >
          <path
            fillRule="evenodd"
            d="M5.23 7.21a.75.75 0 0 1 1.06.02L10 11.168l3.71-3.938a.75.75 0 1 1 1.08 1.04l-4.25 4.5a.75.75 0 0 1-1.08 0l-4.25-4.5a.75.75 0 0 1 .02-1.06Z"
            clipRule="evenodd"
          />
        </svg>
      </button>

      {open ? (
        <div
          role="listbox"
          aria-label="Choose country code"
          className="absolute left-0 top-full mt-2 z-50 w-72 rounded-[16px] border border-[var(--color-border-subtle)] bg-[#161616] shadow-2xl overflow-hidden sl-slide-in"
        >
          <div className="p-2 border-b border-[var(--color-border-subtle)]">
            <input
              ref={searchRef}
              type="text"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search country or +code"
              className="w-full rounded-[10px] border border-[var(--color-border-subtle)] bg-[#0B0B0B] px-3 py-2 text-xs text-[#F2F2F2] placeholder:text-[#9A9A9A]/70 focus:border-[#0A66F5] focus:outline-none"
            />
          </div>
          <ul className="max-h-60 overflow-y-auto p-1.5 space-y-0.5">
            {filtered.length === 0 ? (
              <li className="px-3 py-4 text-center text-xs text-[#9A9A9A]">
                No match — choose Other (+)
              </li>
            ) : (
              filtered.map((country) => {
                const isSelected = country.dial === value;
                return (
                  <li key={`${country.code}-${country.dial}`}>
                    <button
                      type="button"
                      role="option"
                      aria-selected={isSelected}
                      onClick={() => {
                        onChange(country.dial);
                        setOpen(false);
                      }}
                      className={`w-full flex items-center justify-between gap-2 rounded-[10px] px-3 py-2 text-left text-xs transition-colors cursor-pointer ${
                        isSelected
                          ? "bg-[#0A66F5]/20 text-[#F2F2F2]"
                          : "text-[#F2F2F2]/85 hover:bg-[#242424]"
                      }`}
                    >
                      <span className="truncate">
                        <span className="font-mono text-[10px] text-[#9A9A9A] mr-2">
                          {country.code === "OTHER" ? "++" : country.code}
                        </span>
                        {country.name}
                      </span>
                      <span className="shrink-0 flex items-center gap-1.5 tabular-nums text-[#9A9A9A]">
                        <span>{country.dial}</span>
                        {isSelected ? (
                          <span className="text-[#0A66F5] font-bold" aria-hidden="true">
                            ✓
                          </span>
                        ) : null}
                      </span>
                    </button>
                  </li>
                );
              })
            )}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
