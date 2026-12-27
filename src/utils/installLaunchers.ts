export type InstallPlatform =
  | 'ios'
  | 'android'
  | 'windows'
  | 'macos'
  | 'linux'
  | 'other';

export interface PlatformInfo {
  platform: InstallPlatform;
  label: string;
  isMobile: boolean;
  isDesktop: boolean;
  isIOS: boolean;
  isAndroid: boolean;
}

export function detectInstallPlatform(
  userAgent: string,
  maxTouchPoints = 0
): PlatformInfo {
  const ua = (userAgent || '').toLowerCase();

  const isIOS =
    /iphone|ipad|ipod/.test(ua) ||
    (/macintosh/.test(ua) && maxTouchPoints > 1);
  if (isIOS) {
    return {
      platform: 'ios',
      label: 'iPhone / iPad',
      isMobile: true,
      isDesktop: false,
      isIOS: true,
      isAndroid: false,
    };
  }

  if (/android/.test(ua)) {
    return {
      platform: 'android',
      label: 'Android',
      isMobile: true,
      isDesktop: false,
      isIOS: false,
      isAndroid: true,
    };
  }

  if (/windows|win32|win64/.test(ua)) {
    return {
      platform: 'windows',
      label: 'Windows',
      isMobile: false,
      isDesktop: true,
      isIOS: false,
      isAndroid: false,
    };
  }

  if (/macintosh|mac os x/.test(ua)) {
    return {
      platform: 'macos',
      label: 'macOS',
      isMobile: false,
      isDesktop: true,
      isIOS: false,
      isAndroid: false,
    };
  }

  if (/linux|cros|x11/.test(ua)) {
    return {
      platform: 'linux',
      label: /cros/.test(ua) ? 'ChromeOS' : 'Linux',
      isMobile: false,
      isDesktop: true,
      isIOS: false,
      isAndroid: false,
    };
  }

  return {
    platform: 'other',
    label: 'Computer / Browser',
    isMobile: false,
    isDesktop: true,
    isIOS: false,
    isAndroid: false,
  };
}

function sanitizeHttpUrl(rawUrl: string): string {
  const trimmed = (rawUrl || '').trim();
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol === 'https:' || parsed.protocol === 'http:') {
      return parsed.toString();
    }
  } catch {
    // Fall through to safe default
  }
  return 'https://localhost:3000/';
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function stripShellMeta(value: string): string {
  return value.replace(/["`$&|;<>^\r\n]/g, '');
}

export function buildWindowsUrlShortcut(appUrl: string): string {
  const safeUrl = sanitizeHttpUrl(appUrl);
  return `[InternetShortcut]\r\nURL=${safeUrl}\r\n`;
}

export function buildWindowsAppLauncherBat(
  appUrl: string,
  appName = 'DocuLedger'
): string {
  const safeUrl = stripShellMeta(sanitizeHttpUrl(appUrl));
  const safeName = stripShellMeta(appName) || 'DocuLedger';
  return [
    '@echo off',
    `title Launching ${safeName}`,
    'setlocal',
    `set "APP_URL=${safeUrl}"`,
    'where msedge >nul 2>nul && (start "" msedge --app="%APP_URL%" & exit /b 0)',
    'where chrome >nul 2>nul && (start "" chrome --app="%APP_URL%" & exit /b 0)',
    'if exist "%ProgramFiles(x86)%\\Microsoft\\Edge\\Application\\msedge.exe" (start "" "%ProgramFiles(x86)%\\Microsoft\\Edge\\Application\\msedge.exe" --app="%APP_URL%" & exit /b 0)',
    'if exist "%ProgramFiles%\\Google\\Chrome\\Application\\chrome.exe" (start "" "%ProgramFiles%\\Google\\Chrome\\Application\\chrome.exe" --app="%APP_URL%" & exit /b 0)',
    'start "" "%APP_URL%"',
    '',
  ].join('\r\n');
}

export function buildMacWeblocShortcut(appUrl: string): string {
  const safeUrl = escapeXml(sanitizeHttpUrl(appUrl));
  return [
    '<?xml version="1.0" encoding="UTF-8"?>',
    '<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">',
    '<plist version="1.0">',
    '<dict>',
    '  <key>URL</key>',
    `  <string>${safeUrl}</string>`,
    '</dict>',
    '</plist>',
    '',
  ].join('\n');
}

export function buildLinuxDesktopEntry(
  appUrl: string,
  appName = 'DocuLedger'
): string {
  const safeUrl = stripShellMeta(sanitizeHttpUrl(appUrl));
  const safeName = stripShellMeta(appName) || 'DocuLedger';
  return [
    '[Desktop Entry]',
    'Version=1.0',
    'Type=Application',
    `Name=${safeName}`,
    'Comment=DocuLedger Blueprint, Burn Noticeer & Compliance Workspace',
    `Exec=sh -c 'command -v google-chrome >/dev/null && exec google-chrome --app="${safeUrl}" || command -v chromium >/dev/null && exec chromium --app="${safeUrl}" || exec xdg-open "${safeUrl}"'`,
    'Terminal=false',
    'Categories=Office;Utility;',
    '',
  ].join('\n');
}
