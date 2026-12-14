"use client";

export function formatBand(score: number): string {
  return score.toFixed(1);
}

export function getBandTone(score: number): {
  bg: string;
  text: string;
  border: string;
} {
  if (score >= 8.0) {
    return {
      bg: "bg-emerald-50",
      text: "text-emerald-700",
      border: "border-emerald-200",
    };
  }
  if (score >= 7.0) {
    return {
      bg: "bg-indigo-50",
      text: "text-indigo-700",
      border: "border-indigo-200",
    };
  }
  if (score >= 6.0) {
    return {
      bg: "bg-amber-50",
      text: "text-amber-700",
      border: "border-amber-200",
    };
  }
  return {
    bg: "bg-rose-50",
    text: "text-rose-700",
    border: "border-rose-200",
  };
}

export function BandBadge({
  score,
  size = "md",
}: {
  score: number;
  size?: "sm" | "md" | "lg";
}) {
  const tone = getBandTone(score);
  const sizeClass =
    size === "lg"
      ? "px-4 py-2 text-2xl font-bold rounded-2xl"
      : size === "sm"
        ? "px-2 py-0.5 text-xs font-semibold rounded-md"
        : "px-2.5 py-1 text-sm font-bold rounded-lg";

  return (
    <span
      className={`inline-flex items-center justify-center border font-mono ${tone.bg} ${tone.text} ${tone.border} ${sizeClass}`}
    >
      {formatBand(score)}
    </span>
  );
}
