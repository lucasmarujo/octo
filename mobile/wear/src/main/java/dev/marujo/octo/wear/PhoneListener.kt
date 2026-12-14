package dev.marujo.octo.wear

import com.google.android.gms.wearable.DataEvent
import com.google.android.gms.wearable.DataEventBuffer
import com.google.android.gms.wearable.DataMapItem
import com.google.android.gms.wearable.MessageEvent
import com.google.android.gms.wearable.WearableListenerService

class PhoneListener : WearableListenerService() {
    override fun onDataChanged(events: DataEventBuffer) {
        events.forEach { event ->
            if (event.type == DataEvent.TYPE_CHANGED && event.dataItem.uri.path == Wrist.SNAPSHOT_PATH) {
                DataMapItem.fromDataItem(event.dataItem).dataMap.getString(Wrist.TEXT)?.let { Wrist.accept(this, it) }
            }
        }
    }

    override fun onMessageReceived(event: MessageEvent) {
        if (event.path == Wrist.NEWS_PATH) Wrist.hear(String(event.data, Charsets.UTF_8))
    }
}
