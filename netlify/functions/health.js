const { query } = require('../lib/db');
const { preflightResponse, jsonResponse } = require('../lib/netlifyBackend');

const ALLOWED_METHODS = 'GET, OPTIONS';

exports.handler = async function (event) {
  if (event.httpMethod === 'OPTIONS') return preflightResponse(ALLOWED_METHODS);

  let database = 'ready';
  try {
    await query(`SELECT id FROM wedding_cms_settings LIMIT 1`);
  } catch (error) {
    database = error.code === 'DATABASE_NOT_CONFIGURED' ? 'not-configured' : 'unavailable';
  }

  return jsonResponse(database === 'ready' ? 200 : 503, {
    status: database === 'ready' ? 'ok' : 'unavailable',
    service: 'wedding-invitation-api',
    persistentStorage: 'neon',
    database,
    makeWebhookConfigured: Boolean(process.env.MAKE_WEBHOOK_URL),
  }, ALLOWED_METHODS);
};
