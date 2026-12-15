import type { NewsCategory } from "../types";

export const CATEGORY_META: Record<
  NewsCategory,
  { label: string; badgeClass: string }
> = {
  tech: {
    label: "Tech",
    badgeClass: "bg-indigo-50 text-indigo-700 border-indigo-200",
  },
  finance: {
    label: "Finance",
    badgeClass: "bg-emerald-50 text-emerald-700 border-emerald-200",
  },
  global: {
    label: "Global",
    badgeClass: "bg-sky-50 text-sky-700 border-sky-200",
  },
  sports: {
    label: "Sports",
    badgeClass: "bg-amber-50 text-amber-700 border-amber-200",
  },
};

export const SENTIMENT_CLASSES: Record<string, string> = {
  bullish: "bg-emerald-100 text-emerald-800",
  bearish: "bg-rose-100 text-rose-800",
  urgent: "bg-amber-100 text-amber-800",
  analytical: "bg-indigo-100 text-indigo-800",
  neutral: "bg-slate-100 text-slate-700",
};

export function formatTimestamp(iso: string): string {
  if (!iso) return "Recent";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatProviderLabel(
  provider: "gemini" | "groq" | "local",
  model: string
): string {
  if (provider === "gemini") return `Gemini (${model})`;
  if (provider === "groq") return `Groq Fallback (${model})`;
  return `Local Digest (${model})`;
}
