package dev.marujo.octo.watch

import org.junit.Assert.assertEquals
import org.junit.Test

class InboxTest {
    @Test
    fun asksWaitUntilSomeoneListensAndOnlyTheNewestAreKept() {
        val inbox = Inbox(2)
        inbox.receive("one")
        inbox.receive("two")
        inbox.receive("three")
        assertEquals(listOf("two", "three"), inbox.drain())
        assertEquals(emptyList<String>(), inbox.drain())
    }

    @Test
    fun aListenerHearsAsksAtOnceAndNothingIsKeptForLater() {
        val inbox = Inbox(2)
        val heard = mutableListOf<String>()
        inbox.listen { heard.add(it) }
        inbox.receive("link")
        assertEquals(listOf("link"), heard)
        assertEquals(emptyList<String>(), inbox.drain())
        inbox.listen(null)
        inbox.receive("refresh")
        assertEquals(listOf("refresh"), inbox.drain())
    }
}
