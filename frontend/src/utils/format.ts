const idrFormatter = new Intl.NumberFormat('id-ID');

const shortDateFormatter = new Intl.DateTimeFormat('en-GB', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
});

const dateTimeFormatter = new Intl.DateTimeFormat('en-GB', {
  day: '2-digit',
  month: 'short',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

export function formatIDR(amount: number): string {
  const safeInt = Math.trunc(amount);
  if (safeInt < 0) {
    return `-Rp ${idrFormatter.format(Math.abs(safeInt))}`;
  }
  return `Rp ${idrFormatter.format(safeInt)}`;
}

export function formatRelativeTime(isoString: string | null, now: Date = new Date()): string {
  if (!isoString) {
    return '-';
  }

  const parsed = new Date(isoString);
  if (Number.isNaN(parsed.getTime())) {
    return '-';
  }

  const diffSeconds = Math.floor((now.getTime() - parsed.getTime()) / 1000);
  if (diffSeconds < 60) {
    return 'just now';
  }

  const diffMinutes = Math.floor(diffSeconds / 60);
  if (diffMinutes < 60) {
    return `${diffMinutes}m ago`;
  }

  const diffHours = Math.floor(diffMinutes / 60);
  if (diffHours < 24) {
    return `${diffHours}h ago`;
  }

  const diffDays = Math.floor(diffHours / 24);
  if (diffDays < 30) {
    return `${diffDays}d ago`;
  }

  return shortDateFormatter.format(parsed);
}

export function formatDateTime(isoString: string | null): string {
  if (!isoString) {
    return '-';
  }
  const parsed = new Date(isoString);
  if (Number.isNaN(parsed.getTime())) {
    return '-';
  }
  return dateTimeFormatter.format(parsed);
}
