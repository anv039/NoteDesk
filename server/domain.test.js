import test from 'node:test';
import assert from 'node:assert/strict';
import {cleanText,isPrediction,rank,validLabels} from './domain.js';
test('rejects missing, whitespace and oversized text',()=>{
  for(const v of [null,{},'   ','x'.repeat(2001)]) assert.equal(cleanText(v),null);
  assert.equal(cleanText('  demo  '),'demo');
});
test('rejects unsupported labels and non-finite scores',()=>{
  assert.equal(validLabels('soon','results'),false);
  assert.equal(isPrediction({priority:'urgent',category:'results',score:NaN,version:'v',flagged:false}),false);
});
test('unknowns require review and are visible in first queue band',()=>{
  const p={priority:null,category:null,score:null,version:'unavailable',flagged:true};
  assert.ok(isPrediction(p)); assert.equal(rank(p),0);
  assert.equal(isPrediction({...p,flagged:false}),false);
  assert.equal(rank({flagged:false,priority:'routine'}),2);
});
