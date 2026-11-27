export function formatCurrency(value: number | string, currency = "MYR") {
  const amount = Number(value);
  if (!Number.isFinite(amount)) return "Price unavailable";
  const code = currency === "USD" ? "USD" : "MYR";
  return new Intl.NumberFormat("en-MY", {
    style: "currency",
    currency: code,
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(amount);
}

export function readableError(error: unknown, fallback: string) {
  if (error instanceof Error && error.message.trim()) return error.message;
  return fallback;
}
