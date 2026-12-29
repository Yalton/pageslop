import { auth } from '@/lib/auth/server'
import { headers } from 'next/headers'
import { insertLink, findDuplicate, listLinksWithTags } from '@/lib/db/queries/links'
import { enqueueScrapeJob } from '@/lib/queue/boss'
import { checkScrapeQuota } from '@/lib/queue/quota'
import { parseUrls } from '@/lib/links/parse-urls'
import { normalizeUrl } from '@/lib/db/shared/normalize-url'
import type { SaveLinksRequest, LinkWithDuplicate } from '@/lib/db/shared/types'

/** Most URLs one save request may contain, matching the bulk link routes. */
const MAX_URLS = 500

export async function POST(req: Request) {
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session) return new Response('Unauthorized', { status: 401 })

  let body: SaveLinksRequest
  try {
    body = await req.json()
  } catch {
    return Response.json({ error: 'Invalid JSON body' }, { status: 400 })
  }
  if (typeof body !== 'object' || body === null || typeof body.urls !== 'string') {
    return Response.json({ error: 'Expected { urls: string }' }, { status: 400 })
  }

  // One entry per canonical URL, so a URL pasted twice is saved once.
  const urlList = [...new Set(parseUrls(body.urls).map(normalizeUrl))]

  if (urlList.length === 0) {
    return Response.json({ error: 'No valid URLs provided' }, { status: 400 })
  }
  if (urlList.length > MAX_URLS) {
    return Response.json({ error: `Too many URLs (${urlList.length}); save at most ${MAX_URLS} at a time` }, { status: 400 })
  }

  // Find the duplicates first, so the queue cap counts only new links and a
  // request over the cap saves nothing.
  const found = []
  for (const url of urlList) found.push(await findDuplicate(session.user.id, url))
  const newCount = found.filter((existing) => !existing).length
  const queueFull = await checkScrapeQuota(session.user.id, newCount)
  if (queueFull) return Response.json({ error: queueFull }, { status: 429 })

  const saved: LinkWithDuplicate[] = []

  for (const [i, url] of urlList.entries()) {
    const existing = found[i]
    if (existing) {
      saved.push({ ...existing, duplicate: true } as LinkWithDuplicate)
      continue
    }

    const link = await insertLink(session.user.id, url)
    await enqueueScrapeJob(link.id, url)
    saved.push(link as LinkWithDuplicate)
  }

  return Response.json({ saved }, { status: 202 })
}

export async function GET(req: Request) {
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session) return new Response('Unauthorized', { status: 401 })

  const data = await listLinksWithTags(session.user.id)
  return Response.json(data)
}
