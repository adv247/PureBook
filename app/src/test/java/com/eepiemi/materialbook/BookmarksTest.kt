package com.eepiemi.materialbook

import com.eepiemi.materialbook.bookmarks.Bookmark
import com.eepiemi.materialbook.bookmarks.BookmarkOps
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class BookmarksTest {

    private fun bm(
        id: Long,
        pinned: Boolean = false,
        folder: String = "",
        url: String = "https://m.facebook.com/p/$id",
    ) = Bookmark(id, url, "t$id", folder, pinned, createdAt = id)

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
        assertEquals(2, BookmarkOps.inFolder(list, "WORK").size)
        assertEquals(3, BookmarkOps.inFolder(list, null).size)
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
        val updated = BookmarkOps.update(list, 1L, "", " Read later ")
        assertEquals("example.com/x", updated[0].title)
        assertEquals("Read later", updated[0].folder)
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
