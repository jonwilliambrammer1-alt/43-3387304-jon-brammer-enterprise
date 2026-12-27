import { useEffect, useState } from 'react';
import {
  detectInstallPlatform,
  PlatformInfo,
} from '../utils/installLaunchers';

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

const DEFAULT_PLATFORM: PlatformInfo = {
  platform: 'other',
  label: 'Computer / Browser',
  isMobile: false,
  isDesktop: true,
  isIOS: false,
  isAndroid: false,
};

export function usePWAInstall() {
  const [deferredPrompt, setDeferredPrompt] =
    useState<BeforeInstallPromptEvent | null>(null);
  const [isInstalled, setIsInstalled] = useState(false);
  const [platformInfo, setPlatformInfo] = useState<PlatformInfo>(DEFAULT_PLATFORM);
  const [isEmbedded, setIsEmbedded] = useState(false);
  const [installOutcome, setInstallOutcome] = useState<
    'idle' | 'accepted' | 'dismissed'
  >('idle');

  useEffect(() => {
    const isStandalone =
      window.matchMedia('(display-mode: standalone)').matches ||
      (window.navigator as unknown as { standalone?: boolean }).standalone === true;
    setIsInstalled(isStandalone);

    setPlatformInfo(
      detectInstallPlatform(
        window.navigator.userAgent,
        window.navigator.maxTouchPoints ?? 0
      )
    );

    try {
      setIsEmbedded(window.self !== window.top);
    } catch {
      setIsEmbedded(true);
    }

    const handleBeforeInstallPrompt = (e: Event) => {
      e.preventDefault();
      setDeferredPrompt(e as BeforeInstallPromptEvent);
    };

    const handleAppInstalled = () => {
      setIsInstalled(true);
      setInstallOutcome('accepted');
      setDeferredPrompt(null);
    };

    window.addEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
    window.addEventListener('appinstalled', handleAppInstalled);

    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstallPrompt);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  const install = async () => {
    if (!deferredPrompt) return false;
    await deferredPrompt.prompt();
    const { outcome } = await deferredPrompt.userChoice;
    setInstallOutcome(outcome);
    if (outcome === 'accepted') {
      setIsInstalled(true);
      setDeferredPrompt(null);
      return true;
    }
    return false;
  };

  return {
    isInstallable: Boolean(deferredPrompt),
    isInstalled,
    isIOS: platformInfo.isIOS,
    isAndroid: platformInfo.isAndroid,
    isMobile: platformInfo.isMobile,
    isDesktop: platformInfo.isDesktop,
    platformInfo,
    isEmbedded,
    installOutcome,
    install,
  };
}
