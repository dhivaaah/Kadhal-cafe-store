/** The existing storefront lives in /public/index.html and is served at "/", same origin as the API. */
const noindex = [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }, { key: 'Cache-Control', value: 'no-store' }];
const nextConfig = {
  poweredByHeader: false,
  async rewrites() {
    return { beforeFiles: [{ source: '/', destination: '/index.html' }] };
  },
  async headers() {
    return [
      { source: '/admin', headers: noindex },
      { source: '/api/admin/:path*', headers: noindex },
    ];
  },
};
export default nextConfig;
