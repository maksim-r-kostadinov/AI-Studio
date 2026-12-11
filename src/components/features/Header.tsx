export interface HeaderProps {
  title?: string;
  activeTab?: string;
  onTabChange?: (tab: string) => void;
  isMenuOpen?: boolean;
  onMenuToggle?: () => void;
}

const NAV_ITEMS = ['Dashboard', 'Projects', 'Analytics', 'Settings'] as const;

export function Header({
  activeTab,
  onTabChange,
  isMenuOpen = false,
  onMenuToggle,
}: HeaderProps) {
  return (
    <header className="app-header bg-purple-900 border-b border-purple-light">
      <div className="container flex items-center justify-between h-full px-6">

        {/* Logo Section */}
        <div className="flex items-center gap-2">
          {/* Mobile menu toggle (drawer is controlled by Layout) */}
          <button
            type="button"
            className="app-menu-button"
            onClick={onMenuToggle}
            aria-label={isMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            aria-expanded={isMenuOpen}
            aria-controls="app-sidebar"
          >
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true">
              <path d="M3 6h18M3 12h18M3 18h18" strokeLinecap="round" />
            </svg>
          </button>

          {/* Correct SVG logo from Figma - "B" part of the logo */}
          <svg width="40" height="40" viewBox="0 0 44 44" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
            <path d="M5.5 3.20834L25.6667 2.29167C35.2917 1.83334 41.25 5.95834 41.25 12.8333C41.25 18.7917 36.6667 21.5417 29.7917 23.375C20.625 25.6667 11.9167 26.125 2.75 30.7083L5.5 22V3.20834ZM14.6667 10.5417V20.1667L24.2917 17.4167C28.875 16.0417 31.625 15.125 31.625 12.8333C31.625 10.5417 29.3333 9.625 25.6667 10.0833L14.6667 10.5417Z" fill="#FFFFFF"/>
            <path d="M5.5 33C12.8333 27.9583 21.0833 27.9583 27.9583 25.6667L34.8333 22.4583C39.4167 24.2917 42.1667 27.5 41.7083 32.5417C41.25 38.9583 35.2917 42.1667 26.125 42.1667H5.5V33ZM14.6667 33V35.75H25.2083C29.7917 35.75 32.5417 34.375 32.5417 31.625C32.5417 29.7917 30.25 28.875 27.5 29.7917L14.6667 33Z" fill="#FFFFFF"/>
          </svg>

          {/* Branding: BUILD YOUR (Bebas Neue) above STYLE (Permanent Marker) */}
          <div className="flex flex-col items-start">
            <span className="text-xl logo-font-bebas text-white drop-shadow-md font-bold tracking-wide">BUILD YOUR</span>
            <span className="text-lg logo-font-permanent text-white drop-shadow-md">STYLE</span>
          </div>
        </div>

        {/* Navigation - Connected buttons with hover underlines */}
        <nav className="hidden md:flex items-center gap-1" aria-label="Primary">
          {NAV_ITEMS.map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => onTabChange?.(item)}
              aria-current={activeTab === item ? 'page' : undefined}
              className="app-nav-link"
            >
              {item}
            </button>
          ))}
        </nav>

        {/* Actions */}
        <div className="flex items-center gap-2">
          <button
            type="button"
            className="p-2 text-gray-300 hover:text-white transition-colors"
            aria-label="Settings"
            onClick={() => onTabChange?.('Settings')}
          >
            <span className="text-lg" aria-hidden="true">⚙️</span>
          </button>

          {/* Social Links */}
          <div className="hidden lg:flex items-center gap-2">
            {['Instagram', 'Facebook', 'LinkedIn'].map((social) => (
              <button
                key={social}
                type="button"
                className="w-9 h-9 rounded-full bg-purple-800 hover:bg-purple-700 transition-colors flex items-center justify-center text-xs font-medium text-white"
                aria-label={`Connect with ${social}`}
              >
                {social.charAt(0)}
              </button>
            ))}
          </div>

          <button
            type="button"
            className="app-login-button px-5 py-2.5 bg-purple-600 hover:bg-purple-700 text-white text-sm font-semibold rounded-lg transition-colors shadow-md"
          >
            Log in
          </button>
        </div>
      </div>
    </header>
  );
}
