import test from 'node:test'
import assert from 'node:assert/strict'
import {once} from 'node:events'
import WebSocket from 'ws'
import {createApp} from '../../src/server.ts'
import {deck} from '../../src/rules/cards.ts'
async function server(t:any,testMode=true){
 const app=createApp(testMode);app.server.listen(0,'127.0.0.1');await once(app.server,'listening')
 t.after(()=>app.close())
 const base='http://127.0.0.1:'+app.server.address().port
 const post=(path:string,body={})=>fetch(base+path,{method:'POST',body:JSON.stringify(body)})
 const create=async(opts={})=>(await post('/test/tables',{seats:Array(4).fill('open'),firstLeader:0,...opts})).json()
 async function connect(token:string){
  const ws=new WebSocket(base.replace('http','ws')+'/ws?token='+token)
  const messages:any[]=[], waiters:((s:any)=>void)[]=[]
  ws.on('message',raw=>{const state=JSON.parse(raw.toString());const waiter=waiters.shift();if(waiter)waiter(state);else messages.push(state)})
  const next=()=>messages.length?Promise.resolve(messages.shift()):new Promise<any>(resolve=>waiters.push(resolve))
  return {ws,next,send:(msg:any)=>ws.send(JSON.stringify(msg))}
 }
 return {base,post,create,connect}
}
test('two live tables, private snapshots, validation order and reconnect', {timeout:8000},async t=>{
 const {base,post,create,connect}=await server(t)
 assert.deepEqual(await (await fetch(base+'/health')).json(),{ok:true})
 const [a,b]=await Promise.all([create({deck:deck()}),create()])
 const [p,q,r]=await Promise.all([connect(a.seatTokens[0]),connect(a.seatTokens[1]),connect(b.seatTokens[0])])
 for(const peer of [p,q,r]) assert.equal((await peer.next()).phase,'waiting')
 for(const tbl of [a,b])assert.equal((await post('/test/tables/'+tbl.tableId+'/start')).status,200)
 const s=await p.next();assert.equal(s.hand.length,27);assert.equal((await r.next()).tableId,b.tableId);await q.next()
 p.ws.send('{');assert.equal((await p.next()).code,'badMessage')
 q.send({type:'play',cards:['?']});assert.equal((await q.next()).code,'notYourTurn')
 p.send({type:'play',cards:['?']});assert.equal((await p.next()).code,'badCards')
 p.send({type:'pass'});assert.equal((await p.next()).code,'illegal')
 p.send({type:'play',cards:[s.hand[0]]});assert.equal((await p.next()).turn,1)
 const other=await q.next();assert.equal(other.cardsLeft[0],26);assert.ok(!('hands' in other))
 p.ws.close();const re=await connect(a.seatTokens[0]);assert.equal((await re.next()).hand.length,26)
 const unknown=new WebSocket(base.replace('http','ws')+'/ws?token=bad');await once(unknown,'close')
})
test('leader waits on expiry, follower automatically passes', {timeout:5000},async t=>{
 const {post,create,connect}=await server(t)
 const a=await create({clockSeconds:.12});const p=await connect(a.seatTokens[0]);await p.next()
 await post('/test/tables/'+a.tableId+'/start');const start=await p.next()
 assert.deepEqual((await p.next()).timeout,{seat:0,action:'wait'})
 p.send({type:'play',cards:[start.hand[0]]});assert.equal((await p.next()).timeout,null)
 assert.deepEqual((await p.next()).timeout,{seat:1,action:'pass'})
})
test('four bots play full match through successive requested deals', {timeout:30000},async t=>{
 const {post,create}=await server(t)
 const a=await create({seats:Array(4).fill('bot'),levels:['A','A'],botDelayMs:0})
 assert.deepEqual(a.seatTokens,[null,null,null,null])
 assert.equal((await post('/test/tables/'+a.tableId+'/deck',{deck:deck()})).status,200)
 assert.equal((await post('/test/tables/'+a.tableId+'/start')).status,200)
 await new Promise(r=>setTimeout(r,800))
 assert.equal((await post('/test/tables/'+a.tableId+'/start')).status,409)
})
test('public table starts with three bots and test paths require test mode',async t=>{
 const {base,post,connect}=await server(t,false)
 assert.equal((await post('/test/tables')).status,404)
 const a=await (await post('/api/practice',{displayName:'Lin'})).json()
 const p=await connect(a.seatToken);const s=await p.next()
 assert.equal(s.names[0],'Lin');assert.equal(s.phase,'play');assert.equal(s.seat,0)
 assert.equal((await fetch(base+'/missing')).status,404)
})
