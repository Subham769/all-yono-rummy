const { app, initOnce } = require('../server');

module.exports = async (req, res) => {
  try {
    await initOnce();
    return app(req, res);
  } catch (err) {
    console.error('[VERCEL] Startup error:', err.message);
    res.status(500).json({
      error: 'Database configuration error. Set SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, and SESSION_SECRET in Vercel Environment Variables.',
    });
  }
};
