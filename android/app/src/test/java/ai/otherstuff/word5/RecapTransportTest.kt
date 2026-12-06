package ai.otherstuff.word5

import fr.acinq.secp256k1.Secp256k1
import kotlinx.coroutines.*
import okhttp3.*
import okhttp3.mockwebserver.*
import org.json.*
import org.junit.Assert.*
import org.junit.Test

/** Real native HTTP/WebSocket implementations, loopback only, disposable signatures. */
class RecapTransportTest {
    private val key=ByteArray(32){42}
    private fun hex(b:ByteArray)=b.joinToString(""){"%02x".format(it)}
    private val owner=hex(Secp256k1.pubkeyCreate(key).copyOfRange(1,33))
    private fun event():Event {val e=Event(owner,123,1,emptyList(),"Disposable local recap");return e.copy(id=e.hash(),sig=hex(Secp256k1.signSchnorr(unhex(e.hash()),key,ByteArray(32))))}
    @Test fun uploadHttpFailuresAndReadbackContentTypeAreExposed()=runBlocking {
        MockWebServer().use{s->s.start();val transport=RecapBlossomTransport(s.url("/").toString().trimEnd('/'))
            s.enqueue(MockResponse().setResponseCode(503))
            try{transport.put(byteArrayOf(1),"Nostr fixture","a".repeat(64));fail()}catch(e:IllegalStateException){assertTrue(e.message!!.contains("503"))}
            val request=s.takeRequest();assertEquals("PUT",request.method);assertEquals("/upload",request.path);assertEquals("Nostr fixture",request.getHeader("Authorization"));assertEquals("a".repeat(64),request.getHeader("X-SHA-256"))
            s.enqueue(MockResponse().setHeader("Content-Type","image/png").setBody(okio.Buffer().write(byteArrayOf(1,2,3))))
            val read=transport.read(s.url("/card.png").toString());assertEquals("image/png",read.first);assertArrayEquals(byteArrayOf(1,2,3),read.second)
            s.enqueue(MockResponse().setResponseCode(404));try{transport.read(s.url("/missing.png").toString());fail()}catch(e:IllegalStateException){assertTrue(e.message!!.contains("verify"))}
        }
    }
    @Test fun recapUploadSendsCanonicalPaddedBase64OverActualHttp()=runBlocking {
        MockWebServer().use{s->s.start();val transport=RecapBlossomTransport(s.url("/").toString().trimEnd('/'))
            val bytes=byteArrayOf(1,2,3);val hash=hex(java.security.MessageDigest.getInstance("SHA-256").digest(bytes));val url="https://example.com/$hash.png"
            s.enqueue(MockResponse().setHeader("Content-Type","application/json").setBody(JSONObject().put("url",url).put("sha256",hash).put("size",bytes.size).put("type","image/png").toString()))
            assertEquals(url,uploadRecapImage(bytes,owner,{true},{e->e.copy(id=e.hash(),sig=hex(Secp256k1.signSchnorr(unhex(e.hash()),key,ByteArray(32))))},{b,a,h->transport.put(b,a,h)},{"image/png" to bytes}))
            val request=s.takeRequest();val encoded=request.getHeader("Authorization")!!.removePrefix("Nostr ");val decoded=java.util.Base64.getDecoder().decode(encoded)
            assertEquals(encoded,java.util.Base64.getEncoder().encodeToString(decoded));assertEquals(0,encoded.length%4)
            val event=Event.parse(JSONObject(String(decoded)));assertTrue(event.verified());assertEquals(24242,event.kind);assertEquals(hash,event.tag("x"));assertArrayEquals(bytes,request.body.readByteArray())
        }
    }
    private suspend fun relay(reply:(WebSocket,Event)->Unit,block:suspend(String)->Unit){
        MockWebServer().use{s->s.enqueue(MockResponse().withWebSocketUpgrade(object:WebSocketListener(){override fun onMessage(webSocket:WebSocket,text:String){val m=JSONArray(text);assertEquals("EVENT",m.getString(0));reply(webSocket,Event.parse(m.getJSONObject(1)))}}));s.start();block(s.url("/").toString().replace("http:","ws:"))}
    }
    @Test fun onlyMatchingPositiveRelayAckConfirmsRecap()=runBlocking {
        val e=event()
        relay({ws,event->ws.send(array(listOf("OK",event.id,true,"")).toString())}){PublicNostr.publishTo(e,listOf(it),1000)}
        for(mode in listOf("negative","wrong-id","silence"))relay({ws,event->when(mode){"negative"->ws.send(array(listOf("OK",event.id,false,"blocked")).toString());"wrong-id"->ws.send(array(listOf("OK","b".repeat(64),true,"")).toString())}}){url->
            try{PublicNostr.publishTo(e,listOf(url),150);fail("Must not confirm $mode")}catch(e:IllegalStateException){assertTrue(e.message!!.contains("No relay confirmed"))}
        }
    }
}
