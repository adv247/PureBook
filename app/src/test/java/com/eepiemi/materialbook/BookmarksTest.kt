package com.eepiemi.materialbook

import com.eepiemi.materialbook.bookmarks.Bookmark
import com.eepiemi.materialbook.bookmarks.BookmarkFilter
import com.eepiemi.materialbook.bookmarks.BookmarkOps
import com.eepiemi.materialbook.bookmarks.DateField
import com.eepiemi.materialbook.bookmarks.DatePreset
import com.eepiemi.materialbook.bookmarks.GroupBy
import java.util.TimeZone
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class BookmarksTest {

    private val utc: TimeZone = TimeZone.getTimeZone("UTC")

    // 2026-12-31 00:00 UTC and noon of the same day.
    private val day0 = 1798675200000L
    private val noon = 1798718400000L
    private val dayMs = 86_400_000L

    private fun bm(
        id: Long,
        pinned: Boolean = false,
        folder: String = "",
        url: String = "https://m.facebook.com/p/$id",
        tags: List<String> = emptyList(),
        created: Long = id,
        posted: Long = 0L,
        title: String = "t$id",
        text: String = "",
    ) = Bookmark(id, url, title, folder, pinned, created, tags, "", "", "", text, posted)

    @Test
    fun addingTheSameLinkTwiceKeepsOneBookmarkAndUpdatesIt() {
        val first = BookmarkOps.add(emptyList(), "https://example.com/a/", "One", "", 1L)
        val second = BookmarkOps.add(first, "https://example.com/a#top", "Two", "Work", 2L)
        assertEquals(1, second.size)
        assertEquals("Two", second[0].title)
        assertEquals("Work", second[0].folder)
        assertEquals(first[0].id, second[0].id)
    }

    @Test
    fun savingAgainWithBlankDetailsKeepsTheOldOnesAndMergesTags() {
        val first = BookmarkOps.add(emptyList(), "https://example.com/a", "Title", "Work", 1L, tags = listOf("x"))
        val second = BookmarkOps.add(first, "https://example.com/a", "", "", 2L, tags = listOf("Y", "X"))
        assertEquals(1, second.size)
        assertEquals("Title", second[0].title)
        assertEquals("Work", second[0].folder)
        assertEquals(listOf("x", "Y"), second[0].tags)
    }

    @Test
    fun anEmptyTitleFallsBackToTheAddress() {
        val list = BookmarkOps.add(emptyList(), "https://www.example.com/a/b/?x=1", "  ", "", 1L)
        assertEquals("example.com/a/b", list[0].title)
    }

    @Test
    fun titleOfAPlainHostIsTheHost() {
        assertEquals("facebook.com", BookmarkOps.titleFor("https://m.facebook.com/"))
    }

    @Test
    fun pinnedComeFirstThenTheNewest() {
        val sorted = BookmarkOps.sorted(listOf(bm(1), bm(2), bm(3, pinned = true)))
        assertEquals(listOf(3L, 2L, 1L), sorted.map { it.id })
    }

    @Test
    fun foldersAreDistinctIgnoringCaseAndSorted() {
        val list = listOf(bm(1, folder = "Work"), bm(2, folder = "work"), bm(3, folder = "Fun"), bm(4))
        assertEquals(listOf("Fun", "Work"), BookmarkOps.folders(list))
    }

    @Test
    fun theFolderFilterIgnoresCase() {
        val list = listOf(bm(1, folder = "Work"), bm(2, folder = "work"), bm(3, folder = "Fun"))
        assertEquals(2, BookmarkOps.filter(list, BookmarkFilter(folder = "WORK")).size)
        assertEquals(3, BookmarkOps.filter(list, BookmarkFilter()).size)
    }

    @Test
    fun tagFilterMatchesAllOrAny() {
        val list = listOf(
            bm(1, tags = listOf("a", "b")),
            bm(2, tags = listOf("A")),
            bm(3, tags = listOf("c")),
        )
        val all = BookmarkOps.filter(list, BookmarkFilter(tags = setOf("a", "b"), matchAllTags = true))
        assertEquals(listOf(1L), all.map { it.id })
        val any = BookmarkOps.filter(list, BookmarkFilter(tags = setOf("a", "c"), matchAllTags = false))
        assertEquals(listOf(1L, 2L, 3L), any.map { it.id })
    }

    @Test
    fun theSavedDateRangeIsInclusive() {
        val list = listOf(bm(1, created = noon), bm(2, created = day0 - 1), bm(3, created = day0 + dayMs))
        val today = BookmarkOps.filter(list, BookmarkFilter(from = day0, to = day0 + dayMs - 1))
        assertEquals(listOf(1L), today.map { it.id })
        val edge = BookmarkOps.filter(list, BookmarkFilter(from = day0 + dayMs, to = day0 + dayMs))
        assertEquals(listOf(3L), edge.map { it.id })
    }

    @Test
    fun thePostDateRangeSkipsBookmarksWithoutAPostDate() {
        val list = listOf(bm(1, created = noon, posted = 0L), bm(2, created = day0 - 1, posted = noon))
        val byPost = BookmarkOps.filter(list, BookmarkFilter(dateField = DateField.POSTED, from = day0))
        assertEquals(listOf(2L), byPost.map { it.id })
        val bySaved = BookmarkOps.filter(list, BookmarkFilter(dateField = DateField.SAVED, from = day0))
        assertEquals(listOf(1L), bySaved.map { it.id })
    }

    @Test
    fun searchIgnoresAccentsAndCase() {
        val list = listOf(
            bm(1, title = "H\u01b0\u1edbng d\u1eabn \u0110\u00e0 N\u1eb5ng"),
            bm(2, tags = listOf("Android")),
            bm(3, text = "something else"),
        )
        assertEquals(listOf(1L), BookmarkOps.filter(list, BookmarkFilter(query = "huong dan da nang")).map { it.id })
        assertEquals(listOf(1L), BookmarkOps.filter(list, BookmarkFilter(query = "DA NANG huong")).map { it.id })
        assertEquals(listOf(2L), BookmarkOps.filter(list, BookmarkFilter(query = "android")).map { it.id })
        assertTrue(BookmarkOps.filter(list, BookmarkFilter(query = "ha noi")).isEmpty())
    }

    @Test
    fun filtersCombine() {
        val list = listOf(
            bm(1, folder = "Work", tags = listOf("a"), created = noon, pinned = true),
            bm(2, folder = "Work", tags = listOf("a"), created = noon),
            bm(3, folder = "Fun", tags = listOf("a"), created = noon, pinned = true),
        )
        val f = BookmarkFilter(folder = "Work", tags = setOf("a"), from = day0, to = day0 + dayMs - 1, pinnedOnly = true)
        assertEquals(listOf(1L), BookmarkOps.filter(list, f).map { it.id })
        assertTrue(f.isActive)
        assertFalse(BookmarkFilter().isActive)
    }

    @Test
    fun presetRangesInUtc() {
        assertEquals(day0 to day0 + dayMs - 1, BookmarkOps.presetRange(DatePreset.TODAY, noon, utc))
        assertEquals(day0 - 6 * dayMs to day0 + dayMs - 1, BookmarkOps.presetRange(DatePreset.LAST_7_DAYS, noon, utc))
        assertEquals(day0 - 29 * dayMs to day0 + dayMs - 1, BookmarkOps.presetRange(DatePreset.LAST_30_DAYS, noon, utc))
        // 2026-12-01 00:00 UTC
        assertEquals(1796083200000L to day0 + dayMs - 1, BookmarkOps.presetRange(DatePreset.THIS_MONTH, noon, utc))
    }

    @Test
    fun aPickerDayIsTheSameCalendarDayInTheLocalZone() {
        val vietnam = TimeZone.getTimeZone("Asia/Ho_Chi_Minh")
        // The picker says 2026-12-30 00:00 UTC; that day starts at 2026-12-30 00:00 +07.
        assertEquals(1798588800000L - 7 * 3_600_000L, BookmarkOps.utcDayToLocal(1798588800000L, vietnam))
    }

    @Test
    fun groupingByTagPutsUntaggedLastAndKeepsOneGroupPerTag() {
        val list = listOf(bm(1, tags = listOf("a", "b")), bm(2, tags = listOf("A")), bm(3))
        val groups = BookmarkOps.group(list, GroupBy.TAG, noon, utc)
        assertEquals(listOf("A", "b", ""), groups.map { it.key })
        assertEquals(listOf(2, 1, 1), groups.map { it.items.size })
    }

    @Test
    fun groupingByFolderPutsUnfiledLast() {
        val list = listOf(bm(1), bm(2, folder = "Work"), bm(3, folder = "work"), bm(4, folder = "Fun"))
        val groups = BookmarkOps.group(list, GroupBy.FOLDER, noon, utc)
        assertEquals(listOf("Fun", "work", ""), groups.map { it.key.ifEmpty { "" } }.map { if (it == "Work") "work" else it })
        assertEquals(listOf(1, 2, 1), groups.map { it.items.size })
    }

    @Test
    fun groupingByDayUsesTodayYesterdayThenDates() {
        val list = listOf(
            bm(1, created = 1798520400000L), // 2026-12-29 05:00 UTC
            bm(2, created = 1798675140000L), // 2026-12-30 23:59 UTC
            bm(3, created = noon),
            bm(4, created = 0L),
        )
        val groups = BookmarkOps.group(list, GroupBy.DAY, noon, utc)
        assertEquals(listOf("today", "yesterday", "2026-12-29", ""), groups.map { it.key })
    }

    @Test
    fun tagTextBecomesCleanTags() {
        assertEquals("My-Tag", BookmarkOps.normalizeTag("  #My Tag "))
        assertEquals(listOf("a", "b", "c"), BookmarkOps.parseTags("a, #b; A\nc"))
        assertEquals(32, BookmarkOps.normalizeTag("x".repeat(50)).length)
    }

    @Test
    fun tagCountsListTheMostUsedFirst() {
        val list = listOf(bm(1, tags = listOf("a", "b")), bm(2, tags = listOf("A")))
        val counts = BookmarkOps.allTags(list)
        assertEquals(listOf("a", "b"), counts.map { it.first.lowercase() })
        assertEquals(listOf(2, 1), counts.map { it.second })
    }

    @Test
    fun renamingAndDeletingTagsAndFolders() {
        val list = listOf(bm(1, tags = listOf("old", "x"), folder = "Work"), bm(2, tags = listOf("x")))
        val renamed = BookmarkOps.renameTag(list, "OLD", "new")
        assertEquals(listOf("x", "new"), renamed[0].tags)
        assertEquals(listOf("x"), renamed[1].tags)
        assertEquals(listOf("old"), BookmarkOps.deleteTag(list, "X")[0].tags)
        assertEquals("Job", BookmarkOps.renameFolder(list, "work", "Job")[0].folder)
        assertEquals("", BookmarkOps.deleteFolder(list, "Work")[0].folder)
    }

    @Test
    fun pinTogglesAndRemoveDeletes() {
        val list = listOf(bm(1), bm(2))
        val pinned = BookmarkOps.togglePin(list, 2L)
        assertTrue(pinned.first { it.id == 2L }.pinned)
        assertFalse(BookmarkOps.togglePin(pinned, 2L).first { it.id == 2L }.pinned)
        assertEquals(listOf(1L), BookmarkOps.remove(list, 2L).map { it.id })
    }

    @Test
    fun updateKeepsTheLinkAndFallsBackToTheAddressForAnEmptyTitle() {
        val list = listOf(bm(1, url = "https://example.com/x"))
        val updated = BookmarkOps.update(list, 1L, "", " Read later ", listOf("#one", "One", "two"), " note ")
        assertEquals("example.com/x", updated[0].title)
        assertEquals("Read later", updated[0].folder)
        assertEquals(listOf("one", "two"), updated[0].tags)
        assertEquals("note", updated[0].note)
        assertEquals("https://example.com/x", updated[0].url)
    }

    @Test
    fun facebookLinksAreRecognised() {
        listOf("https://m.facebook.com/x", "https://www.facebook.com/", "https://fb.watch/abc").forEach {
            assertTrue(it, BookmarkOps.isFacebookUrl(it))
        }
        listOf("https://example.com/facebook.com", "https://notfacebook.com/", "not a url").forEach {
            assertFalse(it, BookmarkOps.isFacebookUrl(it))
        }
    }
}
