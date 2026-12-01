/**
 * Format data usage in MB, matching Vinaphone units.
 */
export function formatMB(mb: number): string {
  return `${mb.toLocaleString("vi-VN", { maximumFractionDigits: 2 })} MB`;
}

/**
 * Get percentage of used vs threshold
 */
export function getUsagePercent(usedMB: number, thresholdMB: number): number {
  if (thresholdMB === 0) return 0;
  return Math.min(Math.round((usedMB / thresholdMB) * 100), 100);
}

/**
 * Get color based on usage percentage
 */
export function getUsageColor(percent: number): string {
  if (percent >= 90) return "#ff4d4f";
  if (percent >= 70) return "#faad14";
  return "#52c41a";
}

/**
 * Get color based on remaining progress
 */
export function getProgressRemainingColor({
  total,
  used,
}: {
  total: number;
  used: number;
}): string {
  const remaining = total - used;
  const pct = total > 0 ? remaining / total : 0;
  if (remaining === 0) return "#ff4d4f";
  if (pct <= 0.2) return "#faad14";
  return "#52c41a";
}

/**
 * Get sim status color
 */
export function getSimStatusColor(status: number): string {
  switch (status) {
    case 1: // Mới
      return "#1890ff";
    case 2: // Đang hoạt động
      return "#52c41a";
    case 3: // Đã xác nhận
      return "#faad14";
    default:
      return "#d9d9d9";
  }
}
/**
 * Generate a unique ID
 */
export function generateId(): string {
  return `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`;
}

/**
 * Format bytes to binary MB with two decimal places, matching Vinaphone.
 */
export function bytesToMB(bytes: number): number {
  return Math.round((bytes / (1024 * 1024)) * 100) / 100;
}

/**
 * Get current month in YYYY-MM format
 */
export function getCurrentMonth(now = new Date()): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Ho_Chi_Minh", year: "numeric", month: "2-digit",
  }).formatToParts(now);
  return `${parts.find(part => part.type === "year")!.value}-${parts.find(part => part.type === "month")!.value}`;
}
