package com.eepiemi.materialbook.bookmarks

import org.json.JSONArray
import org.json.JSONObject
import org.json.JSONTokener

/** The bookmark file: written by Export, read by Import (also files exported by the Bookmark Pro userscript). */
object BookmarkIo {
    const val FORMAT = "purebook-bookmarks"
    const val VERSION = 2

    fun export(list: List<Bookmark>, now: Long): String {
        val items = JSONArray()
        list.forEach {
            items.put(
                JSONObject()
                    .put("id", it.id)
                    .put("url", it.url)
                    .put("title", it.title)
                    .put("folder", it.folder)
                    .put("pinned", it.pinned)
                    .put("createdAt", it.createdAt)
                    .put("tags", JSONArray(it.tags))
                    .put("note", it.note)
                    .put("author", it.author)
                    .put("source", it.source)
                    .put("text", it.text)
                    .put("postedAt", it.postedAt),
            )
        }
        return JSONObject()
            .put("format", FORMAT)
            .put("version", VERSION)
            .put("exportedAt", now)
            .put("items", items)
            .toString(2)
    }

    /** The bookmarks in [text]; throws when it is not JSON. Ids are not meaningful until they go through BookmarkMerge. */
    fun parse(text: String): List<Bookmark> {
        val root = JSONTokener(text.trimStart { it.code == 0xFEFF || it.isWhitespace() }).nextValue()
        val array = when (root) {
            is JSONArray -> root
            is JSONObject -> root.optJSONArray("items") ?: root.optJSONArray("bookmarks") ?: JSONArray()
            else -> JSONArray()
        }
        return (0 until array.length()).mapNotNull { fromJson(array.optJSONObject(it)) }
    }

    private fun fromJson(o: JSONObject?): Bookmark? {
        if (o == null) return null
        val url = o.optString("url").trim()
        if (url.isEmpty()) return null
        val author = o.optString("author").ifEmpty { o.optString("authorName") }
        val source = o.optString("source").ifEmpty { o.optString("sourceName") }
        val text = o.optString("text")
        val tags = o.optJSONArray("tags")
            ?.let { arr -> (0 until arr.length()).map { arr.optString(it) } }
            .orEmpty()
        return Bookmark(
            id = 0L,
            url = url,
            title = o.optString("title").ifEmpty { BookmarkMerge.titleFromPost(author, text) },
            folder = o.optString("folder").ifEmpty { o.optString("category") },
            pinned = o.optBoolean("pinned"),
            createdAt = o.optLong("createdAt").takeIf { it > 0L } ?: o.optLong("savedAt"),
            tags = tags,
            note = o.optString("note"),
            author = author,
            source = source,
            text = text,
            postedAt = o.optLong("postedAt"),
        )
    }
}
