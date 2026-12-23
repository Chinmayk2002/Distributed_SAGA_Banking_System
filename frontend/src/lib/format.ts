export function splitCurrency(amount: number): { whole: string; cents: string } {
  const safe = Number.isFinite(amount) ? amount : 0;
  const [whole, cents] = Math.abs(safe).toFixed(2).split(".");
  const formattedWhole = Number(whole).toLocaleString("en-IN");
  return { whole: `${safe < 0 ? "-" : ""}${formattedWhole}`, cents };
}

export function formatINR(amount: number): string {
  const safe = Number.isFinite(amount) ? amount : 0;
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(safe);
}

export function maskAccountNumber(accountNumber: string): string {
  if (!accountNumber) return "••••";
  const clean = accountNumber.replace(/\s+/g, "");
  if (clean.length <= 4) return clean;
  return `${clean.slice(0, 4)} •••• ${clean.slice(-4)}`;
}

export function groupAccountNumber(accountNumber: string): string {
  return accountNumber.replace(/(\d{4})(?=\d)/g, "$1 ").trim();
}

export function formatDateTime(iso?: string | null): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("en-IN", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function shortId(id: string): string {
  if (!id) return "—";
  return id.length > 12 ? `${id.slice(0, 8)}…${id.slice(-4)}` : id;
}

export function getInitials(name: string): string {
  return name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("");
}
