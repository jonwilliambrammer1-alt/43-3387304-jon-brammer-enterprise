import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildLinuxDesktopEntry,
  buildMacWeblocShortcut,
  buildWindowsAppLauncherBat,
  buildWindowsUrlShortcut,
  detectInstallPlatform,
} from './installLaunchers';

test('detectInstallPlatform identifies mobile and desktop platforms including iPadOS', () => {
  assert.equal(detectInstallPlatform('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)').platform, 'ios');
  assert.equal(detectInstallPlatform('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 5).platform, 'ios');
  assert.equal(detectInstallPlatform('Mozilla/5.0 (Linux; Android 15; Pixel 9)').platform, 'android');
  assert.equal(detectInstallPlatform('Mozilla/5.0 (Windows NT 10.0; Win64; x64)').platform, 'windows');
  assert.equal(detectInstallPlatform('Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5)', 0).platform, 'macos');
  assert.equal(detectInstallPlatform('Mozilla/5.0 (X11; Linux x86_64)').platform, 'linux');
  assert.equal(detectInstallPlatform('Mozilla/5.0 (X11; CrOS x86_64 15633.0.0)').label, 'ChromeOS');
});

test('desktop launcher builders sanitize URLs and emit valid OS formats', () => {
  const url = 'https://ais-pre-m376hqnlxy4coj775ghtq3-544663907483.us-east5.run.app/';

  const winUrl = buildWindowsUrlShortcut(url);
  assert.match(winUrl, /^\[InternetShortcut\]/);
  assert.ok(winUrl.includes(`URL=${url}`));

  const winBat = buildWindowsAppLauncherBat(url, 'DocuLedger');
  assert.match(winBat, /msedge --app=/);
  assert.match(winBat, /chrome --app=/);

  const macWebloc = buildMacWeblocShortcut('https://example.com/?a=1&b=2');
  assert.match(macWebloc, /<plist version="1.0">/);
  assert.ok(macWebloc.includes('https://example.com/?a=1&amp;b=2'));

  const linuxDesktop = buildLinuxDesktopEntry(url, 'DocuLedger');
  assert.match(linuxDesktop, /^\[Desktop Entry\]/);
  assert.match(linuxDesktop, /Name=DocuLedger/);

  // Non-http(s) URLs must fall back cleanly
  const unsafe = buildWindowsUrlShortcut('javascript:alert(1)');
  assert.ok(!unsafe.includes('javascript:'));
});
