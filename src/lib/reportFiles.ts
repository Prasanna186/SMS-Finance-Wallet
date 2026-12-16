import { Capacitor, registerPlugin } from '@capacitor/core';

const nativeReports = registerPlugin<{
  saveReport(options: { filename: string; mimeType: string; content: string; base64?: boolean }): Promise<void>;
  shareReport(options: { content: string; mimeType?: string; base64?: boolean }): Promise<void>;
}>('WalletDevice');

export const isAndroidReportDevice = () => Capacitor.getPlatform() === 'android';

export function isReportCancelled(error: unknown): boolean {
  return (typeof error === 'object' && error !== null && 'code' in error && error.code === 'CANCELLED') ||
    (error instanceof Error && error.name === 'AbortError');
}

export async function saveCsvReport(filename: string, csv: string): Promise<void> {
  const content = '\uFEFF' + csv;
  if (isAndroidReportDevice()) {
    await nativeReports.saveReport({ filename, mimeType: 'text/csv', content });
    return;
  }
  const url = URL.createObjectURL(new Blob([content], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export async function saveAndroidPdfReport(filename: string, base64: string): Promise<void> {
  await nativeReports.saveReport({ filename, mimeType: 'application/pdf', content: base64, base64: true });
}

export async function shareCsvReport(filename: string, csv: string): Promise<void> {
  const content = '\uFEFF' + csv;
  if (isAndroidReportDevice()) {
    await nativeReports.shareReport({ content });
    return;
  }
  await shareFile(new File([content], filename, { type: 'text/csv' }));
}

export async function sharePdfReport(filename: string, base64: string): Promise<void> {
  if (isAndroidReportDevice()) {
    await nativeReports.shareReport({ content: base64, mimeType: 'application/pdf', base64: true });
    return;
  }
  const bytes = Uint8Array.from(atob(base64), c => c.charCodeAt(0));
  await shareFile(new File([bytes], filename, { type: 'application/pdf' }));
}

async function shareFile(file: File): Promise<void> {
  if (!navigator.canShare?.({ files: [file] }) || !navigator.share) {
    throw new Error('File sharing is unavailable in this browser. Save the report instead.');
  }
  await navigator.share({ files: [file], title: 'Transaction report' });
}
