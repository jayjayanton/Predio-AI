import test from 'node:test';
import assert from 'node:assert/strict';
import {territorialFileError,territorialForm,completedResults,layerMetric} from '../src/territorialWorkflow.js';
test('validates per-file and total limits',()=>{
 const file=(size=100,name='irm.pdf')=>({size,name});
 assert.equal(territorialFileError([file(),file()]),'');
 assert.match(territorialFileError(Array(6).fill(file())),/5/);
 assert.match(territorialFileError([file(11*1024*1024),file(11*1024*1024),file(11*1024*1024)]),/30 MB/);
 assert.match(territorialFileError([file(0)]),/vacío/);
 assert.match(territorialFileError([file(100,'not.txt')]),/PDF/);
});
test('form sends all files in order and project once',()=>{
 const a=new Blob(['a']),b=new Blob(['b']);
 const form=territorialForm([a,b],'housing');
 assert.equal(form.getAll('files').length,2);
 assert.equal(form.get('project'),'housing');
 assert.equal(form.get('example'),'false');
 assert.equal(territorialForm([],'housing',true).get('example'),'true');
});
test('keeps partial failures and pending entries out of completed result list',()=>{
 const r={layers:[{key:'slope',metrics:{slope_median_pct:0}}]};
 const done=completedResults({entries:[{status:'completed',result:r,index:1},{status:'failed'},{status:'processing'},{status:'completed'}]});
 assert.equal(done.length,1);assert.equal(done[0].index,1);
 assert.equal(layerMetric(r,'slope','slope_median_pct'),0);
 assert.equal(layerMetric(r,'geology','hits'),null);
});
