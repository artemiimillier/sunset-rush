import {build} from 'esbuild'
import {createHash} from 'node:crypto'
import fs from 'node:fs'

const raw = path => fs.readFileSync(path,'utf8')
const read = async input => (await build({
  entryPoints:['src/'+input],bundle:true,format:'iife',
  target:'es2020',minify:true,write:false,loader:{'.webp':'dataurl','.woff2':'dataurl'},legalComments:'none'
})).outputFiles[0].text
const [style,js] = await Promise.all([read('style.css'),read('main.js')])
const credits = ['three','@fontsource-variable/rubik','@fontsource-variable/unbounded','@fontsource-variable/golos-text']
  .map(p=>p+'\n'+raw('node_modules/'+p+'/LICENSE')).join('\n\n')
const page = (raw('src/head.txt')+raw('src/index.html'))
  .replace('/*STYLE*/',()=>style)
  .replace('/*GAME*/',()=>js.replace(/<\/script/gi,'<\\/script'))
  .replace('CREDITS',()=>credits)
fs.mkdirSync('dist',{recursive:true})
const install = `<link rel="manifest" href="./manifest.webmanifest">
<link rel="apple-touch-icon" sizes="180x180" href="./apple-touch-icon.png">
<meta name="mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-title" content="Sunset Rush">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
<script>
if (isSecureContext && /^https?:$/.test(location.protocol) && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js', {scope:'./', updateViaCache:'none'})
      .catch(error => console.warn('Офлайн-запуск недоступен', error))
  }, {once:true})
}
</script>`
fs.writeFileSync('dist/index.html',page.replace('<!--INSTALL-->',()=>install))
const files = ['manifest.webmanifest','apple-touch-icon.png','icon-192.png','icon-512.png','maskable-512.png']
for (const file of files) fs.copyFileSync('pwa/'+file,'dist/'+file)
const assets = ['index.html',...files]
const worker = raw('pwa/sw.js').replace('__ASSETS__',JSON.stringify(assets))
const hash = createHash('sha256').update(worker)
for (const file of assets) hash.update(fs.readFileSync('dist/'+file))
const version = hash.digest('hex').slice(0,20)
fs.writeFileSync('dist/sw.js',worker.replace('__BUILD__',version))
console.log('Sunset Rush · '+version)
