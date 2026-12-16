import { accountApi, accountConfig, validAccessToken } from './authClient.ts';
import { operationId } from '../core/operations.ts';
import type { Collection, Command, FileCategory, OperationRow } from '../core/operations.ts';
import { AppError } from './store.ts';

export function operationalRepository(agency: string) {
  function endpoint(project?: string) {
    if (!accountConfig().operations || !operationId.test(agency) || (project !== undefined && !operationId.test(project)))
      throw new AppError('Operational storage is unavailable.');
    const q = new URLSearchParams({ agency });
    if (project) q.set('project', project);
    return q;
  }
  async function list(collection: Collection, options: { project?: string; offset?: number; limit?: number; kind?: string; mine?: boolean } = {}) {
    const q = endpoint(options.project);
    q.set('collection',collection);
    if (options.offset) q.set('offset', String(options.offset));
    if (options.limit) q.set('limit', String(options.limit));
    if (options.kind) q.set('kind',options.kind);
    if (options.mine) q.set('mine','true');
    return (await accountApi<{result: OperationRow[]}>('/operations?' + q)).result;
  }
  async function write(command: Command, data: Record<string, unknown>, project?: string) {
    return (await accountApi<{result: string}>('/operations?' + endpoint(project), {
      method: 'POST', body: { command, data },
    })).result;
  }
  async function transfer(project: string, category: FileCategory, id: string, file?: Blob) {
    endpoint(project);
    const cfg = accountConfig();
    const token = await validAccessToken();
    if (!['contract','evidence','invoice','receipt'].includes(category)) throw new AppError('Invalid file category.');
    if (!token || !cfg.anonKey || !cfg.supabaseUrl || !operationId.test(id)) throw new AppError('Sign in to access files.');
    const key = [agency,project,category,id].map(encodeURIComponent).join('/');
    const res = await fetch(cfg.supabaseUrl + '/storage/v1/object/' + (file ? '' : 'authenticated/') + 'sutram-operations/' + key, {
      method: file ? 'POST' : 'GET', cache: 'no-store', redirect: 'error',
      headers: { Authorization: 'Bearer ' + token, apikey: cfg.anonKey,
        ...(file ? { 'Content-Type': file.type, 'x-upsert': 'false' } : {}) },
      body: file,
    });
    if (!res.ok) throw new AppError('Private file transfer failed.');
    return res;
  }
  return {
    list, write,
    createProject: (client_id: string, name: string) => write('project', { client_id, name }),
    setStatus: (project: string, status: 'draft'|'active'|'hold'|'archived') => write('status', { status }, project),
    async upload(project: string, category: FileCategory, file: Blob) {
      if (!['application/pdf','image/png','image/jpeg'].includes(file.type) || !file.size || file.size > 26214400)
        throw new AppError('Choose a PDF, PNG or JPEG up to 25 MB.');
      const id = await write('reserve', { category }, project);
      await transfer(project,category,id,file);
      return id;
    },
    async download(project: string, category: FileCategory, id: string) {
      return (await transfer(project,category,id)).blob();
    },
  };
}
