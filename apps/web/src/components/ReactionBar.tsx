import { useState } from "react";
import { Plus } from "lucide-react";
import type { ReactionKey, ReactionSummary } from "@maru/shared";

const REACTION_META: Array<{ key: ReactionKey; label: string }> = [
  { key: "heart", label: "좋아요" },
  { key: "laugh", label: "웃겨요" },
  { key: "thumbs_up", label: "최고예요" },
  { key: "clap", label: "축하해요" },
  { key: "tear", label: "감동이에요" },
  { key: "sparkle", label: "멋져요" },
];

export function ReactionSvg({
  emoji,
  size = 18,
}: {
  emoji: ReactionKey;
  size?: number;
}) {
  switch (emoji) {
    case "heart":
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
          <path
            d="M12 20.5s-7.5-4.6-9.4-9.1C1.3 8.2 3.3 5 6.8 5c2 0 3.7 1.1 5.2 2.9C13.5 6.1 15.2 5 17.2 5c3.5 0 5.5 3.2 4.2 6.4-1.9 4.5-9.4 9.1-9.4 9.1Z"
            fill="#DC2626"
          />
        </svg>
      );
    case "laugh":
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="12" cy="12" r="9.5" fill="#FBBF24" stroke="#92400E" strokeWidth="1.4" />
          <path d="M7.5 10c.6-.8 1.8-.8 2.4 0M14.1 10c.6-.8 1.8-.8 2.4 0" stroke="#78350F" strokeWidth="1.6" strokeLinecap="round" fill="none" />
          <path d="M7.5 13.5c.7 2.5 2.4 4 4.5 4s3.8-1.5 4.5-4H7.5Z" fill="#78350F" />
        </svg>
      );
    case "thumbs_up":
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
          <path
            d="M7 11v9H4a1 1 0 0 1-1-1v-7a1 1 0 0 1 1-1h3Zm2 9h8.1c1 0 1.9-.7 2.1-1.7l1.2-6c.3-1.3-.7-2.3-2-2.3H14l.8-3.8c.2-1-.5-2-1.5-2.2-.6-.1-1.2.2-1.5.7L9 11v9Z"
            fill="#D97706"
          />
        </svg>
      );
    case "clap":
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
          <path
            d="M8.5 12.5 5 16c-1.2 1.2-1.2 3.2 0 4.4s3.2 1.2 4.4 0l7.2-7.2c1-1 1-2.5 0-3.5-.9-.9-2.4-.9-3.3 0l-1.3 1.3 2.5-2.5c.9-.9.9-2.3 0-3.2-.9-.9-2.3-.9-3.2 0L6.8 9.8"
            fill="#F59E0B"
            stroke="#78350F"
            strokeWidth="1.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path d="M11 3v2M16 4l-1 1.7M6 5l1.3 1.4" stroke="#B84A24" strokeWidth="1.6" strokeLinecap="round" />
        </svg>
      );
    case "tear":
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
          <circle cx="12" cy="12" r="9.5" fill="#FDE68A" stroke="#92400E" strokeWidth="1.4" />
          <circle cx="9" cy="10.5" r="1.2" fill="#78350F" />
          <circle cx="15" cy="10.5" r="1.2" fill="#78350F" />
          <path d="M9 15.5c1-1.2 5-1.2 6 0" stroke="#78350F" strokeWidth="1.5" strokeLinecap="round" fill="none" />
          <path d="M16.5 13c1 1.4 1.4 2.4 1.4 3.1a1.4 1.4 0 1 1-2.8 0c0-.7.4-1.7 1.4-3.1Z" fill="#0284C7" />
        </svg>
      );
    case "sparkle":
      return (
        <svg width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
          <path
            d="m12 3 2.2 6.2L20.5 11l-6.3 2.2L12 19.5l-2.2-6.3L3.5 11l6.3-1.8L12 3Z"
            fill="#B84A24"
          />
        </svg>
      );
  }
}

export function ReactionBar({
  reactions,
  onToggle,
}: {
  reactions: ReactionSummary[];
  onToggle: (emoji: ReactionKey) => Promise<void>;
}) {
  const [pickerOpen, setPickerOpen] = useState(false);

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        {reactions.map((r) => (
          <button
            key={r.emoji}
            type="button"
            onClick={() => void onToggle(r.emoji)}
            aria-pressed={r.reactedByMe}
            className={`maru-btn maru-btn-compact min-h-10 rounded-full px-3 text-[13px] ${
              r.reactedByMe
                ? "border-[#B84A24] bg-[#F9EBE5] text-[#843115]"
                : "maru-btn-secondary"
            }`}
          >
            <ReactionSvg emoji={r.emoji} size={17} />
            <span className="maru-tabular font-semibold">{r.count}</span>
          </button>
        ))}

        <button
          type="button"
          onClick={() => setPickerOpen((prev) => !prev)}
          aria-expanded={pickerOpen}
          className="maru-btn maru-btn-compact maru-btn-secondary min-h-10 rounded-full px-3 text-[13px]"
        >
          <Plus className="h-4 w-4 text-[#B84A24]" />
          <span>공감</span>
        </button>
      </div>

      {pickerOpen && (
        <div className="maru-surface-alt flex flex-wrap gap-1.5 p-2">
          {REACTION_META.map(({ key, label }) => {
            const active = reactions.some((r) => r.emoji === key && r.reactedByMe);
            return (
              <button
                key={key}
                type="button"
                onClick={() => {
                  setPickerOpen(false);
                  void onToggle(key);
                }}
                className={`inline-flex min-h-10 items-center gap-1.5 rounded-[8px] px-2.5 text-[13px] font-medium transition-colors ${
                  active
                    ? "bg-[#F9EBE5] text-[#843115]"
                    : "bg-white text-[#191714] hover:bg-[#F6F3EC]"
                }`}
              >
                <ReactionSvg emoji={key} size={18} />
                <span>{label}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}

