import { RollText } from "./RollText";

interface EmptyStateProps {
  title: string;
  actionLabel?: string;
  onAction?: () => void;
}

export function EmptyState({ title, actionLabel, onAction }: EmptyStateProps) {
  return (
    <div className="rounded-[24px] border border-[var(--color-border-subtle)] bg-[var(--color-panel)] px-6 py-16 text-center space-y-5">
      <div
        className="mx-auto flex h-16 w-16 items-center justify-center rounded-[20px] border border-[var(--color-border-subtle)] bg-[var(--color-page)] text-[#9A9A9A]"
        aria-hidden="true"
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.6" className="h-8 w-8">
          <path d="M3 7a2 2 0 0 1 2-2h4l2 2h8a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V7Z" />
          <path d="M12 11v5M9.5 13.5L12 11l2.5 2.5" strokeLinecap="round" strokeLinejoin="round" />
        </svg>
      </div>
      <p className="text-base font-medium text-[var(--color-ink)]">{title}</p>
      {actionLabel && onAction ? (
        <button
          type="button"
          onClick={onAction}
          className="rounded-[14px] bg-[#0A66F5] px-5 py-2.5 text-sm font-medium text-[#F2F2F2] hover:bg-[#0A66F5]/90 transition-colors cursor-pointer"
        >
          <RollText>{actionLabel}</RollText>
        </button>
      ) : null}
    </div>
  );
}
