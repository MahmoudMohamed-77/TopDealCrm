import {
  getServiceAccountEmail,
  isServiceAccountConfigured,
} from '../../server/googleServiceAccount.js';
import { sendJson, type VercelReq, type VercelRes } from '../_http.js';

export default function handler(_req: VercelReq, res: VercelRes) {
  res.setHeader('Cache-Control', 'no-store');
  sendJson(res, 200, { configured: isServiceAccountConfigured(), email: getServiceAccountEmail() });
}
