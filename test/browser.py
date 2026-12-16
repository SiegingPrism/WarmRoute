from playwright.sync_api import sync_playwright
with sync_playwright() as p:
 b=p.chromium.launch(executable_path='/usr/bin/chromium',args=['--no-sandbox'])
 for width in [1360,390]:
  t=b.new_page(viewport=dict(width=width,height=900))
  t.on('pageerror',lambda e:print(e))
  t.set_default_timeout(2500)
  t.goto('http://localhost:3001',wait_until='domcontentloaded')
  t.locator('#launch').click()
  for i in range(5):
   t.locator('#advance').click()
   t.wait_for_function('i=>step===i',arg=i+1)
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
