package dev.marujo.octo.watch

class Inbox(private val limit: Int) {
    private val items = ArrayDeque<String>()
    private var listener: ((String) -> Unit)? = null

    @Synchronized
    fun listen(listener: ((String) -> Unit)?) {
        this.listener = listener
    }

    fun receive(text: String) {
        val heard = synchronized(this) {
            val current = listener
            if (current == null) {
                items.addLast(text)
                while (items.size > limit) items.removeFirst()
            }
            current
        }
        heard?.invoke(text)
    }

    @Synchronized
    fun drain(): List<String> {
        val taken = items.toList()
        items.clear()
        return taken
    }
}
