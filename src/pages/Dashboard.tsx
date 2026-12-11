export interface DashboardProps {
  title: string;
}

export const Dashboard = ({ title }: DashboardProps) => {
  return (
      <>
        {/* Page Title */}
        <div className="mb-8 mx-auto">
          <h1 className="text-2xl font-semibold logo-font-bebas text-primary-darkest">{title}</h1>
          <p className="text-sm text-gray-500 mt-2 font-regular-montserrat">Welcome back to your AI Studio workspace</p>
        </div>

      {/* Quick Stats Row */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-8">
        {[
          { label: 'Total Views', value: '24.5K', change: '+12%' },
          { label: 'Avg Session', value: '4m 32s', change: '+5%' },
          { label: 'Conversion Rate', value: '3.2%', change: '-0.8%' },
        ].map((stat, idx) => (
          <div
            key={idx}
            className="card p-6 shadow-sm border border-purple-light bg-white"
          >
            <p className="text-sm text-gray-500 font-regular-montserrat">{stat.label}</p>
            <h3 className="text-2xl font-semibold logo-font-bebas mt-1 text-primary-darkest">{stat.value}</h3>
            <span
              className={`inline-flex items-center gap-1 text-xs font-medium ${
                stat.change.startsWith('+') ? 'text-success' : 'text-error'
              }`}
            >
              {stat.change} from last month
            </span>
          </div>
        ))}
      </div>

      {/* Main Content Grid */}
      <div className="page-grid">

        {/* Left Column - Analytics Cards */}
        <div className="space-y-6">

          {/* Traffic Sources Card */}
          <div className="card p-6 shadow-sm border border-purple-light bg-white/50">
            <div className="border-b border-purple-light pb-4 mb-4 flex items-center justify-between">
              <h3 className="font-semibold text-lg text-primary-darkest logo-font-bebas">Traffic Sources</h3>
              <button className="text-sm text-primary-700 hover:text-primary-800 font-medium underline">View all</button>
            </div>
            <div className="space-y-4">
              {[
                { source: 'Direct', percentage: 45, color: 'bg-primary-darkest' },
                { source: 'Social', percentage: 30, color: 'bg-purple-dark' },
                { source: 'Organic Search', percentage: 25, color: 'bg-accent-green' },
              ].map((item, idx) => (
                <div key={idx} className="space-y-2">
                  <div className="flex items-center justify-between text-sm">
                    <span className="font-medium text-primary-darkest">{item.source}</span>
                    <span className="text-gray-500 font-regular-montserrat">{item.percentage}%</span>
                  </div>
                  <div className="h-2 bg-purple-light rounded-full overflow-hidden">
                    <div
                      className={`h-full ${item.color} rounded-full transition-all`}
                      style={{ width: `${item.percentage}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Recent Activity */}
          <div className="card p-6 shadow-sm border border-purple-light bg-white/50">
            <h3 className="font-semibold text-lg text-primary-darkest logo-font-bebas mb-4">Recent Activity</h3>
            <div className="space-y-4">
              {['User session started', 'Page viewed: Home', 'Form submitted'].map((activity, idx) => (
                <div
                  key={idx}
                  className="flex items-center gap-3 p-3 rounded-lg hover:bg-purple-light/50 transition-colors border border-transparent hover:border-purple-light"
                >
                  <div className="w-2 h-2 bg-primary-darkest rounded-full"></div>
                  <span className="text-sm text-gray-600 flex-1 font-regular-montserrat">{activity}</span>
                  <span className="text-xs text-gray-400">2m ago</span>
                </div>
              ))}
            </div>
          </div>

        </div>

        {/* Right Column - Upload Panel & Info */}
        <div className="space-y-6">

          {/* Upload Panel */}
          <div className="card p-6 shadow-sm border border-purple-light bg-white/50 h-full">
            <h3 className="font-semibold text-lg text-primary-darkest logo-font-bebas mb-4">Upload Assets</h3>

            <div className="border-2 border-dashed border-purple-200 rounded-lg p-8 text-center hover:border-primary-500 transition-colors cursor-pointer bg-purple-light/30">
              <div className="w-12 h-12 mx-auto mb-4 rounded-full bg-primary-100 flex items-center justify-center">
                <svg className="w-6 h-6 text-primary-darkest" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M7 16a4 4 0 01-.88-7.903A5 5 0 1115.9 6L16 6a5 5 0 011 9.093m-2 2.121a5 5 0 00-3.871-3.871" />
                </svg>
              </div>
              <p className="text-sm text-gray-600 mb-2 font-regular-montserrat">Drag and drop files here</p>
              <p className="text-xs text-gray-400 font-regular-montserrat">or click to browse</p>
            </div>

            {/* Suggested Templates */}
            <div className="mt-6 space-y-3">
              <h4 className="text-sm font-medium text-primary-darkest logo-font-bebas">Suggested templates</h4>

              {[
                { name: 'Social Post', views: '1.2K' },
                { name: 'Blog Header', views: '890' },
                { name: 'Product Banner', views: '756' },
              ].map((template, idx) => (
                <button
                  key={idx}
                  className="w-full flex items-center justify-between p-3 border border-purple-200 rounded-lg hover:border-primary-500 hover:bg-primary-50 transition-all text-left group"
                >
                  <div>
                    <p className="text-sm font-medium group-hover:text-primary-darkest">{template.name}</p>
                    <p className="text-xs text-gray-400 font-regular-montserrat">{template.views} views</p>
                  </div>
                  <span className="text-primary-600 opacity-0 group-hover:opacity-100 transition-opacity">→</span>
                </button>
              ))}
            </div>
          </div>

        </div>
      </div>
    </>
  );
};
