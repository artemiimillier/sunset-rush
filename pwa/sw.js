// Only cache the public, versioned game files. User photos are blob URLs
// kept in the current document and never enter the request or cache path.
const scope = self.registration.scope
const prefix = 'sunset-rush:' + scope + ':'
const version = prefix + '__BUILD__'
const assets = __ASSETS__.map(file => new URL(file, scope).href)

self.addEventListener('install', event => {
  event.waitUntil((async () => {
    const cache = await caches.open(version)
    await cache.addAll(assets.map(url => new Request(url, {cache:'reload'})))
    await self.skipWaiting()
  })())
})

self.addEventListener('activate', event => {
  event.waitUntil((async () => {
    const keys = await caches.keys()
    await Promise.all(keys.filter(k => k.startsWith(prefix) && k !== version).map(k => caches.delete(k)))
    await self.clients.claim()
  })())
})

self.addEventListener('fetch', event => {
  const request = event.request
  if (request.method !== 'GET') return
  const url = new URL(request.url)
  if (url.origin !== self.location.origin) return
  url.search = ''
  const key = url.href === scope ? new URL('index.html', scope).href : url.href
  if (!assets.includes(key)) return
  event.respondWith((async () => {
    const cache = await caches.open(version)
    return await cache.match(key) || fetch(request)
  })())
})
