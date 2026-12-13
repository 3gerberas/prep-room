/** The line on the Back Up card: when a backup file was last prepared in this browser (`iso`, empty when never). Days are the device's own calendar days. */
export function lastBackupLine(iso: string, now = new Date()): string {
  if (!iso) return 'No backup downloaded from this browser yet.';
  const at = new Date(iso),
    day = (d: Date) => Date.UTC(d.getFullYear(), d.getMonth(), d.getDate());
  const days = Math.max(0, Math.round((day(now) - day(at)) / 86_400_000));
  const ago = days === 0 ? 'today' : days === 1 ? 'yesterday' : `${days} days ago`;
  return `Last backup downloaded: ${at.toLocaleString(undefined, { day: 'numeric', month: 'long', year: 'numeric', hour: 'numeric', minute: '2-digit' })} (${ago}).`;
}
