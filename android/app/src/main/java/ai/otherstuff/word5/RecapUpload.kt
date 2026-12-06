package ai.otherstuff.word5

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.withContext
import okhttp3.OkHttpClient
import okhttp3.Request
import okhttp3.MediaType.Companion.toMediaType
import okhttp3.RequestBody.Companion.toRequestBody
import org.json.JSONObject
import java.net.URI
import java.util.Base64
import java.util.concurrent.TimeUnit

internal class RecapUploadRejected(val statusCode:Int):IllegalStateException("Card upload failed ($statusCode); nothing posted")

internal class RecapBlossomTransport(private val base:String="https://blossom.primal.net") {
    val client=OkHttpClient.Builder().followRedirects(false).followSslRedirects(false).connectTimeout(12,TimeUnit.SECONDS).readTimeout(30,TimeUnit.SECONDS).build()
    suspend fun put(bytes:ByteArray,authorization:String,hash:String):JSONObject=withContext(Dispatchers.IO){
        client.newCall(Request.Builder().url("$base/upload").header("Authorization",authorization).header("X-SHA-256",hash).put(bytes.toRequestBody("image/png".toMediaType())).build()).execute().use{r->if(!r.isSuccessful)throw RecapUploadRejected(r.code);JSONObject(String(r.body.byteStream().use{it.readBounded(100000)},Charsets.UTF_8))}
    }
    suspend fun read(url:String):Pair<String,ByteArray> = withContext(Dispatchers.IO){client.newCall(Request.Builder().url(url).build()).execute().use{r->check(r.isSuccessful){"Could not verify uploaded card; nothing posted"};r.header("Content-Type").orEmpty().substringBefore(';') to r.body.byteStream().use{it.readBounded(10000000)}}}
}

private val recapBlossom=RecapBlossomTransport()

/** Scoped BUD-11 authorization and exact public PNG readback. No private game inputs. */
suspend fun uploadRecapImage(bytes:ByteArray,owner:String,current:()->Boolean,sign:suspend(Event)->Event,
    put:suspend(ByteArray,String,String)->JSONObject={b,a,h->recapBlossom.put(b,a,h)},
    read:suspend(String)->Pair<String,ByteArray> = {recapBlossom.read(it)}):String {
    suspend fun guard(){currentCoroutineContext().ensureActive();check(current()){"Recap closed or account changed"}}
    guard();require(bytes.size in 1..10000000)
    val hash=java.security.MessageDigest.getInstance("SHA-256").digest(bytes).joinToString(""){"%02x".format(it)}
    val now=System.currentTimeMillis()/1000
    val draft=Event(owner,now-1,24242,listOf(listOf("t","upload"),listOf("x",hash),listOf("server","blossom.primal.net"),listOf("expiration",(now+300).toString())),"Upload public Word5 recap share card")
    val signed=sign(draft);guard();require(signed.samePayload(draft)&&signed.verified()){"Signer changed upload authorization"}
    // Blossom Authorization is standard padded base64, not base64url.
    val authorization="Nostr "+Base64.getEncoder().encodeToString(signed.json().toString().toByteArray(Charsets.UTF_8))
    val descriptor=put(bytes,authorization,hash);guard()
    val url=descriptor.getString("url");val uri=URI(url)
    require(descriptor.getString("sha256")==hash&&descriptor.getInt("size")==bytes.size&&descriptor.getString("type")=="image/png"&&uri.scheme=="https"&&uri.host!=null&&uri.rawUserInfo==null&&uri.rawFragment==null&&uri.path.endsWith("/$hash.png")){"Blossom returned mismatched card details; nothing posted"}
    val stored=read(url);guard();require(stored.first=="image/png"&&stored.second.contentEquals(bytes)){"Uploaded card bytes differ; nothing posted"}
    return url
}
