import { db } from '@/lib/db/client'
import { tags, linkTags, links } from '@/lib/db/schema'
import { eq, and, or, isNull, inArray, sql } from 'drizzle-orm'
import type { Tag } from '@/lib/db/shared/types'

/**
 * Upsert a tag by (userId, name). Normalizes name to lowercase trim.
 * Uses onConflictDoNothing — if conflict, selects existing row.
 */
export async function upsertTag(
  userId: string,
  name: string,
  source: 'rule' | 'user' | 'llm'
): Promise<Tag> {
  const normalizedName = name.toLowerCase().trim()

  const [inserted] = await db
    .insert(tags)
    .values({ userId, name: normalizedName, source })
    .onConflictDoNothing()
    .returning()

  if (inserted) {
    return inserted as Tag
  }

  // Conflict — select the existing row
  const [existing] = await db
    .select()
    .from(tags)
    .where(and(eq(tags.userId, userId), eq(tags.name, normalizedName)))
    .limit(1)

  return existing as Tag
}

/**
 * Link a tag to a link. Uses onConflictDoNothing — safe to call multiple times.
 */
export async function linkTagToLink(linkId: string, tagId: string): Promise<void> {
  await db
    .insert(linkTags)
    .values({ linkId, tagId })
    .onConflictDoNothing()
}

/**
 * Add one user tag to many of the owner's links. Links the user does not own
 * are skipped. Returns the tag and how many links newly got it.
 */
export async function bulkAddTag(userId: string, linkIds: string[], name: string): Promise<{ tag: Tag; added: number }> {
  const tag = await upsertTag(userId, name, 'user')
  if (linkIds.length === 0) return { tag, added: 0 }
  const owned = await db
    .select({ id: links.id })
    .from(links)
    .where(and(eq(links.userId, userId), inArray(links.id, linkIds)))
  if (owned.length === 0) return { tag, added: 0 }
  const added = await db
    .insert(linkTags)
    .values(owned.map(({ id }) => ({ linkId: id, tagId: tag.id })))
    .onConflictDoNothing()
    .returning({ linkId: linkTags.linkId })
  return { tag, added: added.length }
}

/**
 * Get all tags for a given link.
 */
export async function getTagsForLink(linkId: string): Promise<Tag[]> {
  const rows = await db
    .select({
      id: tags.id,
      userId: tags.userId,
      name: tags.name,
      source: tags.source,
    })
    .from(linkTags)
    .innerJoin(tags, eq(linkTags.tagId, tags.id))
    .where(eq(linkTags.linkId, linkId))

  return rows as Tag[]
}

/**
 * Remove a tag from a link.
 */
export async function deleteLinkTag(linkId: string, tagId: string): Promise<void> {
  await db
    .delete(linkTags)
    .where(and(eq(linkTags.linkId, linkId), eq(linkTags.tagId, tagId)))
}

/**
 * List a user's tags with the count of links each tag is applied to in the
 * selected view. Tags with no links in that view are left out.
 * Returns tags sorted alphabetically by name.
 */
export async function listTagsWithCount(
  userId: string,
  view: 'saved' | 'all' | 'revisit' = 'saved',
): Promise<{ name: string; count: number }[]> {
  const stateFilter = view === 'saved'
    ? or(isNull(links.stashState), eq(links.stashState, 'kept'))
    : view === 'revisit' ? inArray(links.stashState, ['inbox', 'read']) : undefined
  return db
    .select({
      name: tags.name,
      count: sql<number>`count(${links.id})::int`,
    })
    .from(tags)
    .innerJoin(linkTags, eq(tags.id, linkTags.tagId))
    .innerJoin(
      links,
      and(
        eq(linkTags.linkId, links.id),
        stateFilter,
      ),
    )
    .where(eq(tags.userId, userId))
    .groupBy(tags.name)
    .orderBy(tags.name)
}
