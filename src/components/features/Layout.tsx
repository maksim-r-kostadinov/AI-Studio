import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { Header } from './Header';
import { Sidebar } from './Sidebar';

export interface LayoutProps {
  children?: ReactNode;
  isSidebarOpen?: boolean;
  showFooter?: boolean;
}

export const Layout = ({
  children,
  isSidebarOpen: initialSidebarOpen = false,
  showFooter = true,
}: LayoutProps) => {
  const [sidebarOpen, setSidebarOpen] = useState(initialSidebarOpen);
  const [notice, setNotice] = useState('');

  // Close the mobile drawer with Escape and prevent background scrolling.
  useEffect(() => {
    if (!sidebarOpen) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setSidebarOpen(false);
    };
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', handleKeyDown);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [sidebarOpen]);

  // The drawer only exists on mobile; reset it when resizing to desktop.
  useEffect(() => {
    const media = window.matchMedia('(min-width: 768px)');
    const handleChange = (event: MediaQueryListEvent) => {
      if (event.matches) setSidebarOpen(false);
    };
    media.addEventListener('change', handleChange);
    return () => media.removeEventListener('change', handleChange);
  }, []);

  // Demo notices disappear on their own so they never block the workspace.
  useEffect(() => {
    if (!notice) return;
    const timer = window.setTimeout(() => setNotice(''), 4500);
    return () => window.clearTimeout(timer);
  }, [notice]);

  return (
    <div className="app-shell">
      <Header
        isMenuOpen={sidebarOpen}
        onMenuToggle={() => setSidebarOpen((open) => !open)}
        onUnavailable={setNotice}
      />

      <div className="app-body">
        <Sidebar
          isOpen={sidebarOpen}
          onClose={() => setSidebarOpen(false)}
          onUnavailable={setNotice}
        />

        <main className="app-main">
          <div className="app-demo-banner" role="note">
            <span className="app-demo-banner__badge">Демо</span>
            <p className="app-demo-banner__text">
              <strong>Статично демо.</strong> Без профили, запазен гардероб или
              виртуален try-on. 3D манекенът и гардеробът са примерни; анализът на
              снимка изисква достъпен llama.cpp доставчик.
            </p>
          </div>
          {children}
        </main>
      </div>

      {showFooter && <Footer />}

      {notice && (
        <div className="app-notice" role="status" aria-live="polite">
          {notice}
        </div>
      )}
    </div>
  );
};

export function Footer() {
  return (
    <footer className="bg-purple-900 border-t border-purple-light p-4">
      <div className="container mx-auto flex items-center justify-between px-6">
        <p className="text-xs text-gray-300 font-regular-montserrat hidden sm:block">
          © 2026 Build your style. Всички права запазени.
        </p>
        <div className="flex items-center gap-4">
          <a href="#privacy" className="text-xs text-gray-300 hover:text-purple-300 transition-colors font-regular-montserrat hidden sm:block">Поверителност</a>
          <a href="#terms" className="text-xs text-gray-300 hover:text-purple-300 transition-colors font-regular-montserrat hidden sm:block">Условия</a>
          <a href="#contact" className="text-xs text-gray-300 hover:text-purple-300 transition-colors font-regular-montserrat hidden sm:block">Контакти</a>
        </div>
      </div>
    </footer>
  );
}
