package com.eepiemi.materialbook.bookmarks

import java.net.URI

data class Bookmark(
    val id: Long,
    val url: String,
    val title: String,
    val folder: String = "",
    val pinned: Boolean = false,
    val createdAt: Long = 0L,
)

/** List operations behind the Bookmarks screen. No Android classes, so they run in plain JVM tests. */
object BookmarkOps {
    const val MAX_BOOKMARKS = 1000

    private val FACEBOOK_DOMAINS = listOf("facebook.com", "fb.com", "fb.watch", "fb.me", "messenger.com")

    /** Two links are the same bookmark when they differ only by a trailing slash or a #fragment. */
    private fun key(url: String): String = url.trim().substringBefore('#').trimEnd('/')

    fun sameUrl(a: String, b: String): Boolean = key(a) == key(b)

    fun isFacebookUrl(url: String): Boolean {
        val host = runCatching { URI(url.trim()).host }.getOrNull()?.lowercase() ?: return false
        return FACEBOOK_DOMAINS.any { host == it || host.endsWith(".$it") }
    }

    /** A readable default title: host and path without www., m., query and fragment. */
    fun titleFor(url: String): String {
        val uri = runCatching { URI(url.trim()) }.getOrNull() ?: return url.trim()
        val host = uri.host?.lowercase()?.removePrefix("www.")?.removePrefix("m.") ?: return url.trim()
        val path = uri.path.orEmpty().trim('/')
        return if (path.isEmpty()) host else "$host/$path"
    }

    /** Pinned first, then the newest. */
    fun sorted(list: List<Bookmark>): List<Bookmark> =
        list.sortedWith(
            compareByDescending<Bookmark> { it.pinned }
                .thenByDescending { it.createdAt }
                .thenByDescending { it.id },
        )

    fun folders(list: List<Bookmark>): List<String> =
        list.map { it.folder.trim() }
            .filter { it.isNotEmpty() }
            .distinctBy { it.lowercase() }
            .sortedBy { it.lowercase() }

    fun inFolder(list: List<Bookmark>, folder: String?): List<Bookmark> =
        if (folder == null) list else list.filter { it.folder.trim().equals(folder, ignoreCase = true) }

    /** Adds a bookmark; a link that is already saved keeps its id and pin and takes the new title and folder. */
    fun add(list: List<Bookmark>, url: String, title: String, folder: String, now: Long): List<Bookmark> {
        val cleanUrl = url.trim()
        if (cleanUrl.isEmpty()) return list
        val cleanTitle = title.trim().ifEmpty { titleFor(cleanUrl) }
        val existing = list.firstOrNull { sameUrl(it.url, cleanUrl) }
        if (existing != null) {
            return list.map { if (it.id == existing.id) it.copy(title = cleanTitle, folder = folder.trim()) else it }
        }
        val id = (list.maxOfOrNull { it.id } ?: 0L) + 1L
        val next = list + Bookmark(id, cleanUrl, cleanTitle, folder.trim(), false, now)
        if (next.size <= MAX_BOOKMARKS) return next
        val oldest = next.filter { !it.pinned }.minByOrNull { it.createdAt } ?: return next
        return next - oldest
    }

    fun update(list: List<Bookmark>, id: Long, title: String, folder: String): List<Bookmark> =
        list.map {
            if (it.id == id) it.copy(title = title.trim().ifEmpty { titleFor(it.url) }, folder = folder.trim()) else it
        }

    fun togglePin(list: List<Bookmark>, id: Long): List<Bookmark> =
        list.map { if (it.id == id) it.copy(pinned = !it.pinned) else it }

    fun remove(list: List<Bookmark>, id: Long): List<Bookmark> = list.filter { it.id != id }
}
