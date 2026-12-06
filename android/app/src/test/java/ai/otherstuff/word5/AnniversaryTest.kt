package ai.otherstuff.word5

import fr.acinq.secp256k1.Secp256k1
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.runBlocking
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test

class AnniversaryTest {
    private fun hex(bytes:ByteArray)=bytes.joinToString(""){"%02x".format(it)}
    private val key=ByteArray(32){42}
    private val owner=hex(Secp256k1.pubkeyCreate(key).copyOfRange(1,33))
    private fun sign(e:Event)=e.copy(id=e.hash(),sig=hex(Secp256k1.signSchnorr(unhex(e.hash()),key,ByteArray(32))))
    private fun recap(counts:List<Int> = listOf(1,2,5,5,2,1,4))=YearRecap(RecapPerson(owner,"Alice"),counts.sum(),counts.take(6).sum(),counts,RecapPerson("b".repeat(64),"Twin"),"2025-12-06","2026-12-05","Public fixture")
    @Test fun modalTiesAndSixthWinsUseAllGamesIncludingLosses(){val r=recap();assertEquals("3 / 4",r.common);assertEquals("5%",r.almostLost);assertEquals("80%",r.winRate);val empty=recap(List(7){0});assertEquals("—",empty.common);assertEquals("—",empty.winRate)}
    @Test fun birthdayDraftAndDefaultPostStartExactlyAndPreserveStatsTwinTagsAndLink(){val r=recap();val draft=r.draft();assertTrue(draft.startsWith("Happy Birthday #word5 !\n\nMost common guesses 3 / 4"));assertTrue(draft.contains("Almost lost (guess 6) 5%"));assertTrue(draft.contains("Win rate 80%"));val e=r.post(owner,draft,"https://example.com/card.png",1);assertTrue(e.content.startsWith("Happy Birthday #word5 !\n"));assertTrue(e.content.contains("nostr:${r.twin!!.npub}"));assertTrue(e.tags.contains(listOf("p",r.twin!!.pubkey)));assertTrue(e.tags.contains(listOf("t","word5")));assertTrue(e.content.contains(r.link));assertTrue(e.content.endsWith("https://example.com/card.png"))}
    @Test fun editedPostStillIncludesTwinMentionTagImageAndLink(){val r=recap();val e=r.post(owner,"Edited draft","https://example.com/card.png",1);assertTrue(e.content.contains("nostr:${r.twin!!.npub}"));assertTrue(e.tags.contains(listOf("p",r.twin!!.pubkey)));assertTrue(e.content.contains(r.link));assertTrue(e.content.endsWith("https://example.com/card.png"));assertFalse(e.content.contains("guesses=["))}
    @Test fun serverStatusControlsBeforeStartThroughoutWeekAndAfterEnd(){listOf(false to false,true to true,true to true,true to false).forEach{(available,birthday)->val s=AnniversaryStatus.parse(JSONObject().put("available",available).put("birthdayAvailable",birthday));assertEquals(available,s.available);assertEquals(birthday,s.birthday)};assertFalse(AnniversaryStatus.parse(JSONObject().put("available",false).put("birthdayAvailable",true)).birthday)}
    @Test fun mismatchedAccountAndMalformedTotalsRejected(){val r=recap();val j=JSONObject().put("player",JSONObject().put("pubkey",owner).put("name","Alice")).put("games",20).put("wins",16).put("distribution",JSONObject().apply{listOf("1","2","3","4","5","6","X").forEachIndexed{i,k->put(k,r.counts[i])}}).put("from",r.from).put("cutoff",r.cutoff).put("source",r.source);assertEquals(20,YearRecap.parse(j,owner).games);try{YearRecap.parse(j,"c".repeat(64));fail()}catch(_:IllegalArgumentException){};j.put("games",21);try{YearRecap.parse(j,owner);fail()}catch(_:IllegalArgumentException){}}
    @Test fun lostRelayAckRetriesExactSignedBytesWithoutNewUploadOrSignature()=runBlocking {
        val publication=RecapPublication();val r=recap();var renders=0;var uploads=0;var signatures=0;val posted=mutableListOf<Event>()
        suspend fun attempt()=publication.publish(r,"edited",{true},{renders++;byteArrayOf(1)},{uploads++;"https://example.com/card.png"},{signatures++;sign(it)},{posted+=it;if(posted.size==1)error("Lost acknowledgement")})
        try{attempt();fail()}catch(_:IllegalStateException){};assertEquals("Recap posted to Nostr",attempt());attempt();assertEquals(1,renders);assertEquals(1,uploads);assertEquals(1,signatures);assertEquals(2,posted.size);assertEquals(posted[0],posted[1]);assertTrue(posted[0].verified())
    }
    @Test fun uploadFailureAndAmberCancellationNeverPublish()=runBlocking {
        var posted=0;var signed=0
        try{RecapPublication().publish(recap(),"",{true},{byteArrayOf(1)},{error("Offline")},{signed++;sign(it)},{posted++});fail()}catch(_:IllegalStateException){};assertEquals(0,signed)
        try{RecapPublication().publish(recap(),"",{true},{byteArrayOf(1)},{"https://example.com/card.png"},{throw CancellationException("Declined")},{posted++});fail()}catch(_:CancellationException){};assertEquals(0,posted)
    }
    @Test fun accountSwitchDuringUploadNeverSignsOrPublishes()=runBlocking {
        var current=true;var signed=false
        try{RecapPublication().publish(recap(),"",{current},{byteArrayOf(1)},{current=false;"https://example.com/card.png"},{signed=true;sign(it)},{fail("Must not publish")});fail()}catch(_:IllegalStateException){};assertFalse(signed)
    }
    @Test fun changedSignerPayloadIsRejected()=runBlocking {
        try{RecapPublication().publish(recap(),"",{true},{byteArrayOf(1)},{"https://example.com/card.png"},{sign(it.copy(content="Changed"))},{fail("Must not publish")});fail()}catch(_:IllegalArgumentException){}
    }
    @Test fun editedRetrySignsNewTextAndReusesPublicImage()=runBlocking {
        val p=RecapPublication();val r=recap();var uploads=0;val events=mutableListOf<Event>()
        suspend fun attempt(text:String)=p.publish(r,text,{true},{byteArrayOf(1)},{uploads++;"https://example.com/card.png"},{sign(it)},{events+=it;if(events.size==1)error("Relay unavailable")})
        try{attempt("Original");fail()}catch(_:IllegalStateException){};attempt("Edited");assertEquals(1,uploads);assertNotEquals(events[0].id,events[1].id);assertTrue(events[1].content.startsWith("Edited"))
    }
    @Test fun navigationInvalidationDuringUploadNeverSignsOrPublishes()=runBlocking {
        val p=RecapPublication();var signed=false
        try{p.publish(recap(),"",{true},{byteArrayOf(1)},{p.invalidate();"https://example.com/card.png"},{signed=true;sign(it)},{fail("Must not publish")});fail()}catch(_:IllegalStateException){};assertFalse(signed)
    }
    @Test fun blossomAuthorizationAndExactReadback()=runBlocking {
        val bytes=byteArrayOf(1,2,3);var url="";var hash=""
        val result=uploadRecapImage(bytes,owner,{true},{draft->assertEquals("blossom.primal.net",draft.tag("server"));assertEquals(24242,draft.kind);sign(draft)},
            {actual,auth,h->assertArrayEquals(bytes,actual);val encoded=auth.removePrefix("Nostr ");assertEquals(0,encoded.length%4);val decoded=java.util.Base64.getDecoder().decode(encoded);assertEquals(encoded,java.util.Base64.getEncoder().encodeToString(decoded));val e=Event.parse(JSONObject(String(decoded)));assertTrue(e.verified());hash=h;url="https://example.com/$h.png";JSONObject().put("url",url).put("sha256",h).put("size",bytes.size).put("type","image/png")},
            {actual->assertEquals(url,actual);"image/png" to bytes})
        assertEquals(url,result);assertEquals(64,hash.length)
    }
    @Test fun blossomRejectsMismatchAndAccountSwitchBeforePut()=runBlocking {
        val bytes=byteArrayOf(1,2,3);var current=true;var puts=0
        try{uploadRecapImage(bytes,owner,{current},{current=false;sign(it)},{_,_,_->puts++;JSONObject()},{"image/png" to bytes});fail()}catch(_:IllegalStateException){};assertEquals(0,puts)
        try{uploadRecapImage(bytes,owner,{true},{sign(it)},{_,_,h->JSONObject().put("url","https://example.com/$h.png").put("sha256",h).put("size",bytes.size).put("type","image/png")},{"image/png" to byteArrayOf(9)});fail()}catch(_:IllegalArgumentException){}
    }

}
