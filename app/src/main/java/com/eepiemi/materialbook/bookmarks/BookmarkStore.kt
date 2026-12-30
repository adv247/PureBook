package com.eepiemi.materialbook.bookmarks

import android.content.Context
import android.util.AtomicFile
import org.json.JSONArray
import org.json.JSONObject
import java.io.File
import java.io.FileOutputStream

/**
 * Bookmarks kept on the phone as one JSON file in the app's private storage, written atomically so a crash in the
 * middle of a save never leaves half a file. Saves made by earlier versions sit in SharedPreferences: they are read
 * from there until the first save moves them to the file. Fields added later are optional when loading.
 */
object BookmarkStore {
    private const val PREFS = "purebook_bookmarks"
    private const val KEY = "items"
    private const val FILE_NAME = "purebook_bookmarks.json"

    private fun file(context: Context) = File(context.filesDir, FILE_NAME)

    @Synchronized
    fun load(context: Context): List<Bookmark> = runCatching {
        val file = file(context)
        val text = if (file.exists()) {
            AtomicFile(file).readFully().toString(Charsets.UTF_8)
        } else {
            context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY, "[]") ?: "[]"
        }
        parse(text)
    }.getOrDefault(emptyList())

    /** True when the list reached the file. */
    @Synchronized
    fun save(context: Context, list: List<Bookmark>): Boolean {
        val array = JSONArray()
        list.forEach { array.put(toJson(it)) }
        val atomic = AtomicFile(file(context))
        var out: FileOutputStream? = null
        try {
            out = atomic.startWrite()
            out.write(array.toString().toByteArray(Charsets.UTF_8))
            atomic.finishWrite(out)
        } catch (e: Exception) {
            if (out != null) atomic.failWrite(out)
            return false
        }
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().remove(KEY).apply()
        return true
    }

    private fun parse(text: String): List<Bookmark> {
        val array = JSONArray(text)
        return (0 until array.length()).mapNotNull { index ->
            val item = array.optJSONObject(index) ?: return@mapNotNull null
            val url = item.optString("url")
            if (url.isEmpty()) {
                null
            } else {
                Bookmark(
                    id = item.optLong("id"),
                    url = url,
                    title = item.optString("title"),
                    folder = item.optString("folder"),
                    pinned = item.optBoolean("pinned"),
                    createdAt = item.optLong("createdAt"),
                    tags = item.optJSONArray("tags")
                        ?.let { arr -> (0 until arr.length()).map { arr.optString(it) } }
                        .orEmpty()
                        .filter { it.isNotEmpty() },
                    note = item.optString("note"),
                    author = item.optString("author"),
                    source = item.optString("source"),
                    text = item.optString("text"),
                    postedAt = item.optLong("postedAt"),
                )
            }
        }
    }

    private fun toJson(b: Bookmark): JSONObject =
        JSONObject()
            .put("id", b.id)
            .put("url", b.url)
            .put("title", b.title)
            .put("folder", b.folder)
            .put("pinned", b.pinned)
            .put("createdAt", b.createdAt)
            .put("tags", JSONArray(b.tags))
            .put("note", b.note)
            .put("author", b.author)
            .put("source", b.source)
            .put("text", b.text)
            .put("postedAt", b.postedAt)
}
