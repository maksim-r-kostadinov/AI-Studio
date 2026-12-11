import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { Header } from './Header';
import { Sidebar } from './Sidebar';

export interface LayoutProps {
  title: string;
  children?: ReactNode;
  isSidebarOpen?: boolean;
  activeTab?: string;
  onTabChange?: (tab: string) => void;
  showFooter?: boolean;
}

export const Layout = ({
  title,
  children,
  isSidebarOpen: initialSidebarOpen = false,
  activeTab,
  onTabChange,
  showFooter = true,
}: LayoutProps) => {
  const [sidebarOpen, setSidebarOpen] = useState(initialSidebarOpen);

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

  const handleTabChange = (tab: string) => {
    onTabChange?.(tab);
    setSidebarOpen(false);
  };

  return (
    <div className="app-shell">
      <Header
        title={title}
        activeTab={activeTab}
        onTabChange={handleTabChange}
        isMenuOpen={sidebarOpen}
        onMenuToggle={() => setSidebarOpen((open) => !open)}
      />

      <div className="app-body">
        <Sidebar
          isOpen={sidebarOpen}
          activeTab={activeTab}
          onTabChange={handleTabChange}
          onClose={() => setSidebarOpen(false)}
        />

        <main className="app-main">{children}</main>
      </div>

      {showFooter && <Footer />}
    </div>
  );
};

export function Footer() {
  return (
    <footer className="bg-purple-900 border-t border-purple-light p-4">
      <div className="container mx-auto flex items-center justify-between px-6">
        <p className="text-xs text-gray-300 font-regular-montserrat hidden sm:block">
          © 2024 AI Studio. Built with precision and style.
        </p>
        <div className="flex items-center gap-4">
          <a href="#privacy" className="text-xs text-gray-300 hover:text-purple-300 transition-colors font-regular-montserrat hidden sm:block">Privacy</a>
          <a href="#terms" className="text-xs text-gray-300 hover:text-purple-300 transition-colors font-regular-montserrat hidden sm:block">Terms</a>
          <a href="#contact" className="text-xs text-gray-300 hover:text-purple-300 transition-colors font-regular-montserrat hidden sm:block">Contact</a>
        </div>
      </div>
    </footer>
  );
}
