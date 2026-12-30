package com.eepiemi.materialbook

import com.eepiemi.materialbook.bookmarks.Bookmark
import com.eepiemi.materialbook.bookmarks.BookmarkMerge
import com.eepiemi.materialbook.bookmarks.BookmarkOps
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class BookmarkLimitTest {

    @Test
    fun theLimitIsTwentyThousand() {
        assertEquals(20_000, BookmarkOps.MAX_BOOKMARKS)
    }

    @Test
    fun aHugeFileIsCappedAndEveryIdIsUnique() {
        val incoming = (1..25_000).map { Bookmark(0L, "https://example.com/p/$it", "t$it") }
        val result = BookmarkMerge.merge(emptyList(), incoming)
        assertEquals(20_000, result.list.size)
        assertEquals(20_000, result.added)
        assertEquals(20_000, result.list.map { it.id }.toSet().size)
    }

    @Test
    fun importingAgainOnAFullListChangesNothing() {
        val incoming = (1..25_000).map { Bookmark(0L, "https://example.com/p/$it", "t$it") }
        val first = BookmarkMerge.merge(emptyList(), incoming)
        val second = BookmarkMerge.merge(first.list, incoming)
        assertEquals(0, second.added)
        assertEquals(0, second.updated)
        assertEquals(20_000, second.list.size)
    }

    @Test
    fun addingToAFullListDropsTheOldestUnpinnedOne() {
        val full = (1..20_000).map { Bookmark(it.toLong(), "https://e.com/$it", "t", createdAt = it.toLong()) }
        val next = BookmarkOps.add(full, "https://e.com/new", "n", "", 99_999L)
        assertEquals(20_000, next.size)
        assertFalse(next.any { it.id == 1L })
        assertTrue(next.any { it.url == "https://e.com/new" })
    }
}
