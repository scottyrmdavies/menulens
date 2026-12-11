// GET /api/health
import { healthStatus } from '../../server/scan.js';

export default async () => Response.json(healthStatus());
