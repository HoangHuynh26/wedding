 const express = require('express');
const cors = require('cors');
const morgan = require('morgan');
const config = require('./config/env');
const { notFoundHandler, errorHandler } = require('./middlewares/errorHandler');
const cms = require('../../netlify/functions/cms');
const rsvp = require('../../netlify/functions/rsvp');
const health = require('../../netlify/functions/health');
const { handleAdminSession } = require('../../netlify/lib/adminAuth');

const app = express();

app.use(cors({
  origin: '*',
  methods: ['GET', 'POST', 'PUT', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Admin-Pin'],
}));
app.use(express.json({ limit: '6mb' }));
app.use(express.urlencoded({ extended: true }));

if (config.nodeEnv !== 'test') {
  app.use(morgan('dev'));
}

// Use the same handlers for local Vite and Netlify.
function adapt(handler) {
  return async (req, res, next) => {
    try {
      const response = await handler({
        httpMethod: req.method,
        path: req.originalUrl.split('?')[0],
        headers: req.headers,
        queryStringParameters: req.query,
        body: req.body ? JSON.stringify(req.body) : '',
      }, req.ip);
      res.set(response.headers).status(response.statusCode).send(response.body);
    } catch (error) {
      next(error);
    }
  };
}

app.use('/api/admin/session', adapt(handleAdminSession));
app.use('/api/cms', adapt(cms.handler));
app.use('/api/rsvp', adapt(rsvp.handler));
app.get('/api/health', adapt(health.handler));

app.use(notFoundHandler);
app.use(errorHandler);

module.exports = app;
