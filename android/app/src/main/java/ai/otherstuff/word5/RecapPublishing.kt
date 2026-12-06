package ai.otherstuff.word5

import androidx.compose.runtime.*
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.TimeoutCancellationException

/** Feedback belongs to this recap action, never to the daily result or backup. */
class RecapPublishing {
    var status by mutableStateOf("Ready to share your recap. Review the card and text, then confirm."); private set
    var busy by mutableStateOf(false); private set
    var failed by mutableStateOf(false); private set
    fun reset(){if(!busy){status="Ready to share your recap. Review the card and text, then confirm.";failed=false}}
    fun progress(message:String){status=message}
    fun blocked(message:String){if(!busy){status=message;failed=true}}
    fun cancel(){if(busy){busy=false;failed=true;status="Recap sharing cancelled. A card upload or sent post may already be public. Retry here keeps any signed post."}}
    suspend fun attempt(current:()->Boolean,action:suspend()->String):String {
        busy=true;failed=false;status="Preparing recap card…"
        try {
            val result=action()
            check(current()){"Recap account changed"}
            status="$result. Relay acceptance confirmed for this recap.";return result
        } catch(e:TimeoutCancellationException){
            if(current()){failed=true;status="Recap sharing timed out. Unlock Amber and check your connection, then retry. A sent post may already be public; retry here reuses any signed post."}
            throw e
        } catch(e:CancellationException){
            if(current())cancel()
            throw e
        } catch(e:RecapUploadRejected){
            if(current()){failed=true;status="Card upload failed (${e.statusCode}). Your recap was not posted. Retry when ready."}
            throw e
        } catch(e:Exception){
            if(current()){failed=true;status="Recap not confirmed: ${e.message?:"sharing failed"}. Retry when ready. A card upload or sent post may already be public."}
            throw e
        } finally {if(current())busy=false}
    }
}
