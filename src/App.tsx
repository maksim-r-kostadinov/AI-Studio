import { useEffect } from 'react';
import { Layout } from './components/features/Layout';
import { Dashboard } from './pages/Dashboard';

const WORKSPACE_HASH = '#/dashboard';

/**
 * Phase 4 exposes only the Try-On workspace. The legacy Projects, Analytics
 * and Settings page modules remain in src/pages for later work, but they are
 * intentionally not routed: the Figma navigation is disconnected in this
 * phase, so keeping dead destinations reachable would create misleading
 * active states. Unknown or legacy hashes normalize to the workspace.
 */
function normalizeWorkspaceHash() {
  if (window.location.hash !== WORKSPACE_HASH) {
    window.history.replaceState(null, '', WORKSPACE_HASH);
  }
}

function App() {
  useEffect(() => {
    normalizeWorkspaceHash();

    const handleHashChange = () => {
      normalizeWorkspaceHash();
    };

    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, []);

  return (
    <Layout showFooter={false}>
      <Dashboard title="AI Studio" />
    </Layout>
  );
}

export default App;
