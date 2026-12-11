export interface SidebarProps {
  isOpen: boolean;
  activeTab?: string;
  onTabChange?: (tab: string) => void;
  onClose?: () => void;
}

export const Sidebar = ({ isOpen, activeTab, onTabChange, onClose }: SidebarProps) => {
  const navigate = (tab: string) => {
    if (onTabChange) {
      onTabChange(tab);
    } else {
      // Fallback for standalone usage: App listens for this event.
      window.dispatchEvent(new CustomEvent('tabChange', { detail: { tab } }));
    }
  };

  return (
    <>
      {/* Mobile drawer */}
      <aside
        id="app-sidebar"
        aria-label="Main navigation"
        className={`app-sidebar ${isOpen ? 'app-sidebar--open' : ''}`}
      >
        {/* Logo */}
        <div className="p-6 border-b border-purple-light flex items-center gap-3">
          {/* Correct SVG logo from Figma */}
          <svg width="28" height="28" viewBox="0 0 44 44" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
            <path d="M5.5 3.20834L25.6667 2.29167C35.2917 1.83334 41.25 5.95834 41.25 12.8333C41.25 18.7917 36.6667 21.5417 29.7917 23.375C20.625 25.6667 11.9167 26.125 2.75 30.7083L5.5 22V3.20834ZM14.6667 10.5417V20.1667L24.2917 17.4167C28.875 16.0417 31.625 15.125 31.625 12.8333C31.625 10.5417 29.3333 9.625 25.6667 10.0833L14.6667 10.5417Z" fill="#E0CBF5"/>
            <path d="M5.5 33C12.8333 27.9583 21.0833 27.9583 27.9583 25.6667L34.8333 22.4583C39.4167 24.2917 42.1667 27.5 41.7083 32.5417C41.25 38.9583 35.2917 42.1667 26.125 42.1667H5.5V33ZM14.6667 33V35.75H25.2083C29.7917 35.75 32.5417 34.375 32.5417 31.625C32.5417 29.7917 30.25 28.875 27.5 29.7917L14.6667 33Z" fill="#E0CBF5"/>
          </svg>
          <span className="text-lg font-semibold logo-font-bebas text-primary-darkest">AI Studio</span>

          <button
            type="button"
            className="sidebar-close"
            onClick={onClose}
            aria-label="Close navigation menu"
          >
            ×
          </button>
        </div>

        {/* Navigation */}
        <nav className="flex-1 p-4 space-y-1">
          {['Dashboard', 'Projects', 'Analytics', 'Settings'].map((item) => (
            <button
              key={item}
              type="button"
              onClick={() => navigate(item)}
              aria-current={activeTab === item ? 'page' : undefined}
              className={`flex items-center gap-3 px-4 py-3 rounded-lg text-sm font-medium transition-colors ${
                activeTab === item
                  ? 'bg-purple-50 text-primary-darkest'
                  : 'text-gray-600 hover:bg-purple-50 hover:text-primary-600'
              }`}
            >
              {item}
            </button>
          ))}
        </nav>

        {/* Bottom Actions */}
        <div className="p-4 border-t border-purple-light space-y-3">
          <div className="flex items-center gap-2 text-gray-500 text-sm px-4 py-2 rounded-lg hover:bg-purple-50 cursor-not-allowed opacity-60">
            <span>−</span>
            <span>Zoom out</span>
          </div>
          <div className="flex items-center gap-2 text-gray-500 text-sm px-4 py-2 rounded-lg hover:bg-purple-50 cursor-not-allowed opacity-60">
            <span>+</span>
            <span>Zoom in</span>
          </div>
          <a href="#" className="flex items-center gap-2 text-gray-500 text-sm px-4 py-2 rounded-lg hover:text-primary-600 hover:bg-purple-50 transition-colors">
            <span aria-hidden="true">🔗</span>
            <span>Share link</span>
          </a>

          {/* Social icons */}
          <div className="flex justify-center gap-3 pt-2 border-t border-purple-light mt-2">
            {['Instagram', 'Facebook', 'LinkedIn'].map((social) => (
              <button
                key={social}
                type="button"
                className="w-9 h-9 rounded-full bg-purple-100 hover:bg-purple-200 transition-colors flex items-center justify-center text-xs font-medium text-primary-darkest"
                aria-label={`Connect with ${social}`}
              >
                {social.charAt(0)}
              </button>
            ))}
          </div>
        </div>
      </aside>

      {/* Overlay for mobile */}
      {isOpen && (
        <button
          type="button"
          className="sidebar-overlay"
          onClick={onClose}
          aria-label="Close navigation menu"
          tabIndex={-1}
        />
      )}
    </>
  );
};
