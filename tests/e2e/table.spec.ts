import {test,expect} from './fixture'
test('home opens a table and About explains both languages',async({page})=>{
 await page.goto('/')
 await page.getByRole('link',{name:'About',exact:true}).click({timeout:3000})
 await expect(page.getByRole('heading',{name:'About Guandan'})).toBeVisible()
 await page.getByRole('button',{name:'中文'}).click()
 await expect(page.getByRole('heading',{name:'规则',exact:true})).toBeVisible()
 await page.goto('/');await expect(page.locator('html')).toHaveAttribute('lang','zh-CN')
 await page.getByRole('button',{name:'English'}).click()
 await page.getByRole('textbox',{name:'Display name'}).fill('Robin')
 await page.getByRole('button',{name:'Start a table with three bots'}).click()
 await expect(page.getByRole('region',{name:'your hand'}).getByRole('button')).toHaveCount(27)
})
for(const width of [390,1280])test('play a whole hand with three bots at width '+width,async({page,request})=>{
 const a=await (await request.post('/test/tables',{data:{seats:['open','bot','bot','bot'],firstLeader:0,botDelayMs:10}})).json()
 await request.post('/test/tables/'+a.tableId+'/start')
 await page.setViewportSize({width,height:width===390?844:720})
 const socketEvent=page.waitForEvent('websocket')
 await page.goto('/play/'+a.tableId+'?token='+a.seatTokens[0])
 const socket=await socketEvent
 const submit=async(name:string)=>{
   const frame=socket.waitForEvent('framereceived');await button(name).click();await frame
 }
 const region=(name:string)=>page.getByRole('region',{name,exact:true})
 const box=async(name:string)=>(await region(name).boundingBox())!
 const hand=region('your hand')
 await expect(hand.getByRole('button')).toHaveCount(27)
 const positions=await Promise.all(['partner','previous opponent','next opponent','you','your hand'].map(box))
 const [top,left,right,bottom,h]=positions
 expect(top.y).toBeLessThan(left.y);expect(bottom.y).toBeGreaterThan(right.y)
 expect(left.x+left.width/2).toBeLessThan(top.x+top.width/2);expect(right.x+right.width/2).toBeGreaterThan(bottom.x+bottom.width/2)
 if(width===390){expect(left.x).toBeLessThanOrEqual(12);expect(h.x).toBeLessThanOrEqual(12)}
 const button=(name:string)=>page.getByRole('button',{name,exact:true})
 await button('Hint').click()
 const selected=await hand.getByRole('button',{pressed:true}).count()
 expect(selected).toBeGreaterThan(0)
 await button('中文').click();await expect(region('我的手牌').getByRole('button',{pressed:true})).toHaveCount(selected)
 await button('English').click();await submit('Play')
 await expect.poll(()=>hand.getByRole('button').count()).toBeLessThan(27)
 expect(await box('your hand')).toEqual(h)
 const status=page.getByRole('status',{name:'turn',exact:true})
 for(let turn=0;turn<120;turn++){
   await expect(status).toHaveText(/Your turn|Hand over/)
   if(await status.innerText()==='Hand over')break
   await button('Hint').click()
   await submit(await button('Play').isEnabled()?'Play':'Pass')
 }
 await expect(status).toHaveText('Hand over')
})
test('Chinese type is available on systems without CJK fonts',async({page})=>{
 await page.goto('/about');await page.getByRole('button',{name:'中文'}).click()
 const count=await page.evaluate(async()=>(await document.fonts.load('16px "Table Chinese"','掼蛋')).length)
 expect(count).toBeGreaterThan(0)
})
test('leader hears the clock again and short-clock warnings remain visible to both seats',async({page,context,request})=>{
 const a=await (await request.post('/test/tables',{data:{seats:Array(4).fill('open'),firstLeader:0,clockSeconds:.6}})).json()
 const viewer=await context.newPage()
 await page.addInitScript(()=>{
   const original=AudioContext.prototype.createOscillator
   ;(window as any).beeps=0
   AudioContext.prototype.createOscillator=function(){(window as any).beeps++;return original.call(this)}
 })
 const url=(s:number)=>'/play/'+a.tableId+'?token='+a.seatTokens[s]
 await Promise.all([page.goto(url(0)),viewer.goto(url(1))])
 await page.getByRole('region',{name:'your hand'}).click()
 await request.post('/test/tables/'+a.tableId+'/start')
 await expect(viewer.getByRole('alert')).toContainText('waiting for previous opponent')
 await expect(page.getByRole('timer')).toHaveText('0')
 await expect.poll(()=>page.evaluate(()=>(window as any).beeps)).toBeGreaterThanOrEqual(2)
 await page.reload();await expect(page.getByRole('timer')).toHaveText('0')
 await page.getByRole('button',{name:'Hint',exact:true}).click()
 await page.getByRole('button',{name:'Play',exact:true}).click()
 const alert=page.getByRole('alert')
 await expect(alert).toContainText('next opponent passed')
 await expect(alert).toContainText('partner passed')
 await expect(alert).toContainText('next opponent passed',{timeout:250})
})
