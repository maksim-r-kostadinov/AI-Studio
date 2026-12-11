import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { Layout } from './components/features/Layout';
import { Dashboard } from './pages/Dashboard';
import { Projects } from './pages/Projects';
import { Analytics } from './pages/Analytics';
import { Settings } from './pages/Settings';

const TABS = ['Dashboard', 'Projects', 'Analytics', 'Settings'] as const;
type Tab = (typeof TABS)[number];

const HASH_BY_TAB: Record<Tab, string> = {
  Dashboard: '#/dashboard',
  Projects: '#/projects',
  Analytics: '#/analytics',
  Settings: '#/settings',
};

const isTab = (value: string | undefined): value is Tab =>
  value !== undefined && (TABS as readonly string[]).includes(value);

const tabFromHash = (hash: string): Tab | undefined => {
  const normalized = hash.toLowerCase();
  return TABS.find((tab) => HASH_BY_TAB[tab] === normalized);
};

function App() {
  const [activeTab, setActiveTab] = useState<Tab>(
    () => tabFromHash(window.location.hash) ?? 'Dashboard'
  );

  useEffect(() => {
    // Make the current tab addressable (direct links, refresh, back/forward).
    if (!tabFromHash(window.location.hash)) {
      window.history.replaceState(null, '', HASH_BY_TAB[activeTab]);
    }

    const handleHashChange = () => {
      const tab = tabFromHash(window.location.hash);
      // Ignore non-navigation hashes (e.g. placeholder footer links).
      if (tab) setActiveTab(tab);
    };

    // Backwards-compatible path for components that still dispatch tabChange.
    const handleTabEvent = (event: Event) => {
      const tab = (event as CustomEvent<{ tab?: string }>).detail?.tab;
      if (isTab(tab)) window.location.hash = HASH_BY_TAB[tab];
    };

    window.addEventListener('hashchange', handleHashChange);
    window.addEventListener('tabChange', handleTabEvent as EventListener);
    return () => {
      window.removeEventListener('hashchange', handleHashChange);
      window.removeEventListener('tabChange', handleTabEvent as EventListener);
    };
    // activeTab is only read to normalize the URL on first mount.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const navigate = (tab: string) => {
    if (!isTab(tab)) return;
    const hash = HASH_BY_TAB[tab];
    if (window.location.hash === hash) {
      setActiveTab(tab);
      return;
    }
    window.location.hash = hash; // hashchange updates state and history
  };

  const pages: Record<Tab, ReactNode> = {
    Dashboard: <Dashboard title="AI Studio" />,
    Projects: <Projects title="Projects" />,
    Analytics: <Analytics title="Analytics" />,
    Settings: <Settings title="Settings" />,
  };

  return (
    <Layout
      title="AI Studio"
      activeTab={activeTab}
      onTabChange={navigate}
      showFooter={activeTab !== 'Dashboard'}
    >
      {pages[activeTab]}
    </Layout>
  );
}

export default App;
