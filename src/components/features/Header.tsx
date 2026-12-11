export interface HeaderProps {
  isMenuOpen?: boolean;
  onMenuToggle?: () => void;
  onUnavailable?: (message: string) => void;
}

const NAV_ITEMS = ['AI Studio', 'Твоят стилист', 'Блог', 'Намаления', 'Кои сме ние'] as const;

export function Header({
  isMenuOpen = false,
  onMenuToggle,
  onUnavailable,
}: HeaderProps) {
  const showUnavailable = (label: string) => {
    onUnavailable?.(`„${label}“ е част от демото и предстои.`);
  };

  return (
    <header className="app-header bg-purple-900 border-b border-purple-light">
      <div className="app-header__inner">
        <div className="app-header__brand">
          {/* Mobile menu toggle (drawer is controlled by Layout) */}
          <button
            type="button"
            className="app-menu-button"
            onClick={onMenuToggle}
            aria-label={isMenuOpen ? 'Затвори навигацията' : 'Отвори навигацията'}
            aria-expanded={isMenuOpen}
            aria-controls="app-sidebar"
          >
            <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden="true">
              <path d="M3 6h18M3 12h18M3 18h18" strokeLinecap="round" />
            </svg>
          </button>

          {/* Correct SVG logo from Figma - "B" part of the logo */}
          <svg className="app-logo__mark" viewBox="0 0 44 44" fill="none" xmlns="http://www.w3.org/2000/svg" aria-hidden="true">
            <path d="M5.5 3.20834L25.6667 2.29167C35.2917 1.83334 41.25 5.95834 41.25 12.8333C41.25 18.7917 36.6667 21.5417 29.7917 23.375C20.625 25.6667 11.9167 26.125 2.75 30.7083L5.5 22V3.20834ZM14.6667 10.5417V20.1667L24.2917 17.4167C28.875 16.0417 31.625 15.125 31.625 12.8333C31.625 10.5417 29.3333 9.625 25.6667 10.0833L14.6667 10.5417Z" fill="#FFFFFF"/>
            <path d="M5.5 33C12.8333 27.9583 21.0833 27.9583 27.9583 25.6667L34.8333 22.4583C39.4167 24.2917 42.1667 27.5 41.7083 32.5417C41.25 38.9583 35.2917 42.1667 26.125 42.1667H5.5V33ZM14.6667 33V35.75H25.2083C29.7917 35.75 32.5417 34.375 32.5417 31.625C32.5417 29.7917 30.25 28.875 27.5 29.7917L14.6667 33Z" fill="#FFFFFF"/>
          </svg>

          <div className="app-logo__text" aria-label="Build your style">
            <span className="app-logo__wordmark logo-font-bebas">BUILD YOUR</span>
            <span className="app-logo__signature logo-font-permanent">STYLE</span>
          </div>
        </div>

        <nav className="app-header__nav" aria-label="Основна навигация">
          {NAV_ITEMS.map((item) => (
            item === 'AI Studio' ? (
              <span key={item} className="app-nav-link is-active" aria-current="page">
                {item}
              </span>
            ) : (
              <button
                key={item}
                type="button"
                className="app-nav-link"
                onClick={() => showUnavailable(item)}
                title={`${item} — страницата предстои`}
              >
                {item}
              </button>
            )
          ))}
        </nav>

        <div className="app-header__account">
          <button
            type="button"
            className="app-account"
            onClick={() => onUnavailable?.('Влизането е част от демото и предстои.')}
            title="Вход — предстои"
          >
            <span className="app-account__label">Вход</span>
            <span className="app-account__chevron" aria-hidden="true">⌄</span>
            <span className="app-account__avatar" aria-hidden="true" />
          </button>
        </div>
      </div>
    </header>
  );
}
