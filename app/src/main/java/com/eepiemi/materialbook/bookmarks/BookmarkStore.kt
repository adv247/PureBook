package com.eepiemi.materialbook.bookmarks

import android.content.Context
import org.json.JSONArray
import org.json.JSONObject

/** Bookmarks kept on the phone as JSON in SharedPreferences (a few hundred entries at most). */
object BookmarkStore {
    private const val PREFS = "purebook_bookmarks"
    private const val KEY = "items"

    fun load(context: Context): List<Bookmark> = runCatching {
        val array = JSONArray(context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getString(KEY, "[]"))
        (0 until array.length()).mapNotNull { index ->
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
                )
            }
        }
    }.getOrDefault(emptyList())

    fun save(context: Context, list: List<Bookmark>) {
        val array = JSONArray()
        list.forEach {
            array.put(
                JSONObject()
                    .put("id", it.id)
                    .put("url", it.url)
                    .put("title", it.title)
                    .put("folder", it.folder)
                    .put("pinned", it.pinned)
                    .put("createdAt", it.createdAt),
            )
        }
        context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putString(KEY, array.toString()).apply()
    }
}
