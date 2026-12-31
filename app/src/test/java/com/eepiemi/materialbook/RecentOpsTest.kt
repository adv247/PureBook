package com.eepiemi.materialbook

import com.eepiemi.materialbook.bookmarks.RecentOps
import com.eepiemi.materialbook.bookmarks.RecentPost
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test

class RecentOpsTest {
    private val day = 24L * 60 * 60 * 1000
    private val now = 1_800_000_000_000L
    private fun post(url: String, seenAt: Long = now, title: String = "t") = RecentPost(url, title, seenAt = seenAt)
    private fun real(n: Int) = "https://www.facebook.com/u/posts/1000000$n"

    @Test
    fun theWindowIsSevenDaysAndTheCapIsTenThousand() {
        assertEquals(7 * day, RecentOps.TTL_MS)
        assertEquals(10_000, RecentOps.MAX_ITEMS)
    }

    @Test
    fun realPostLinksAreAccepted() {
        listOf(
            "https://www.facebook.com/61589513284947/posts/122132738901317109",
            "https://www.facebook.com/groups/123/permalink/456/",
            "https://www.facebook.com/permalink.php?story_fbid=pfbid02abc&id=99",
            "https://www.facebook.com/reel/123456789",
            "https://www.facebook.com/watch/?v=123",
            "https://fb.watch/abc123/",
            "https://www.facebook.com/photo.php?fbid=123",
            "https://www.facebook.com/123456789012345",
            "https://www.facebook.com/share/p/1AbCdEf/",
            "https://www.facebook.com/page/posts/pfbid0abcXYZ",
        ).forEach { assertTrue(it, RecentOps.isRealPostLink(it)) }
    }

    @Test
    fun homePageProfilesTabsAndTemporaryLinksAreRejected() {
        listOf(
            "https://m.facebook.com/?pb_post=1qhvayv",
            "https://www.facebook.com/",
            "https://www.facebook.com/someuser",
            "https://www.facebook.com/someuser/posts/",
            "https://www.facebook.com/someuser/videos",
            "https://www.facebook.com/groups/123/",
            "https://www.facebook.com/permalink.php?id=99",
            "https://www.facebook.com/watch/",
            "https://example.com/posts/123",
            "not a link",
            "",
        ).forEach { assertFalse(it, RecentOps.isRealPostLink(it)) }
    }

    @Test
    fun aPostWithoutARealLinkIsNotRecorded() {
        val list = RecentOps.record(emptyList(), listOf(post("https://m.facebook.com/?pb_post=abc")), now)
        assertTrue(list.isEmpty())
    }

    @Test
    fun seeingAPostAgainMovesItToTheTopWithoutDuplicating() {
        val first = RecentOps.record(emptyList(), listOf(post(real(1)), post(real(2))), now)
        val again = RecentOps.record(first, listOf(post("https://m.facebook.com/u/posts/10000001/")), now + 1000)
        assertEquals(2, again.size)
        assertEquals(now + 1000, again.first().seenAt)
        assertTrue(RecentOps.key(again.first().url) == RecentOps.key(real(1)))
    }

    @Test
    fun aSecondSightingKeepsTheTitleItAlreadyHad() {
        val first = RecentOps.record(emptyList(), listOf(post(real(1), title = "Title")), now)
        val again = RecentOps.record(first, listOf(post(real(1), title = "")), now + 5)
        assertEquals("Title", again.single().title)
    }

    @Test
    fun entriesOlderThanSevenDaysAreDroppedWhenRecording() {
        val old = post(real(1), seenAt = now - 7 * day - 1)
        val fresh = post(real(2), seenAt = now - 6 * day)
        val list = RecentOps.record(listOf(old, fresh), listOf(post(real(3))), now)
        assertEquals(listOf(real(3), real(2)), list.map { it.url })
    }

    @Test
    fun anEntryExactlySevenDaysOldIsKeptAndPurgeAloneDropsTheRest() {
        val edge = post(real(1), seenAt = now - 7 * day)
        val gone = post(real(2), seenAt = now - 8 * day)
        assertEquals(listOf(edge), RecentOps.purge(listOf(edge, gone), now))
    }

    @Test
    fun theListIsNewestFirst() {
        val list = RecentOps.record(listOf(post(real(1), seenAt = now - 10), post(real(2), seenAt = now - 5)), emptyList(), now)
        assertEquals(listOf(real(2), real(1)), list.map { it.url })
    }

    @Test
    fun theListIsCappedAtTenThousandKeepingTheNewest() {
        val many = (1..10_005).map { RecentPost("https://www.facebook.com/u/posts/$it", "t", seenAt = now - 10_005 + it) }
        val list = RecentOps.record(emptyList(), many, now)
        assertEquals(10_000, list.size)
        assertEquals("https://www.facebook.com/u/posts/10005", list.first().url)
        assertFalse(list.any { it.url.endsWith("/posts/1") })
    }

    @Test
    fun removeAndClearWork() {
        val list = RecentOps.record(emptyList(), listOf(post(real(1)), post(real(2))), now)
        assertEquals(listOf(real(2)), RecentOps.remove(list, real(1) + "/").map { it.url }.filter { it == real(2) })
        assertEquals(1, RecentOps.remove(list, real(1)).size)
        assertTrue(RecentOps.clear().isEmpty())
    }

    @Test
    fun savingAsABookmarkKeepsTheDetails() {
        val p = RecentPost(real(1), "", author = "An", source = "Group", text = "body", postedAt = 5L, seenAt = now)
        val b = RecentOps.toBookmark(p, "Test", listOf("x"), now)
        assertEquals(real(1), b.url)
        assertEquals("An", b.title)
        assertEquals("Test", b.folder)
        assertEquals(listOf("x"), b.tags)
        assertEquals("body", b.text)
        assertEquals(5L, b.postedAt)
    }
}
