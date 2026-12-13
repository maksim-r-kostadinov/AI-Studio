export interface SidebarProps {
  isOpen: boolean;
  onClose?: () => void;
  onUnavailable?: (message: string) => void;
}

const NAV_ITEMS = ['AI Studio', 'Твоят стилист', 'Блог', 'Намаления', 'Кои сме ние'] as const;

export const Sidebar = ({ isOpen, onClose, onUnavailable }: SidebarProps) => {
  const showUnavailable = (label: string) => {
    onUnavailable?.(`„${label}“ е част от демото и предстои.`);
    onClose?.();
  };

  return (
    <>
      {/* Mobile drawer / compact desktop rail */}
      <aside
        id="app-sidebar"
        aria-label="Основна навигация"
        className={`app-sidebar ${isOpen ? 'app-sidebar--open' : ''}`}
      >
        <div className="app-sidebar__brand">
          <svg width="34" height="34" viewBox="0 0 44 44" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
            <path d="M5.5 3.20834L25.6667 2.29167C35.2917 1.83334 41.25 5.95834 41.25 12.8333C41.25 18.7917 36.6667 21.5417 29.7917 23.375C20.625 25.6667 11.9167 26.125 2.75 30.7083L5.5 22V3.20834ZM14.6667 10.5417V20.1667L24.2917 17.4167C28.875 16.0417 31.625 15.125 31.625 12.8333C31.625 10.5417 29.3333 9.625 25.6667 10.0833L14.6667 10.5417Z" fill="#E0CBF5"/>
            <path d="M5.5 33C12.8333 27.9583 21.0833 27.9583 27.9583 25.6667L34.8333 22.4583C39.4167 24.2917 42.1667 27.5 41.7083 32.5417C41.25 38.9583 35.2917 42.1667 26.125 42.1667H5.5V33ZM14.6667 33V35.75H25.2083C29.7917 35.75 32.5417 34.375 32.5417 31.625C32.5417 29.7917 30.25 28.875 27.5 29.7917L14.6667 33Z" fill="#E0CBF5"/>
          </svg>
          <span className="app-sidebar__brand-text">
            <span className="logo-font-bebas">BUILD YOUR</span>
            <span className="logo-font-permanent">STYLE</span>
          </span>

          <button
            type="button"
            className="sidebar-close"
            onClick={onClose}
            aria-label="Затвори навигацията"
          >
            ×
          </button>
        </div>

        <nav className="app-sidebar__nav" aria-label="Раздели">
          {NAV_ITEMS.map((item) => (
            item === 'AI Studio' ? (
              <span key={item} className="app-sidebar__link is-active" aria-current="page">
                <span className="app-sidebar__dot" aria-hidden="true" />
                {item}
              </span>
            ) : (
              <button
                key={item}
                type="button"
                className="app-sidebar__link"
                onClick={() => showUnavailable(item)}
              >
                <span className="app-sidebar__dot" aria-hidden="true" />
                {item}
              </button>
            )
          ))}
        </nav>

        <div className="app-sidebar__note">
          <p className="app-sidebar__note-title">Демо режим</p>
          <p>
            Само AI Studio е свързано. Гардеробът и размерите се пазят само в
            текущата сесия и се губят при презареждане.
          </p>
        </div>
      </aside>

      {/* Overlay for mobile */}
      {isOpen && (
        <button
          type="button"
          className="sidebar-overlay"
          onClick={onClose}
          aria-label="Затвори навигацията"
          tabIndex={-1}
        />
      )}
    </>
  );
};
