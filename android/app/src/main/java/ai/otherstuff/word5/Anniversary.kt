package ai.otherstuff.word5

import org.json.JSONObject
import kotlin.math.roundToInt
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.ensureActive

/** Public snapshot only: deliberately accepts no State, Game or backup data. */
data class RecapPerson(val pubkey:String,val name:String,val picture:String="") {
    val npub get()=encodeNpub(pubkey)
    companion object { fun parse(j:JSONObject)=RecapPerson(amberPublicKey(j.getString("pubkey")),j.getString("name").take(64),safeProfilePicture(j.optString("picture"))) }
}
data class AnniversaryStatus(val available:Boolean=false,val birthday:Boolean=false) {
    companion object { fun parse(j:JSONObject)=AnniversaryStatus(j.getBoolean("available"),j.getBoolean("available")&&j.getBoolean("birthdayAvailable")) }
}
data class YearRecap(val player:RecapPerson,val games:Int,val wins:Int,val counts:List<Int>,val twin:RecapPerson?,val from:String,val cutoff:String,val source:String) {
    val common get()=counts.take(6).maxOrNull()?.takeIf{it>0}?.let{max->counts.take(6).mapIndexedNotNull{i,n->if(n==max)(i+1).toString() else null}.joinToString(" / ")}?:"—"
    fun percent(n:Int)=if(games==0)"—" else "${(n*100.0/games).roundToInt()}%"
    val almostLost get()=percent(counts[5])
    val winRate get()=percent(wins)
    val link get()=BuildConfig.API_BASE+"anniversary/"+player.npub
    fun draft()="Happy Birthday #word5 !\n\nMost common guesses $common · Almost lost (guess 6) $almostLost · Win rate $winRate."+(twin?.let{"\nMy Word5 twin: nostr:${it.npub}"}?:"")+"\n$link\n#Word5"
    fun post(owner:String,text:String,image:String,created:Long):Event {
        require(owner==player.pubkey)
        require(safeProfilePicture(image).isNotEmpty())
        val mention=twin?.let{"nostr:${it.npub}"}
        val content=text.trim()+(if(mention!=null&&!text.contains(mention))"\nMy Word5 twin: $mention" else "")+(if(!text.contains(link))"\n$link" else "")+"\n$image"
        val tags=listOf(listOf("t","word5"),listOf("imeta","url $image","m image/png","dim 1200x630"))+(twin?.let{listOf(listOf("p",it.pubkey))}?:emptyList())
        return Event(owner,created,1,tags,content)
    }
    companion object { fun parse(j:JSONObject,owner:String):YearRecap {
        val player=RecapPerson.parse(j.getJSONObject("player"));require(player.pubkey==owner){"Recap account changed"}
        val d=j.getJSONObject("distribution");val counts=listOf("1","2","3","4","5","6","X").map{d.getInt(it).also{n->require(n in 0..100000)}}
        val games=j.getInt("games");val wins=j.getInt("wins");require(games==counts.sum()&&wins==counts.take(6).sum())
        return YearRecap(player,games,wins,counts,j.optJSONObject("twin")?.getJSONObject("player")?.let{RecapPerson.parse(it)},j.getString("from"),j.getString("cutoff"),j.getString("source"))
    } }
}

/** One explicit confirmation; retries reuse upload and exact signed bytes. Never auto-publishes. */
class RecapPublication {
    private var image:String?=null
    private var signed:Event?=null
    private var confirmed=false
    private var contentKey:String?=null
    private var active=true
    fun invalidate(){active=false}
    fun isActive()=active
    fun edited(){confirmed=false}
    fun confirmedEventId()=if(confirmed)signed?.id else null
    suspend fun publish(recap:YearRecap,text:String,current:()->Boolean,render:suspend()->ByteArray,upload:suspend(ByteArray)->String,sign:suspend(Event)->Event,publish:suspend(Event)->Unit,progress:(String)->Unit={}):String {
        suspend fun guard(){currentCoroutineContext().ensureActive();check(active&&current()){"Recap account changed"}}
        guard();val key=recap.link+"\n"+text
        if(contentKey!=key){signed=null;confirmed=false;contentKey=key}
        if(confirmed)return "Recap posted to Nostr"
        if(image==null){progress("Preparing recap card…");val bytes=render();guard();progress("Approve the card upload in Amber. Uploading and verifying the public card…");image=upload(bytes);guard()}
        if(signed==null){progress("Card verified. Approve your recap post in Amber…");val draft=recap.post(recap.player.pubkey,text,image!!,System.currentTimeMillis()/1000);val event=sign(draft);guard();require(event.pubkey==draft.pubkey&&event.kind==draft.kind&&event.tags==draft.tags&&event.content==draft.content&&event.created==draft.created&&event.verified()){"Signer changed recap"};signed=event}
        guard();progress("Sending recap to Nostr. Waiting for relay acceptance…");publish(signed!!);guard();confirmed=true;return "Recap posted to Nostr"
    }
}
