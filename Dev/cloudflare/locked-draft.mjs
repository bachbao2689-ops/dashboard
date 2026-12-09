// The full frontend is uploaded as an inactive version while the production
// API and authorization are being ported.
export default {
  fetch() {
    return new Response('Dashboard draft is offline.', {
      status: 503,
      headers: { 'Cache-Control': 'no-store', 'Content-Type': 'text/plain; charset=utf-8' },
    });
  },
};
