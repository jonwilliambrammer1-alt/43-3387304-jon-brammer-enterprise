import React, { useState } from 'react';
import {
  Check,
  Copy,
  Download,
  Laptop,
  MonitorDown,
  Smartphone,
} from 'lucide-react';
import { usePWAInstall } from '../hooks/usePWAInstall';
import {
  buildLinuxDesktopEntry,
  buildMacWeblocShortcut,
  buildWindowsAppLauncherBat,
  buildWindowsUrlShortcut,
} from '../utils/installLaunchers';

function downloadTextFile(content: string, fileName: string, mimeType: string) {
  const blob = new Blob([content], { type: mimeType });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  setTimeout(() => URL.revokeObjectURL(url), 1500);
}

interface InstallDevicePanelProps {
  compact?: boolean;
}

export const InstallDevicePanel: React.FC<InstallDevicePanelProps> = ({
  compact = false,
}) => {
  const {
    isInstallable,
    isInstalled,
    isMobile,
    platformInfo,
    isEmbedded,
    install,
  } = usePWAInstall();

  const [tab, setTab] = useState<'computer' | 'mobile'>(
    isMobile ? 'mobile' : 'computer'
  );
  const [copiedUrl, setCopiedUrl] = useState(false);
  const [launcherStatus, setLauncherStatus] = useState<string | null>(null);

  const appUrl =
    typeof window !== 'undefined' && window.location?.origin
      ? `${window.location.origin}/`
      : 'https://localhost:3000/';

  const handleCopyUrl = async () => {
    try {
      await navigator.clipboard.writeText(appUrl);
      setCopiedUrl(true);
      setTimeout(() => setCopiedUrl(false), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleDownloadLauncher = (
    kind: 'win-bat' | 'win-url' | 'mac-webloc' | 'linux-desktop'
  ) => {
    if (kind === 'win-bat') {
      downloadTextFile(
        buildWindowsAppLauncherBat(appUrl, 'DocuLedger'),
        'Launch-DocuLedger-Windows.bat',
        'application/x-bat;charset=utf-8'
      );
      setLauncherStatus('Downloaded Launch-DocuLedger-Windows.bat — double-click to launch in a standalone window.');
      return;
    }
    if (kind === 'win-url') {
      downloadTextFile(
        buildWindowsUrlShortcut(appUrl),
        'DocuLedger.url',
        'text/plain;charset=utf-8'
      );
      setLauncherStatus('Downloaded DocuLedger.url — place it on your Windows Desktop or Start folder.');
      return;
    }
    if (kind === 'mac-webloc') {
      downloadTextFile(
        buildMacWeblocShortcut(appUrl),
        'DocuLedger.webloc',
        'application/xml;charset=utf-8'
      );
      setLauncherStatus('Downloaded DocuLedger.webloc — drag onto your macOS Desktop or Dock.');
      return;
    }
    downloadTextFile(
      buildLinuxDesktopEntry(appUrl, 'DocuLedger'),
      'DocuLedger.desktop',
      'application/x-desktop;charset=utf-8'
    );
    setLauncherStatus('Downloaded DocuLedger.desktop — save in ~/Desktop or ~/.local/share/applications.');
  };

  return (
    <div className={compact ? 'space-y-3' : 'space-y-4'}>
      {/* Status & Native 1-Click Install */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-slate-50 px-3.5 py-2.5">
        <div className="text-xs text-slate-700">
          Detected device:{' '}
          <strong className="text-slate-900">{platformInfo.label}</strong>
          {isInstalled && (
            <span className="ml-2 rounded border border-emerald-200 bg-emerald-50 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-emerald-800">
              INSTALLED
            </span>
          )}
        </div>
        {!isInstalled && isInstallable && (
          <button
            type="button"
            onClick={install}
            className="inline-flex items-center gap-1.5 rounded-lg bg-blue-700 px-3.5 py-1.5 text-xs font-medium text-white hover:bg-blue-800 whitespace-nowrap shrink-0"
          >
            <MonitorDown className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Install DocuLedger Now</span>
          </button>
        )}
      </div>

      {isEmbedded && !isInstallable && !isInstalled && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-[11px] text-amber-900">
          <span>
            Browsers hide the direct install prompt inside preview frames. Copy this
            link and open it in Chrome, Edge, or Safari to install directly.
          </span>
          <button
            type="button"
            onClick={handleCopyUrl}
            className="inline-flex items-center gap-1 rounded border border-amber-300 bg-white px-2.5 py-1 text-[11px] font-medium text-amber-900 hover:bg-amber-100 whitespace-nowrap shrink-0"
          >
            {copiedUrl ? (
              <Check className="h-3 w-3 text-emerald-600" aria-hidden="true" />
            ) : (
              <Copy className="h-3 w-3" aria-hidden="true" />
            )}
            <span>{copiedUrl ? 'Copied' : 'Copy Link'}</span>
          </button>
        </div>
      )}

      {/* Computer vs Mobile Switcher */}
      <div
        role="tablist"
        aria-label="Choose device type to install DocuLedger"
        className="flex items-center gap-1 rounded-lg border border-slate-200 bg-slate-100 p-1"
      >
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'computer'}
          onClick={() => setTab('computer')}
          className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
            tab === 'computer'
              ? 'bg-white text-slate-900 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Laptop className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Computer (Win / Mac / Linux)</span>
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'mobile'}
          onClick={() => setTab('mobile')}
          className={`flex-1 inline-flex items-center justify-center gap-1.5 rounded-md px-3 py-1.5 text-xs font-medium transition-colors ${
            tab === 'mobile'
              ? 'bg-white text-slate-900 shadow-xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Smartphone className="h-3.5 w-3.5" aria-hidden="true" />
          <span>Mobile (iPhone / Android)</span>
        </button>
      </div>

      {/* Computer Instructions & Downloadable Launchers */}
      {tab === 'computer' && (
        <div className="space-y-3 text-xs text-slate-600">
          <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-1">
              <div className="font-semibold text-slate-900">
                Chrome / Edge / Brave / ChromeOS
              </div>
              <p className="leading-relaxed">
                Click the <strong>Install</strong> icon at the right edge of the address
                bar, or open the browser menu (<strong>⋮</strong>) →{' '}
                <strong>Save and share / Apps</strong> → <strong>Install DocuLedger</strong>.
              </p>
            </div>
            <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-1">
              <div className="font-semibold text-slate-900">macOS Safari</div>
              <p className="leading-relaxed">
                Open this app in Safari, click <strong>File</strong> in the top menu bar,
                then choose <strong>Add to Dock…</strong> to run DocuLedger as its own Mac app.
              </p>
            </div>
          </div>

          <div className="rounded-lg border border-slate-200 bg-white p-3 space-y-2.5">
            <div className="flex items-center justify-between gap-2">
              <div className="font-semibold text-slate-900">
                Download Desktop App Launcher
              </div>
              <span className="font-mono text-[10px] text-slate-500">
                Zero setup · Launches standalone window
              </span>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-4">
              <button
                type="button"
                onClick={() => handleDownloadLauncher('win-bat')}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-3 py-2 text-[11px] font-medium text-white hover:bg-slate-800"
              >
                <Download className="h-3 w-3" aria-hidden="true" />
                <span>Windows (.bat)</span>
              </button>
              <button
                type="button"
                onClick={() => handleDownloadLauncher('win-url')}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-[11px] font-medium text-slate-800 hover:bg-slate-50"
              >
                <Download className="h-3 w-3" aria-hidden="true" />
                <span>Windows (.url)</span>
              </button>
              <button
                type="button"
                onClick={() => handleDownloadLauncher('mac-webloc')}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-[11px] font-medium text-slate-800 hover:bg-slate-50"
              >
                <Download className="h-3 w-3" aria-hidden="true" />
                <span>Mac (.webloc)</span>
              </button>
              <button
                type="button"
                onClick={() => handleDownloadLauncher('linux-desktop')}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-[11px] font-medium text-slate-800 hover:bg-slate-50"
              >
                <Download className="h-3 w-3" aria-hidden="true" />
                <span>Linux (.desktop)</span>
              </button>
            </div>
            {launcherStatus && (
              <div
                role="status"
                className="rounded border border-emerald-200 bg-emerald-50 px-2.5 py-1.5 text-[11px] text-emerald-800"
              >
                {launcherStatus}
              </div>
            )}
          </div>
        </div>
      )}

      {/* Mobile Instructions */}
      {tab === 'mobile' && (
        <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2 text-xs text-slate-600">
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-1">
            <div className="font-semibold text-slate-900">
              iPhone / iPad (Safari)
            </div>
            <p className="leading-relaxed">
              1. Open the app link in Safari.<br />
              2. Tap the <strong>Share</strong> icon (square with arrow).<br />
              3. Scroll and tap <strong>Add to Home Screen</strong> → <strong>Add</strong>.
            </p>
          </div>
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-1">
            <div className="font-semibold text-slate-900">
              Android (Chrome / Edge)
            </div>
            <p className="leading-relaxed">
              1. Open the app link in Chrome or Edge.<br />
              2. Tap the menu (<strong>⋮</strong>) in the top right.<br />
              3. Tap <strong>Install app</strong> or <strong>Add to Home screen</strong>.
            </p>
          </div>
        </div>
      )}

      {/* App Link Copy Bar */}
      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2">
        <span className="text-[11px] font-medium text-slate-500 shrink-0">App URL:</span>
        <code className="min-w-0 flex-1 truncate font-mono text-[11px] text-slate-800">
          {appUrl}
        </code>
        <button
          type="button"
          onClick={handleCopyUrl}
          className="inline-flex items-center gap-1 rounded border border-slate-200 bg-white px-2.5 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-100 whitespace-nowrap shrink-0"
        >
          {copiedUrl ? (
            <Check className="h-3 w-3 text-emerald-600" aria-hidden="true" />
          ) : (
            <Copy className="h-3 w-3" aria-hidden="true" />
          )}
          <span>{copiedUrl ? 'Copied' : 'Copy'}</span>
        </button>
      </div>
    </div>
  );
};
