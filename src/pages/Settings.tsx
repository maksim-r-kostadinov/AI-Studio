export interface SettingsProps {
  title: string;
}

export const Settings = ({ title }: SettingsProps) => {
  return (
    <>
      {/* Page Title */}
      <div className="mb-8">
        <h1 className="text-2xl font-semibold logo-font-bebas text-primary-darkest">{title}</h1>
        <p className="text-sm text-gray-500 mt-2 font-regular-montserrat">Manage your AI Studio settings and preferences</p>
      </div>

      {/* Settings Grid */}
      <div className="page-grid">

        {/* Left Column - Account & Notifications */}
        <div className="space-y-6">

          {/* Account Settings */}
          <div className="card p-6 shadow-sm border border-purple-light bg-white/50">
            <h3 className="font-semibold text-lg text-primary-darkest logo-font-bebas mb-4">Account Settings</h3>

            <div className="space-y-4">
              <div className="flex items-center justify-between p-3 border border-purple-200 rounded-lg hover:border-primary-500 transition-all">
                <div>
                  <p className="text-sm font-medium text-primary-darkest">Email Address</p>
                  <p className="text-xs text-gray-400">user@example.com</p>
                </div>
                <button className="text-primary-600 hover:text-primary-800 text-sm">Edit</button>
              </div>

              <div className="flex items-center justify-between p-3 border border-purple-200 rounded-lg hover:border-primary-500 transition-all">
                <div>
                  <p className="text-sm font-medium text-primary-darkest">Username</p>
                  <p className="text-xs text-gray-400">@aistudio_user</p>
                </div>
                <button className="text-primary-600 hover:text-primary-800 text-sm">Edit</button>
              </div>

              <div className="flex items-center justify-between p-3 border border-purple-200 rounded-lg hover:border-primary-500 transition-all">
                <div>
                  <p className="text-sm font-medium text-primary-darkest">Password</p>
                  <p className="text-xs text-gray-400">••••••••••••</p>
                </div>
                <button className="text-primary-600 hover:text-primary-800 text-sm">Change</button>
              </div>
            </div>
          </div>

          {/* Notification Preferences */}
          <div className="card p-6 shadow-sm border border-purple-light bg-white/50">
            <h3 className="font-semibold text-lg text-primary-darkest logo-font-bebas mb-4">Notification Preferences</h3>

            <div className="space-y-3">
              {[
                { id: 'email', label: 'Email notifications', default: true },
                { id: 'push', label: 'Push notifications', default: true },
                { id: 'daily-digest', label: 'Daily digest', default: false },
                { id: 'weekly-report', label: 'Weekly report', default: false },
              ].map((pref) => (
                <label key={pref.id} className="flex items-center space-x-3 p-3 border border-purple-200 rounded-lg hover:border-primary-500 cursor-pointer transition-all">
                  <input
                    type="checkbox"
                    defaultChecked={pref.default}
                    className="w-4 h-4 text-primary-600 border-gray-300 rounded focus:ring-primary-500"
                  />
                  <span className="text-sm font-medium text-primary-darkest">{pref.label}</span>
                </label>
              ))}
            </div>
          </div>

        </div>

        {/* Right Column - About & Help */}
        <div className="space-y-6">

          {/* About Section */}
          <div className="card p-6 shadow-sm border border-purple-light bg-white/50">
            <h3 className="font-semibold text-lg text-primary-darkest logo-font-bebas mb-4">About AI Studio</h3>

            <p className="text-sm text-gray-600 font-regular-montserrat mb-4">
              AI Studio is a virtual fashion try-on platform powered by advanced AI technology.
            </p>

            <div className="space-y-2">
              <div className="text-xs text-gray-500">
                <span className="font-medium">Version:</span> 1.0.0
              </div>
              <div className="text-xs text-gray-500">
                <span className="font-medium">Platform:</span> Cloudflare Workers
              </div>
            </div>

            <button className="w-full mt-4 px-4 py-2 bg-primary-100 hover:bg-primary-200 text-primary-700 rounded-lg text-sm font-medium transition-colors">
              View Documentation
            </button>
          </div>

          {/* Support */}
          <div className="card p-6 shadow-sm border border-purple-light bg-white/50">
            <h3 className="font-semibold text-lg text-primary-darkest logo-font-bebas mb-4">Need Help?</h3>

            <div className="space-y-2">
              <a href="#support" className="block px-4 py-2 bg-purple-50 hover:bg-purple-100 text-purple-700 rounded-lg text-sm font-medium transition-colors">
                Contact Support
              </a>
              <a href="#help-center" className="block px-4 py-2 bg-purple-50 hover:bg-purple-100 text-purple-700 rounded-lg text-sm font-medium transition-colors">
                Help Center
              </a>
              <a href="#community" className="block px-4 py-2 bg-purple-50 hover:bg-purple-100 text-purple-700 rounded-lg text-sm font-medium transition-colors">
                Community Forum
              </a>
            </div>
          </div>

        </div>
      </div>
    </>
  );
};
