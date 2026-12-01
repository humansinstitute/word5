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
import java.util.Base64
import java.util.UUID
import java.util.concurrent.TimeUnit

/** Private HTTP only. Neither report text nor authentication events enter a relay. */
class BugReportHttp(private val http:OkHttpClient = OkHttpClient.Builder().followRedirects(false).followSslRedirects(false).callTimeout(30,TimeUnit.SECONDS).build()) {
    suspend fun post(url:String,body:String,auth:Event):JSONObject = withContext(Dispatchers.IO) {
        val token=Base64.getEncoder().encodeToString(auth.json().toString().toByteArray(Charsets.UTF_8))
        http.newCall(Request.Builder().url(url).header("Authorization","Nostr $token").post(body.toRequestBody("application/json; charset=utf-8".toMediaType())).build()).execute().use { response ->
            val data=JSONObject(String(response.body.byteStream().use{it.readBounded(6_000_000)},Charsets.UTF_8))
            if(!response.isSuccessful || !data.optBoolean("ok"))throw ApiRejection("Report request failed (${response.code}). Draft kept; retry when online.",response.code)
            data
        }
    }
}

data class BugSummary(val id:String,val title:String,val status:String,val revision:Long,val createdAt:Long,val updatedAt:Long)
data class BugMessage(val id:String,val authorRole:String,val body:String,val createdAt:Long)
data class BugReport(val summary:BugSummary,val description:String,val ownerPubkey:String,val context:JSONObject,val messages:List<BugMessage>)
data class BugPage(val reports:List<BugSummary>,val nextCursor:String?)
val bugStatuses=mapOf("open" to "Open","investigating" to "Investigating","needs_info" to "Needs information","fixed" to "Fixed","closed" to "Closed")
private fun bugTime(data:JSONObject,key:String)=data.longValue(key).also{require(it in 0..253402300799999L)}
private fun bugText(data:JSONObject,key:String,max:Int):String = data.getString(key).also{require(it.length<=max)}
fun parseBugSummary(data:JSONObject):BugSummary {
    val status=data.getString("status");require(status in bugStatuses)
    return BugSummary(bugText(data,"id",128),bugText(data,"title",120),status,data.longValue("revision").also{require(it>0)},bugTime(data,"createdAt"),bugTime(data,"updatedAt"))
}
fun parseBugReport(data:JSONObject,owner:String):BugReport {
    require(data.getString("ownerPubkey")==owner){"Report account mismatch"}
    val messages=data.getJSONArray("messages");require(messages.length()<=200)
    val context=data.getJSONObject("context")
    require(context.getString("client") in listOf("android","web"));bugText(context,"version",80);context.longValue("periodId")
    return BugReport(parseBugSummary(data),bugText(data,"description",6000),owner,context,List(messages.length()){i->
        val row=messages.getJSONObject(i);val role=row.getString("authorRole");require(role in listOf("player","support"))
        BugMessage(bugText(row,"id",128),role,bugText(row,"body",4000),bugTime(row,"createdAt"))
    })
}

/** Epoch checks at approval AND acknowledgement prevent old-account requests/results. */
class BugReportsClient(private val signer:NativeSigner,private val base:String=BuildConfig.API_BASE,private val transport:suspend(String,String,Event)->JSONObject=BugReportHttp()::post,private val clock:()->Long=System::currentTimeMillis) {
    private var epoch=0
    fun invalidate(){epoch++}
    private suspend fun request(owner:String,action:String,body:String,onDispatch:()->Unit={}):JSONObject {
        require(owner.matches(Regex("[0-9a-f]{64}")))
        val token=epoch
        val url=base.trimEnd('/')+"/api/bug-reports/"+action
        val draft=Event(owner,clock()/1000,27235,listOf(listOf("u",url),listOf("method","POST"),listOf("payload",sha256(body)),listOf("nonce",UUID.randomUUID().toString())),"")
        val signed=signer.sign(draft)
        currentCoroutineContext().ensureActive()
        check(token==epoch){"Account changed. Draft kept."}
        require(signed.samePayload(draft)&&signed.verified()) {"Amber returned a different request"}
        check(kotlin.math.abs(clock()-signed.created*1000)<60000){"Amber approval expired. Retry."}
        onDispatch()
        return transport(url,body,signed).also { currentCoroutineContext().ensureActive();check(token==epoch){"Account changed. Draft kept."};check(it.optBoolean("ok")){"Report request failed. Draft kept."} }
    }
    suspend fun list(owner:String,cursor:String?=null):BugPage {
        val body=JSONObject().put("scope","mine").put("limit",20).also{if(cursor!=null)it.put("cursor",cursor)}
        val response=request(owner,"list",body.toString());val rows=response.getJSONArray("reports");require(rows.length()<=20)
        return BugPage(List(rows.length()){parseBugSummary(rows.getJSONObject(it))},if(response.isNull("nextCursor"))null else bugText(response,"nextCursor",2000))
    }
    suspend fun get(owner:String,id:String):BugReport = parseBugReport(request(owner,"get",JSONObject().put("reportId",id).toString()).getJSONObject("report"),owner).also{require(it.summary.id==id)}
    suspend fun mutate(owner:String,action:String,body:String,onDispatch:()->Unit={}):BugReport {
        require(action in listOf("create","reply"))
        return parseBugReport(request(owner,action,body,onDispatch).getJSONObject("report"),owner).also{if(action=="reply")require(it.summary.id==JSONObject(body).getString("reportId"))}
    }
}

/** A pending mutation keeps its exact bytes/id across retry, never a signed token. */
data class BugMutation(val action:String,val body:String)
class BugDraft {
    var title=""
    var description=""
    val replies=mutableMapOf<String,String>()
    var pending:BugMutation?=null;private set
    var uncertain=false;private set
    fun create(version:String,period:Long):BugMutation {
        pending?.let{check(it.action=="create"){"Retry the pending reply first"};return it}
        require(title.trim().isNotEmpty()&&title.length<=120 && description.trim().isNotEmpty()&&description.length<=6000){"Enter a title (120 characters) and description (6000 characters)."}
        return BugMutation("create",JSONObject().put("clientRequestId",UUID.randomUUID().toString()).put("title",title.trim()).put("description",description.trim()).put("context",JSONObject().put("client","android").put("version",version).put("periodId",period)).toString()).also{pending=it}
    }
    fun reply(id:String):BugMutation {
        pending?.let{check(it.action=="reply"&&JSONObject(it.body).getString("reportId")==id){"Retry the pending report first"};return it}
        val text=replies[id].orEmpty();require(text.trim().isNotEmpty()&&text.length<=4000){"Enter a reply (4000 characters)."}
        return BugMutation("reply",JSONObject().put("clientRequestId",UUID.randomUUID().toString()).put("reportId",id).put("body",text.trim()).toString()).also{pending=it}
    }
    fun dispatched(mutation:BugMutation){check(pending==mutation);uncertain=true}
    fun failed(mutation:BugMutation,definitive:Boolean=false){if(pending==mutation&&(!uncertain||definitive))rejected()}
    fun cancelBeforeDispatch(){if(!uncertain)rejected()}
    private fun rejected(){pending=null;uncertain=false}
    fun acknowledged(mutation:BugMutation) {
        check(pending==mutation)
        if(mutation.action=="create"){title="";description=""}else replies.remove(JSONObject(mutation.body).getString("reportId"))
        rejected()
    }
}
