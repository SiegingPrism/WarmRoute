from playwright.sync_api import sync_playwright
with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
 for width in [1360,390]:
  t=b.new_page(viewport=dict(width=width,height=900))
  t.on('pageerror',lambda e:print(e))
  t.set_default_timeout(2500)
  t.goto('http://localhost:3001/operations.html',wait_until='domcontentloaded')
  t.locator('#launch').click()
  for i in range(5):
   t.locator('#advance').click()
   t.wait_for_function('i=>step===i',arg=i+1)
  assert t.evaluate("document.body.scrollWidth") <= width
  print(t.locator('#scenario').inner_text(),t.evaluate('document.body.scrollWidth'))
  t.get_by_text('Exit demo').click()
  t.get_by_text('286').first.wait_for()
  if width==1360:
   t.get_by_text('Manage').first.click()
   t.get_by_text('Shelter no longer').click()
  t.get_by_text('Redirect needed').first.wait_for()
  t.get_by_text('Manage').first.click()
  assert t.locator('form .primary').count()==0
  t.close()
 t=b.new_page(viewport=dict(width=390,height=844))
 t.goto('http://localhost:3001/operations.html',wait_until='domcontentloaded')
 t.wait_for_function('sites.length>0')
 t.evaluate("""async()=>{setQueue([{op:'claim',a:0,b:4,n:999,user:'Asha'}]);await flushQueue();await flushQueue()}""")
 assert t.evaluate('getQueue().length===1&&getQueue()[0].conflict')
 assert t.locator('#reviewSync').is_visible()
 t.on('dialog',lambda dialog:dialog.accept())
 t.locator('#reviewSync').click()
 assert t.evaluate('getQueue().length===0')
 print('Offline conflict retained and reviewed')
