import axios from 'axios';
import { resolveApiBaseUrl } from '../utils/apiUrl';

const apiClient = axios.create({
  baseURL: resolveApiBaseUrl(),
  headers: { 'Content-Type': 'application/json' },
  timeout: 25000,
});

export const rsvpService = {
  async submitRSVP(data) {
    try {
      let response;
      try {
        response = await apiClient.post('/api/rsvp', data);
      } catch (err) {
        const status = err?.response?.status;
        if (!err?.response || status === 502 || status === 503 || status === 504) {
          response = await apiClient.post('/api/rsvp', data);
        } else {
          throw err;
        }
      }
      if (response.data?.success === true && response.data.confirmation?.id) {
        return response.data;
      }
      throw new Error('SERVER');
    } catch (error) {
      let code = 'SERVER';
      if (error.response?.status === 400 && /name/i.test(error.response?.data?.message || '')) {
        code = 'VALIDATION_NAME';
      } else if (error.code === 'ECONNABORTED') {
        code = 'TIMEOUT';
      } else if (axios.isAxiosError(error) && !error.response) {
        code = 'NETWORK';
      }
      throw Object.assign(new Error(code), { code });
    }
  },
};

export default rsvpService;
