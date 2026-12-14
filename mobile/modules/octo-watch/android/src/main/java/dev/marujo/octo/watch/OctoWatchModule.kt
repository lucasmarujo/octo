package dev.marujo.octo.watch

import android.content.Context
import com.google.android.gms.wearable.MessageClient
import com.google.android.gms.wearable.MessageEvent
import com.google.android.gms.wearable.PutDataMapRequest
import com.google.android.gms.wearable.Wearable
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class OctoWatchModule : Module(), MessageClient.OnMessageReceivedListener {
    private val inbox = Inbox(INBOX_LIMIT)

    private val context: Context?
        get() = appContext.reactContext

    override fun definition() = ModuleDefinition {
        Name(NAME)

        Events(ASK)

        OnCreate {
            context?.let { Wearable.getMessageClient(it).addListener(this@OctoWatchModule) }
        }

        OnDestroy {
            context?.let { Wearable.getMessageClient(it).removeListener(this@OctoWatchModule) }
        }

        OnStartObserving {
            inbox.listen { text -> sendEvent(ASK, mapOf(TEXT to text)) }
        }

        OnStopObserving {
            inbox.listen(null)
        }

        Function("publish") { text: String ->
            val current = context ?: return@Function
            val request = PutDataMapRequest.create(SNAPSHOT_PATH)
            request.dataMap.putString(TEXT, text)
            Wearable.getDataClient(current).putDataItem(request.asPutDataRequest().setUrgent())
            Unit
        }

        Function("send") { text: String ->
            val current = context ?: return@Function
            val bytes = text.toByteArray(Charsets.UTF_8)
            val messages = Wearable.getMessageClient(current)
            Wearable.getNodeClient(current).connectedNodes.addOnSuccessListener { nodes ->
                for (node in nodes) messages.sendMessage(node.id, NEWS_PATH, bytes)
            }
            Unit
        }

        Function("drain") {
            inbox.drain()
        }
    }

    override fun onMessageReceived(event: MessageEvent) {
        if (event.path != ASK_PATH) return
        inbox.receive(String(event.data, Charsets.UTF_8))
    }

    companion object {
        private const val NAME = "OctoWatch"
        private const val ASK = "ask"
        private const val TEXT = "text"
        private const val INBOX_LIMIT = 32
        const val SNAPSHOT_PATH = "/octo/snapshot"
        const val NEWS_PATH = "/octo/news"
        const val ASK_PATH = "/octo/ask"
    }
}
