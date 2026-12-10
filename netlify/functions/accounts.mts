import { handleAccounts } from '../../server/accounts.ts';

export default async (req: Request): Promise<Response> => handleAccounts(req);

export const config = { path: '/api/accounts/*' };
