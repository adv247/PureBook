package com.eepiemi.materialbook.bookmarks

data class MergeResult(val list: List<Bookmark>, val added: Int, val updated: Int)

/** Brings bookmarks from a file into the saved list without duplicates. No Android classes, so it runs in plain JVM tests. */
object BookmarkMerge {
    private val UNFILED = setOf("", "chua phan loai", "uncategorized", "unfiled")

    /** The Bookmark Pro userscript names "no folder" Chưa phân loại; here that is an empty folder. */
    fun cleanFolder(folder: String): String {
        val name = folder.trim()
        return if (BookmarkOps.fold(name) in UNFILED) "" else name
    }

    /** "Author: first line of the post", for files that have no title. */
    fun titleFromPost(author: String, text: String): String {
        val first = text.lines().firstOrNull { it.isNotBlank() }?.trim().orEmpty().take(80)
        return when {
            first.isEmpty() -> ""
            author.isBlank() -> first
            else -> author.trim() + ": " + first
        }
    }

    /**
     * A link that is already saved keeps its title, pin, note and dates and only gains what it lacked (folder, tags,
     * author, text); a new link is added with a fresh id. Only http and https links are taken, up to
     * [BookmarkOps.MAX_BOOKMARKS] in all. Links are looked up in a hash index, so a big file takes time in proportion
     * to its size.
     */
    fun merge(existing: List<Bookmark>, incoming: List<Bookmark>): MergeResult {
        val list = existing.toMutableList()
        val index = HashMap<String, Int>(list.size * 2 + 16)
        list.forEachIndexed { i, b -> index.putIfAbsent(BookmarkOps.urlKey(b.url), i) }
        var nextId = (existing.maxOfOrNull { it.id } ?: 0L) + 1L
        var added = 0
        var updated = 0
        for (b in incoming) {
            val url = b.url.trim()
            if (!url.startsWith("http://") && !url.startsWith("https://")) continue
            val tags = BookmarkOps.mergeTags(emptyList(), b.tags.map { BookmarkOps.normalizeTag(it) }.filter { it.isNotEmpty() })
            val key = BookmarkOps.urlKey(url)
            val at = index[key]
            if (at == null) {
                if (list.size >= BookmarkOps.MAX_BOOKMARKS) continue
                list.add(
                    b.copy(
                        id = nextId++,
                        url = url,
                        title = b.title.trim().ifEmpty { BookmarkOps.titleFor(url) },
                        folder = cleanFolder(b.folder),
                        tags = tags,
                        note = b.note.trim(),
                        text = b.text.trim().take(4000),
                    ),
                )
                index[key] = list.lastIndex
                added++
            } else {
                val old = list[at]
                val merged = old.copy(
                    folder = old.folder.ifEmpty { cleanFolder(b.folder) },
                    pinned = old.pinned || b.pinned,
                    createdAt = if (old.createdAt > 0L) old.createdAt else b.createdAt,
                    tags = BookmarkOps.mergeTags(old.tags, tags),
                    note = old.note.ifEmpty { b.note.trim() },
                    author = old.author.ifEmpty { b.author.trim() },
                    source = old.source.ifEmpty { b.source.trim() },
                    text = old.text.ifEmpty { b.text.trim().take(4000) },
                    postedAt = if (old.postedAt > 0L) old.postedAt else b.postedAt,
                )
                if (merged != old) {
                    list[at] = merged
                    updated++
                }
            }
        }
        return MergeResult(list, added, updated)
    }
}
