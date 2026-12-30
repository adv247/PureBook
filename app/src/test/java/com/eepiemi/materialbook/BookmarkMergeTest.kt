package com.eepiemi.materialbook

import com.eepiemi.materialbook.bookmarks.Bookmark
import com.eepiemi.materialbook.bookmarks.BookmarkMerge
import com.eepiemi.materialbook.bookmarks.BookmarkOps
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class BookmarkMergeTest {

    private fun bm(
        id: Long,
        url: String,
        title: String = "t",
        folder: String = "",
        tags: List<String> = emptyList(),
        note: String = "",
        pinned: Boolean = false,
        created: Long = 0L,
    ) = Bookmark(id, url, title, folder, pinned, created, tags, note, "", "", "", 0L)

    @Test
    fun newBookmarksGetFreshIds() {
        val existing = listOf(bm(5, "https://a.com/1"))
        val result = BookmarkMerge.merge(existing, listOf(bm(0, "https://a.com/2"), bm(0, "https://a.com/3")))
        assertEquals(listOf(5L, 6L, 7L), result.list.map { it.id })
        assertEquals(2, result.added)
        assertEquals(0, result.updated)
    }

    @Test
    fun aLinkThatIsAlreadySavedIsMergedNotAdded() {
        val existing = listOf(bm(1, "https://a.com/1", title = "Mine", tags = listOf("x"), note = "mine"))
        val incoming = listOf(
            bm(0, "https://a.com/1/", title = "Theirs", folder = "Work", tags = listOf("Y"), note = "theirs", pinned = true),
        )
        val result = BookmarkMerge.merge(existing, incoming)
        assertEquals(0, result.added)
        assertEquals(1, result.updated)
        val merged = result.list.single()
        assertEquals("Mine", merged.title)
        assertEquals("mine", merged.note)
        assertEquals("Work", merged.folder)
        assertEquals(listOf("x", "Y"), merged.tags)
        assertTrue(merged.pinned)
    }

    @Test
    fun theSameLinkTwiceInTheFileIsAddedOnce() {
        val incoming = listOf(bm(0, "https://a.com/1"), bm(0, "https://a.com/1#top", tags = listOf("z")))
        val result = BookmarkMerge.merge(emptyList(), incoming)
        assertEquals(1, result.list.size)
        assertEquals(1, result.added)
        assertEquals(listOf("z"), result.list[0].tags)
    }

    @Test
    fun importingTheSameFileAgainChangesNothing() {
        val incoming = listOf(bm(0, "https://a.com/1", folder = "Work", tags = listOf("x")), bm(0, "https://a.com/2"))
        val first = BookmarkMerge.merge(emptyList(), incoming)
        val second = BookmarkMerge.merge(first.list, incoming)
        assertEquals(0, second.added)
        assertEquals(0, second.updated)
        assertEquals(first.list, second.list)
    }

    @Test
    fun linksThatAreNotWebAddressesAreSkipped() {
        val incoming = listOf(
            bm(0, "javascript:alert(1)"),
            bm(0, "ftp://example.com/file"),
            bm(0, "   "),
            bm(0, "http://example.com/ok"),
        )
        val result = BookmarkMerge.merge(emptyList(), incoming)
        assertEquals(listOf("http://example.com/ok"), result.list.map { it.url })
    }

    @Test
    fun theUnfiledFolderOfBookmarkProMeansNoFolder() {
        assertEquals("", BookmarkMerge.cleanFolder("Chưa phân loại"))
        assertEquals("", BookmarkMerge.cleanFolder("  Uncategorized "))
        assertEquals("Work", BookmarkMerge.cleanFolder(" Work "))
    }

    @Test
    fun aTitleIsBuiltFromTheAuthorAndTheFirstLine() {
        assertEquals("Ann: Hello", BookmarkMerge.titleFromPost("Ann", "Hello\nworld"))
        assertEquals("First", BookmarkMerge.titleFromPost("", "  \nFirst"))
        assertEquals("", BookmarkMerge.titleFromPost("Ann", ""))
        assertEquals(80, BookmarkMerge.titleFromPost("", "x".repeat(200)).length)
    }

    @Test
    fun aBookmarkWithoutATitleGetsOneFromItsAddress() {
        val result = BookmarkMerge.merge(emptyList(), listOf(bm(0, "https://www.example.com/a/b", title = " ")))
        assertEquals(BookmarkOps.titleFor("https://www.example.com/a/b"), result.list[0].title)
    }
}
