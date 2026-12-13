import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';

export type ViewModePreference = 'auto' | 'mobile' | 'desktop';

interface ViewModeContextType {
  preference: ViewModePreference;
  setPreference: (mode: ViewModePreference) => void;
  isMobileMode: boolean;
  isSmallViewport: boolean;
  isForcedMobileOnDesktop: boolean;
  toggleMobileMode: () => void;
}

const STORAGE_KEY = 'tire_workshop_view_mode';
const MOBILE_MEDIA_QUERY = '(max-width: 767px)';

const ViewModeContext = createContext<ViewModeContextType>({
  preference: 'auto',
  setPreference: () => {},
  isMobileMode: false,
  isSmallViewport: false,
  isForcedMobileOnDesktop: false,
  toggleMobileMode: () => {},
});

function readStoredPreference(): ViewModePreference {
  if (typeof window === 'undefined') return 'auto';
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw === 'mobile' || raw === 'desktop' || raw === 'auto') {
      return raw;
    }
  } catch {
    // Ignore storage access failures in restricted browsing modes
  }
  return 'auto';
}

function getInitialSmallViewport(): boolean {
  if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') {
    return false;
  }
  return window.matchMedia(MOBILE_MEDIA_QUERY).matches;
}

export function ViewModeProvider({ children }: { children: React.ReactNode }) {
  const [preference, setPreferenceState] = useState<ViewModePreference>(readStoredPreference);
  const [isSmallViewport, setIsSmallViewport] = useState<boolean>(getInitialSmallViewport);

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return;

    const mediaQuery = window.matchMedia(MOBILE_MEDIA_QUERY);
    const handleChange = (event: MediaQueryListEvent) => {
      setIsSmallViewport(event.matches);
    };

    setIsSmallViewport(mediaQuery.matches);
    mediaQuery.addEventListener('change', handleChange);
    return () => mediaQuery.removeEventListener('change', handleChange);
  }, []);

  const setPreference = useCallback((mode: ViewModePreference) => {
    setPreferenceState(mode);
    try {
      window.localStorage.setItem(STORAGE_KEY, mode);
    } catch {
      // Ignore storage write failures
    }
  }, []);

  const isMobileMode = preference === 'mobile' || (preference === 'auto' && isSmallViewport);
  const isForcedMobileOnDesktop = preference === 'mobile' && !isSmallViewport;

  useEffect(() => {
    const root = document.documentElement;
    root.classList.toggle('mobile-mode', isMobileMode);
    root.classList.toggle('mobile-mode-forced', isForcedMobileOnDesktop);
    return () => {
      root.classList.remove('mobile-mode');
      root.classList.remove('mobile-mode-forced');
    };
  }, [isMobileMode, isForcedMobileOnDesktop]);

  const toggleMobileMode = useCallback(() => {
    if (isMobileMode) {
      setPreference(isSmallViewport ? 'desktop' : 'auto');
    } else {
      setPreference(isSmallViewport ? 'auto' : 'mobile');
    }
  }, [isMobileMode, isSmallViewport, setPreference]);

  return (
    <ViewModeContext.Provider
      value={{
        preference,
        setPreference,
        isMobileMode,
        isSmallViewport,
        isForcedMobileOnDesktop,
        toggleMobileMode,
      }}
    >
      {children}
    </ViewModeContext.Provider>
  );
}

export function useViewMode() {
  return useContext(ViewModeContext);
}
