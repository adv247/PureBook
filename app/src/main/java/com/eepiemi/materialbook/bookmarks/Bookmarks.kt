package com.eepiemi.materialbook.bookmarks

import java.net.URI
import java.text.Normalizer
import java.text.SimpleDateFormat
import java.util.Calendar
import java.util.Date
import java.util.Locale
import java.util.TimeZone

/** One saved page. [createdAt] is when it was saved; [postedAt] is when the post was published (0 = unknown). */
data class Bookmark(
    val id: Long,
    val url: String,
    val title: String,
    val folder: String = "",
    val pinned: Boolean = false,
    val createdAt: Long = 0L,
    val tags: List<String> = emptyList(),
    val note: String = "",
    val author: String = "",
    val source: String = "",
    val text: String = "",
    val postedAt: Long = 0L,
)

enum class DateField { SAVED, POSTED }

enum class GroupBy { NONE, FOLDER, TAG, DAY }

enum class DatePreset { TODAY, LAST_7_DAYS, LAST_30_DAYS, THIS_MONTH }

/** [from] and [to] are inclusive epoch milliseconds; [folder] null means every folder. */
data class BookmarkFilter(
    val query: String = "",
    val folder: String? = null,
    val tags: Set<String> = emptySet(),
    val matchAllTags: Boolean = true,
    val dateField: DateField = DateField.SAVED,
    val from: Long? = null,
    val to: Long? = null,
    val pinnedOnly: Boolean = false,
) {
    val isActive: Boolean
        get() = query.isNotBlank() || folder != null || tags.isNotEmpty() || from != null || to != null || pinnedOnly
}

/** A group of bookmarks. Day keys are "today", "yesterday" or yyyy-MM-dd; an empty key means none / unknown. */
data class BookmarkGroup(val key: String, val items: List<Bookmark>)

/** List operations behind the Bookmarks screen. No Android classes, so they run in plain JVM tests. */
object BookmarkOps {
    const val MAX_BOOKMARKS = 20_000

    private val FACEBOOK_DOMAINS = listOf("facebook.com", "fb.com", "fb.watch", "fb.me", "messenger.com")

    /** Two links are the same bookmark when they differ only by a trailing slash or a #fragment. */
    fun urlKey(url: String): String = url.trim().substringBefore('#').trimEnd('/')

    fun sameUrl(a: String, b: String): Boolean = urlKey(a) == urlKey(b)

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

    /** Lower case without accents, so "huong dan" finds "Huong dan" and "Hu\u1edbng d\u1eabn". */
    fun fold(s: String): String =
        Normalizer.normalize(s, Normalizer.Form.NFD)
            .filter { Character.getType(it) != Character.NON_SPACING_MARK.toInt() }
            .lowercase()
            .replace('\u0111', 'd')

    fun normalizeTag(raw: String): String =
        raw.trim().trimStart('#').trim().map { if (it.isWhitespace()) '-' else it }.joinToString("").take(32)

    /** Tags typed as a list separated by commas, semicolons or lines; no empty or repeated ones. */
    fun parseTags(input: String): List<String> =
        input.split(',', ';')
            .flatMap { it.lines() }
            .map { normalizeTag(it) }
            .filter { it.isNotEmpty() }
            .distinctBy { it.lowercase() }

    fun mergeTags(a: List<String>, b: List<String>): List<String> = (a + b).distinctBy { it.lowercase() }

    // ---- dates ----

    fun startOfDay(ms: Long, tz: TimeZone = TimeZone.getDefault()): Long {
        val c = Calendar.getInstance(tz)
        c.timeInMillis = ms
        c.set(Calendar.HOUR_OF_DAY, 0)
        c.set(Calendar.MINUTE, 0)
        c.set(Calendar.SECOND, 0)
        c.set(Calendar.MILLISECOND, 0)
        return c.timeInMillis
    }

    fun endOfDay(ms: Long, tz: TimeZone = TimeZone.getDefault()): Long {
        val c = Calendar.getInstance(tz)
        c.timeInMillis = startOfDay(ms, tz)
        c.add(Calendar.DAY_OF_YEAR, 1)
        return c.timeInMillis - 1
    }

    /** Material 3 date pickers report a day as midnight UTC; this is the same calendar day, from midnight, in [tz]. */
    fun utcDayToLocal(utcMs: Long, tz: TimeZone = TimeZone.getDefault()): Long {
        val utc = Calendar.getInstance(TimeZone.getTimeZone("UTC"))
        utc.timeInMillis = utcMs
        val local = Calendar.getInstance(tz)
        local.clear()
        local.set(utc.get(Calendar.YEAR), utc.get(Calendar.MONTH), utc.get(Calendar.DAY_OF_MONTH), 0, 0, 0)
        return local.timeInMillis
    }

    /** First and last millisecond of the preset, counting today as the last day. */
    fun presetRange(preset: DatePreset, now: Long, tz: TimeZone = TimeZone.getDefault()): Pair<Long, Long> {
        val end = endOfDay(now, tz)
        val c = Calendar.getInstance(tz)
        c.timeInMillis = startOfDay(now, tz)
        when (preset) {
            DatePreset.TODAY -> Unit
            DatePreset.LAST_7_DAYS -> c.add(Calendar.DAY_OF_YEAR, -6)
            DatePreset.LAST_30_DAYS -> c.add(Calendar.DAY_OF_YEAR, -29)
            DatePreset.THIS_MONTH -> c.set(Calendar.DAY_OF_MONTH, 1)
        }
        return c.timeInMillis to end
    }

    private fun dateOf(b: Bookmark, field: DateField): Long = if (field == DateField.POSTED) b.postedAt else b.createdAt

    private fun dayKey(ms: Long, now: Long, tz: TimeZone): String {
        if (ms <= 0L) return ""
        val day = startOfDay(ms, tz)
        val today = startOfDay(now, tz)
        if (day == today) return "today"
        val c = Calendar.getInstance(tz)
        c.timeInMillis = today
        c.add(Calendar.DAY_OF_YEAR, -1)
        if (day == c.timeInMillis) return "yesterday"
        val fmt = SimpleDateFormat("yyyy-MM-dd", Locale.US)
        fmt.timeZone = tz
        return fmt.format(Date(ms))
    }

    // ---- listing ----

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

    /** Every tag with how many bookmarks use it: the most used first. */
    fun allTags(list: List<Bookmark>): List<Pair<String, Int>> =
        list.flatMap { it.tags }
            .groupBy { it.lowercase() }
            .map { it.value.first() to it.value.size }
            .sortedWith(compareByDescending<Pair<String, Int>> { it.second }.thenBy { fold(it.first) })

    /** Every filter at once (they all have to match). Dates: a bookmark without that date never matches a date range. */
    fun filter(list: List<Bookmark>, f: BookmarkFilter): List<Bookmark> {
        val words = fold(f.query).split(' ').filter { it.isNotEmpty() }
        val wanted = f.tags.map { it.lowercase() }
        return list.filter { b ->
            if (f.pinnedOnly && !b.pinned) return@filter false
            if (f.folder != null && !b.folder.trim().equals(f.folder, ignoreCase = true)) return@filter false
            if (wanted.isNotEmpty()) {
                val have = b.tags.map { it.lowercase() }
                val ok = if (f.matchAllTags) wanted.all { it in have } else wanted.any { it in have }
                if (!ok) return@filter false
            }
            if (f.from != null || f.to != null) {
                val d = dateOf(b, f.dateField)
                if (d <= 0L) return@filter false
                if (f.from != null && d < f.from) return@filter false
                if (f.to != null && d > f.to) return@filter false
            }
            if (words.isNotEmpty()) {
                val hay = fold(
                    listOf(b.title, b.url, b.note, b.author, b.source, b.text, b.folder, b.tags.joinToString(" "))
                        .joinToString(" "),
                )
                if (!words.all { it in hay }) return@filter false
            }
            true
        }
    }

    /** Groups for the list. Named groups are alphabetical, the "none" group is last; days are newest first. */
    fun group(list: List<Bookmark>, by: GroupBy, now: Long, tz: TimeZone = TimeZone.getDefault()): List<BookmarkGroup> {
        val ordered = sorted(list)
        return when (by) {
            GroupBy.NONE -> listOf(BookmarkGroup("", ordered))
            GroupBy.FOLDER -> ordered.groupBy { it.folder.trim().lowercase() }.values
                .map { BookmarkGroup(it.first().folder.trim(), it) }
                .sortedWith(compareBy<BookmarkGroup>({ it.key.isEmpty() }, { fold(it.key) }))
            GroupBy.TAG -> ordered
                .flatMap { b -> if (b.tags.isEmpty()) listOf("" to b) else b.tags.map { it to b } }
                .groupBy { it.first.lowercase() }.values
                .map { pairs -> BookmarkGroup(pairs.first().first, pairs.map { it.second }) }
                .sortedWith(compareBy<BookmarkGroup>({ it.key.isEmpty() }, { fold(it.key) }))
            GroupBy.DAY -> list
                .sortedWith(compareByDescending<Bookmark> { it.createdAt }.thenByDescending { it.id })
                .groupBy { dayKey(it.createdAt, now, tz) }
                .map { BookmarkGroup(it.key, it.value) }
                .sortedBy { it.key.isEmpty() }
        }
    }

    // ---- changes ----

    /**
     * Adds a bookmark. A link that is already saved keeps its id and pin; a blank title or folder keeps the old one,
     * tags are added to the old ones and the other details fill in what was missing.
     */
    fun add(
        list: List<Bookmark>,
        url: String,
        title: String,
        folder: String,
        now: Long,
        tags: List<String> = emptyList(),
        note: String = "",
        author: String = "",
        source: String = "",
        text: String = "",
        postedAt: Long = 0L,
    ): List<Bookmark> {
        val cleanUrl = url.trim()
        if (cleanUrl.isEmpty()) return list
        val cleanTags = mergeTags(emptyList(), tags.map { normalizeTag(it) }.filter { it.isNotEmpty() })
        val existing = list.firstOrNull { sameUrl(it.url, cleanUrl) }
        if (existing != null) {
            return list.map {
                if (it.id != existing.id) {
                    it
                } else {
                    it.copy(
                        title = title.trim().ifEmpty { it.title },
                        folder = folder.trim().ifEmpty { it.folder },
                        tags = mergeTags(it.tags, cleanTags),
                        note = note.trim().ifEmpty { it.note },
                        author = author.trim().ifEmpty { it.author },
                        source = source.trim().ifEmpty { it.source },
                        text = text.trim().ifEmpty { it.text },
                        postedAt = if (postedAt > 0L) postedAt else it.postedAt,
                    )
                }
            }
        }
        val id = (list.maxOfOrNull { it.id } ?: 0L) + 1L
        val created = Bookmark(
            id = id,
            url = cleanUrl,
            title = title.trim().ifEmpty { titleFor(cleanUrl) },
            folder = folder.trim(),
            pinned = false,
            createdAt = now,
            tags = cleanTags,
            note = note.trim(),
            author = author.trim(),
            source = source.trim(),
            text = text.trim().take(4000),
            postedAt = postedAt,
        )
        val next = list + created
        if (next.size <= MAX_BOOKMARKS) return next
        val oldest = next.filter { !it.pinned }.minByOrNull { it.createdAt } ?: return next
        return next - oldest
    }

    fun update(list: List<Bookmark>, id: Long, title: String, folder: String, tags: List<String>, note: String): List<Bookmark> =
        list.map {
            if (it.id == id) {
                it.copy(
                    title = title.trim().ifEmpty { titleFor(it.url) },
                    folder = folder.trim(),
                    tags = mergeTags(emptyList(), tags.map { t -> normalizeTag(t) }.filter { t -> t.isNotEmpty() }),
                    note = note.trim(),
                )
            } else {
                it
            }
        }

    fun togglePin(list: List<Bookmark>, id: Long): List<Bookmark> =
        list.map { if (it.id == id) it.copy(pinned = !it.pinned) else it }

    fun remove(list: List<Bookmark>, id: Long): List<Bookmark> = list.filter { it.id != id }

    /** Renames a tag everywhere; if the new name already exists on a bookmark the two merge. */
    fun renameTag(list: List<Bookmark>, old: String, new: String): List<Bookmark> {
        val name = normalizeTag(new)
        if (name.isEmpty()) return list
        return list.map { b ->
            if (b.tags.none { it.equals(old, ignoreCase = true) }) {
                b
            } else {
                b.copy(tags = mergeTags(b.tags.filterNot { it.equals(old, ignoreCase = true) }, listOf(name)))
            }
        }
    }

    fun deleteTag(list: List<Bookmark>, tag: String): List<Bookmark> =
        list.map { b -> b.copy(tags = b.tags.filterNot { it.equals(tag, ignoreCase = true) }) }

    fun renameFolder(list: List<Bookmark>, old: String, new: String): List<Bookmark> =
        list.map { if (it.folder.trim().equals(old, ignoreCase = true)) it.copy(folder = new.trim()) else it }

    /** Its bookmarks stay, without a folder. */
    fun deleteFolder(list: List<Bookmark>, folder: String): List<Bookmark> = renameFolder(list, folder, "")
}
