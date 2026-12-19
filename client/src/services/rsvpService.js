import axios from 'axios';
import { resolveApiBaseUrl } from '../utils/apiUrl';

const apiClient = axios.create({
  baseURL: resolveApiBaseUrl(),
  headers: { 'Content-Type': 'application/json' },
  timeout: 25000,
});

function isRetryableError(err) {
  const status = err?.response?.status;
  return !err?.response || status === 500 || status === 502 || status === 503 || status === 504;
}

async function withTransientRetry(fn) {
  try {
    return await fn();
  } catch (err) {
    if (isRetryableError(err)) {
      await new Promise((resolve) => window.setTimeout(resolve, 450));
      return await fn();
    }
    throw err;
  }
}

function mapAxiosError(error) {
  let code = 'SERVER';
  if (error.response?.status === 423 || error.response?.data?.code === 'RSVP_LOCKED') {
    code = 'RSVP_LOCKED';
  } else if (error.response?.status === 400 && /name/i.test(error.response?.data?.message || '')) {
    code = 'VALIDATION_NAME';
  } else if (error.code === 'ECONNABORTED') {
    code = 'TIMEOUT';
  } else if (axios.isAxiosError(error) && !error.response) {
    code = 'NETWORK';
  }
  return Object.assign(new Error(code), { code });
}

export const rsvpService = {
  async submitRSVP(data) {
    try {
      const response = await withTransientRetry(() => apiClient.post('/api/rsvp', data));
      if (response.data?.success === true && response.data.confirmation?.id) {
        return response.data;
      }
      throw new Error('SERVER');
    } catch (error) {
      throw mapAxiosError(error);
    }
  },

  async getMyPersonalizedRsvp({
    side = 'bride',
    inviteId = '',
    rsvpId = '',
    fullName = '',
    sideId = '',
    sideLabel = '',
  } = {}) {
    const cleanSide = side === 'groom' ? 'groom' : 'bride';
    const cleanId = String(rsvpId || '').trim();
    const cleanFullName = String(fullName || '').trim();
    const cleanSideId = String(sideId || '').trim();
    const cleanSideLabel = String(sideLabel || '').trim();

    if (!inviteId && !cleanId && !cleanFullName) {
      return { success: true, locked: false, rsvp: null };
    }

    const params = {
      side: cleanSide,
      ...(inviteId
        ? { inviteId }
        : {
            ...(cleanId ? { id: cleanId } : {}),
            ...(cleanFullName ? { fullName: cleanFullName } : {}),
            ...(cleanSideId ? { sideId: cleanSideId } : {}),
            ...(cleanSideLabel ? { sideLabel: cleanSideLabel } : {}),
          }),
    };

    const response = await apiClient.get('/api/rsvp/mine', { params });
    return response.data;
  },

  async updateMyPersonalizedRsvp(data) {
    try {
      let response;
      try {
        response = await withTransientRetry(() => apiClient.post('/api/rsvp/mine/update', data));
      } catch (err) {
        const status = err?.response?.status;
        if (status === 401 || status === 404 || status === 405) {
          response = await withTransientRetry(() => apiClient.put('/api/rsvp/mine', data));
        } else {
          throw err;
        }
      }
      if (response.data?.success === true && response.data.confirmation?.id) {
        return response.data;
      }
      throw new Error('SERVER');
    } catch (error) {
      throw mapAxiosError(error);
    }
  },

  async undoMyPersonalizedRsvp({
    side = 'bride',
    inviteId = '',
    rsvpId = '',
    fullName = '',
    sideId = '',
    sideLabel = '',
  } = {}) {
    try {
      const cleanSide = side === 'groom' ? 'groom' : 'bride';
      const cleanId = String(rsvpId || '').trim();
      const cleanFullName = String(fullName || '').trim();
      const cleanSideId = String(sideId || '').trim();
      const cleanSideLabel = String(sideLabel || '').trim();

      const payload = {
        invitationType: cleanSide,
        ...(inviteId ? { inviteId } : {}),
        ...(cleanId ? { id: cleanId } : {}),
        ...(cleanFullName ? { fullName: cleanFullName } : {}),
        ...(cleanSideId ? { sideId: cleanSideId } : {}),
        ...(cleanSideLabel ? { sideLabel: cleanSideLabel } : {}),
      };

      let response;
      try {
        // Use standard POST so proxies/CDNs/mobile WebViews never strip or reject DELETE bodies
        response = await withTransientRetry(() => apiClient.post('/api/rsvp/mine/undo', payload));
      } catch (err) {
        const status = err?.response?.status;
        if (status === 401 || status === 404 || status === 405) {
          // Fallback to bodyless DELETE with query params only
          response = await withTransientRetry(() =>
            apiClient.delete('/api/rsvp/mine', {
              params: {
                side: cleanSide,
                ...(inviteId ? { inviteId } : {}),
                ...(cleanId ? { id: cleanId } : {}),
                ...(cleanFullName ? { fullName: cleanFullName } : {}),
                ...(cleanSideId ? { sideId: cleanSideId } : {}),
                ...(cleanSideLabel ? { sideLabel: cleanSideLabel } : {}),
              },
            })
          );
        } else {
          throw err;
        }
      }

      if (response.data?.success === true) {
        return response.data;
      }
      throw new Error('SERVER');
    } catch (error) {
      throw mapAxiosError(error);
    }
  },

  async getPublicSideWishes({ side = 'bride', language = 'vi' } = {}) {
    const response = await apiClient.get('/api/rsvp/wishes', {
      params: {
        side: side === 'groom' ? 'groom' : 'bride',
        lang: language || 'vi',
      },
    });
    return {
      locked: Boolean(response.data?.locked),
      wishes: Array.isArray(response.data?.wishes) ? response.data.wishes : [],
    };
  },
};

export default rsvpService;
