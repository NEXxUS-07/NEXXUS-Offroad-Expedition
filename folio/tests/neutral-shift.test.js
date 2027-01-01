import test from 'node:test'
import assert from 'node:assert/strict'
import {ride} from './ride.mjs'
for (const car of ['ridge','s70','runner','s79']) {
  for (const [before,after,expected] of [['N','A',1],['A','N',0],['N','R',-1]]) {
    test(car+' test helper supplies current drive command '+before+' to '+after,()=>{
      const rig=ride(car,before)
      rig.trail.gear=after
      const original=rig.box.update.bind(rig.box)
      const seen=[]
      rig.box.update=(dt,input)=>{seen.push(input.gas);return original(dt,input)}
      rig.go(1/60,{foot:1})
      assert.deepEqual(seen,[expected])
    })
  }
}
