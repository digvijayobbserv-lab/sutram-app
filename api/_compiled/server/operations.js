import { collections, commands, operationId } from '../src/core/operations.js';

                                                                        
const reply = (status        , body         ) =>
  Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });

// The transport is bound to a verified user token. No service-role fallback.
export async function operations(req         , body                         , send           , actor        ) {
  const q = new URL(req.url).searchParams;
  const agency = q.get('agency') || '';
  const project = q.get('project');
  const bad = () => reply(400, { error: 'Invalid operations request.' });
  if (!operationId.test(agency) || (project !== null && !operationId.test(project))) return bad();
  let res          ;
  if (req.method === 'GET') {
    const table = collections.find(x => x === q.get('collection'));
    const offset = q.get('offset') || '0';
    if (!table || !/^\d{1,7}$/.test(offset)) return bad();
    const reqLimit = Number(q.get('limit') || 100);
    const limit = String(Number.isInteger(reqLimit) && reqLimit >= 1 && reqLimit <= 500 ? reqLimit : 100);
    const filters = new URLSearchParams({ agency_id: 'eq.' + agency, limit, offset,
      order: table === 'balances' ? 'id.asc' : 'created_at.desc,id.asc' });
    if (project) filters.set(table === 'projects' ? 'id' : 'project_id', 'eq.' + project);
    if (table === 'work' && q.get('kind')) {
      const kind = q.get('kind') ;
      if (!/^[a-z_]{1,32}$/.test(kind)) return bad();
      filters.set('kind','eq.' + kind);
      if (q.get('mine') === 'true') filters.set('assignee','eq.' + actor);
    }
    res = await send('/rest/v1/op_' + table + '?' + filters, { method: 'GET' });
  } else if (req.method === 'POST') {
    const cmd = commands.find(x => x === body.command);
    const d = body.data;
    if (!cmd || (cmd === 'project') !== (project === null) || !d || typeof d !== 'object' || Array.isArray(d)) return bad();
    res = await send('/rest/v1/rpc/op_command', { method: 'POST', body: JSON.stringify({ a: agency, p: project, cmd, d }) });
  } else return reply(405, { error: 'Unsupported method.' });
  if (res.ok) return reply(200, { result: await res.json() });
  const failure = await res.json().catch(() => ({}));
  if (res.status === 401 || res.status === 403 || failure.code === '42501') return reply(403, { error: 'Access denied.' });
  if (failure.code === 'P0001') {
    if (failure.message === 'Access denied') return reply(403, { error: 'Access denied.' });
    return reply(409, { error: failure.message === 'Active project limit reached'
      ? 'Active project limit reached.' : 'The requested operation is not permitted in the current state.' });
  }
  if (/^(22|23|P0002)/.test(failure.code)) return reply(409, { error: 'Check the values, references and existing records.' });
  return reply(503, { error: 'Operational storage is unavailable.' });
}


//# sourceURL=server\operations.ts