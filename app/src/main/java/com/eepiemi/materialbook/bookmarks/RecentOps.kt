package com.eepiemi.materialbook.bookmarks

/** A post the user scrolled past. [seenAt] is the last time it was on screen. */
data class RecentPost(
    val url: String,
    val title: String = "",
    val author: String = "",
    val source: String = "",
    val text: String = "",
    val postedAt: Long = 0L,
    val seenAt: Long = 0L,
)

/**
 * Rules of the "Vua luot qua" (recently viewed) list, kept free of Android so they can be unit tested:
 * only posts with a real link are recorded, a post seen again moves to the top, entries older than 7 days are
 * dropped, and the list never holds more than [MAX_ITEMS].
 */
object RecentOps {
    const val TTL_MS = 7L * 24 * 60 * 60 * 1000
    const val MAX_ITEMS = 10_000
    private const val MAX_TEXT = 4000
    private const val MAX_TITLE = 200

    private val POST_PATH = Regex(
        "(^|/)(posts|permalink|videos|reels?)/[^/?#]+|(^|/)share/[pvr]/[^/?#]+|(^|/)pfbid[0-9A-Za-z]+",
    )
    private val NUMERIC_ID_PATH = Regex("^/?[0-9]{8,}/?$")
    private val PHOTO_PATH = Regex("(^|/)(photo\\.php|photos?)(/|$)")

    private fun hostOf(url: String): String? {
        val rest = url.substringAfter("://", "")
        if (rest.isEmpty()) return null
        return rest.substringBefore('/').substringBefore('?').substringBefore('#')
            .substringAfter('@').substringBefore(':').lowercase()
    }

    private fun isFacebookHost(host: String) =
        host == "facebook.com" || host.endsWith(".facebook.com") || host == "fb.watch"

    private fun hasParam(query: String, name: String) = query.split('&').any { it.substringBefore('=') == name }

    private fun param(query: String, name: String) =
        query.split('&').firstOrNull { it.substringBefore('=') == name }?.substringAfter('=', "").orEmpty()

    /** True only for a link that points at one post, video or reel; false for the home page, a profile or the temporary pb_post link. */
    fun isRealPostLink(url: String): Boolean {
        val trimmed = url.trim()
        if (!trimmed.startsWith("http://", ignoreCase = true) && !trimmed.startsWith("https://", ignoreCase = true)) return false
        val host = hostOf(trimmed) ?: return false
        if (!isFacebookHost(host)) return false
        val rest = trimmed.substringBefore('#').substringAfter("://")
        val tail = rest.substring(rest.substringBefore('/').substringBefore('?').length)
        val path = tail.substringBefore('?')
        val query = tail.substringAfter('?', "")
        if (hasParam(query, "pb_post")) return false
        if (host == "fb.watch") return path.trim('/').isNotEmpty()
        val lower = path.lowercase()
        val bare = lower.trim('/')
        return when {
            POST_PATH.containsMatchIn(lower) -> true
            bare.endsWith("permalink.php") || bare.endsWith("story.php") -> param(query, "story_fbid").isNotEmpty()
            bare == "watch" -> param(query, "v").isNotEmpty()
            PHOTO_PATH.containsMatchIn(lower) && param(query, "fbid").isNotEmpty() -> true
            else -> NUMERIC_ID_PATH.matches(path)
        }
    }

    /** Same post under m. / www. / a trailing slash / a fragment gives the same key. */
    fun key(url: String): String {
        val rest = url.trim().substringBefore('#').let { it.substringAfter("://", it) }
        val host = rest.substringBefore('/').substringBefore('?').lowercase()
        val tail = rest.substring(host.length)
        val path = tail.substringBefore('?').trimEnd('/')
        val query = tail.substringAfter('?', "")
        val normHost = if (host == "facebook.com" || host.endsWith(".facebook.com")) "facebook.com" else host
        return normHost + path + if (query.isNotEmpty()) "?$query" else ""
    }

    /** Newest first. */
    fun sorted(list: List<RecentPost>): List<RecentPost> = list.sortedByDescending { it.seenAt }

    /** Drops what is older than 7 days. */
    fun purge(list: List<RecentPost>, now: Long): List<RecentPost> = list.filter { now - it.seenAt <= TTL_MS }

    /**
     * Adds posts seen just now (only those with a real link), purges old ones and applies the cap. Posts of
     * one batch share the same time, so the one later in [incoming] counts as the newer.
     */
    fun record(list: List<RecentPost>, incoming: List<RecentPost>, now: Long): List<RecentPost> {
        val byKey = LinkedHashMap<String, RecentPost>()
        purge(list, now).forEach { byKey[key(it.url)] = it }
        incoming.forEach { p ->
            if (!isRealPostLink(p.url)) return@forEach
            val k = key(p.url)
            val old = byKey.remove(k)
            byKey[k] = RecentPost(
                url = p.url.trim(),
                title = p.title.ifBlank { old?.title.orEmpty() }.take(MAX_TITLE),
                author = p.author.ifBlank { old?.author.orEmpty() },
                source = p.source.ifBlank { old?.source.orEmpty() },
                text = p.text.ifBlank { old?.text.orEmpty() }.take(MAX_TEXT),
                postedAt = if (p.postedAt > 0L) p.postedAt else old?.postedAt ?: 0L,
                seenAt = now,
            )
        }
        // The sort is stable: reversing first puts the most recently added of equal times on top.
        return sorted(byKey.values.toList().asReversed()).take(MAX_ITEMS)
    }

    fun remove(list: List<RecentPost>, url: String): List<RecentPost> {
        val k = key(url)
        return list.filterNot { key(it.url) == k }
    }

    fun clear(): List<RecentPost> = emptyList()

    /** A bookmark (id 0: BookmarkMerge.merge gives it a free id) made from a recently viewed post. */
    fun toBookmark(post: RecentPost, folder: String, tags: List<String>, now: Long): Bookmark = Bookmark(
        0L,
        post.url,
        post.title.ifBlank { post.author.ifBlank { post.url } },
        folder = folder,
        createdAt = now,
        tags = tags,
        author = post.author,
        source = post.source,
        text = post.text,
        postedAt = post.postedAt,
    )
}
