import test from 'node:test';
import assert from 'node:assert/strict';
import {detectRosterTable} from '../src/data/rosterFile.ts';
import {previewTeam} from '../src/core/teamImport.ts';

test('one identity can appear in multiple service groups without multiple profiles',()=>{
 const t=detectRosterTable([['Employee ID','Employee Name','Official Email','Department','Designation','Reporting Manager'],
 ['TEST-A','Lead','lead@example.com','SEO','Lead',''],['TEST-B','Staff','staff@example.com','SEO','Analyst','Lead']]);
 t.allocations=detectRosterTable([['Employee ID','Service Group'],['test-b','SEO'],[' TEST-B ','Content'],['TEST-B','seo']]);
 const result=previewTeam(t);
 assert.deepEqual(result.problems,[]);
 assert.equal(result.rows.length,2);assert.equal(result.rows[1].managerKey,'test-a');
 assert.deepEqual(result.rows[1].serviceGroups,['SEO','Content']);
 t.rows[0][5]='Staff';
 assert.ok(previewTeam(t).problems.some(p=>p.includes('cycle')));
 t.rows[0][2]='Staff@Example.com';
 assert.ok(previewTeam(t).problems.some(p=>p.includes('duplicate')));
});
