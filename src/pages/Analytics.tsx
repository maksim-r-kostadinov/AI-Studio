export interface AnalyticsProps {
  title: string;
}

export const Analytics = ({ title }: AnalyticsProps) => {
  return (
    <>
      {/* Page Title */}
      <div className="mb-8">
        <h1 className="text-2xl font-semibold logo-font-bebas text-primary-darkest">{title}</h1>
        <p className="text-sm text-gray-500 mt-2 font-regular-montserrat">Track your AI Studio performance and insights</p>
      </div>

      {/* Main Content Grid */}
      <div className="page-grid">

        {/* Left Column - Charts & Metrics */}
        <div className="space-y-6">

          {/* Overview Stats */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 mb-8">
            {[
              { label: 'Total Views', value: '24.5K', change: '+12%', color: 'text-green-600' },
              { label: 'Avg Session', value: '4m 32s', change: '+5%', color: 'text-green-600' },
              { label: 'Conversion Rate', value: '3.2%', change: '-0.8%', color: 'text-red-600' },
            ].map((stat, idx) => (
              <div key={idx} className="card p-6 shadow-sm border border-purple-light bg-white">
                <p className="text-sm text-gray-500 font-regular-montserrat mb-2">{stat.label}</p>
                <div className="flex items-baseline gap-3">
                  <span className="text-3xl font-bold logo-font-permanent text-primary-darkest">{stat.value}</span>
                  <span className={`text-sm font-medium ${stat.color}`}>{stat.change}</span>
                </div>
              </div>
            ))}
          </div>

          {/* Traffic Sources Chart */}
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
                    <span className="text-gray-500">{item.percentage}%</span>
                  </div>
                  <div className="w-full bg-purple-100 rounded-full h-2.5">
                    <div
                      className={`${item.color} h-2.5 rounded-full transition-all`}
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
              {[
                { action: 'New upload processed', time: '2 hours ago', icon: '📤' },
                { action: 'AI analysis completed', time: '5 hours ago', icon: '✨' },
                { action: 'Template generated', time: '1 day ago', icon: '🎨' },
                { action: 'User session started', time: '1 day ago', icon: '👤' },
              ].map((activity, idx) => (
                <div key={idx} className="flex items-center gap-4 p-3 border border-purple-200 rounded-lg hover:bg-purple-50 transition-all">
                  <span className="text-xl">{activity.icon}</span>
                  <div className="flex-1">
                    <p className="text-sm font-medium text-primary-darkest">{activity.action}</p>
                    <p className="text-xs text-gray-400">{activity.time}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>

        </div>

        {/* Right Column - Growth & Insights */}
        <div className="space-y-6">

          {/* Growth Chart Placeholder */}
          <div className="card p-6 shadow-sm border border-purple-light bg-white/50">
            <h3 className="font-semibold text-lg text-primary-darkest logo-font-bebas mb-4">Growth Overview</h3>

            <div className="growth-preview rounded-lg flex items-center justify-center">
              <div className="text-center">
                <svg className="w-16 h-16 mx-auto text-primary-darkest mb-4" fill="none" viewBox="0 0 24 24" stroke="currentColor">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth={1.5} d="M13 7h8m0 0v8m0-8l-8 8-4-4-6 6" />
                </svg>
                <p className="text-sm text-gray-500 font-regular-montserrat">Growth chart visualization</p>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3 text-center">
              <div className="p-3 bg-purple-50 rounded-lg">
                <p className="text-xs text-gray-500 mb-1">Monthly Views</p>
                <p className="text-lg font-bold logo-font-bebas text-primary-darkest">+24%</p>
              </div>
              <div className="p-3 bg-purple-50 rounded-lg">
                <p className="text-xs text-gray-500 mb-1">New Users</p>
                <p className="text-lg font-bold logo-font-bebas text-primary-darkest">+18%</p>
              </div>
            </div>
          </div>

          {/* Top Templates */}
          <div className="card p-6 shadow-sm border border-purple-light bg-white/50">
            <h3 className="font-semibold text-lg text-primary-darkest logo-font-bebas mb-4">Top Templates</h3>

            <div className="space-y-2">
              {[
                { name: 'Social Post', views: '12.5K' },
                { name: 'Blog Header', views: '8.3K' },
                { name: 'Product Banner', views: '6.7K' },
              ].map((template, idx) => (
                <button
                  key={idx}
                  className="w-full flex items-center justify-between p-3 border border-purple-200 rounded-lg hover:border-primary-500 hover:bg-primary-50 transition-all text-left group"
                >
                  <div>
                    <p className="text-sm font-medium text-primary-darkest group-hover:text-primary-700">{template.name}</p>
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
