const { handleAdminSession } = require('../lib/adminAuth');

exports.handler = function (event) {
  return handleAdminSession(event, event.headers?.['x-nf-client-connection-ip']);
};
