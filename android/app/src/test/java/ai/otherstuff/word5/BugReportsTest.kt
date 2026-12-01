package ai.otherstuff.word5

import fr.acinq.secp256k1.Secp256k1
import kotlinx.coroutines.*
import okhttp3.mockwebserver.MockResponse
import okhttp3.mockwebserver.MockWebServer
import org.json.JSONObject
import org.junit.Assert.*
import org.junit.Test
import java.io.IOException
import java.util.Base64

class BugReportsTest {
    private class Signer:NativeSigner {
        private val key=ByteArray(32){7}
        val owner=Secp256k1.pubkeyCreate(key).copyOfRange(1,33).joinToString(""){"%02x".format(it)}
        var cancel=false;var tamper=false
        var before:suspend()->Unit={}
        override suspend fun sign(event:Event):Event {
            before();check(!cancel){"Amber cancelled"}
            val draft=if(tamper)event.copy(content="tampered")else event
            return draft.copy(id=draft.hash(),sig=Secp256k1.signSchnorr(unhex(draft.hash()),key,ByteArray(32)).joinToString(""){"%02x".format(it)})
        }
        override suspend fun encrypt(owner:String,text:String):String=error("No backup encryption")
        override suspend fun decrypt(owner:String,text:String):String=error("No backup decryption")
    }
    private fun report(owner:String,status:String="open",message:String?=null)=JSONObject().put("id","report-1").put("title","<script>literal title</script>").put("description","Literal <img onerror=alert(1)> & Unicode 🌻").put("ownerPubkey",owner).put("status",status).put("revision",if(message==null)1 else 2).put("createdAt",1796167000000L).put("updatedAt",1796167000100L).put("context",JSONObject().put("client","android").put("version","1.0.13").put("periodId",20789)).put("messages",array(if(message==null)emptyList<JSONObject>()else listOf(JSONObject().put("id","message-1").put("authorRole","support").put("body",message).put("createdAt",1796167000100L))))
    private fun ok(report:JSONObject)=JSONObject().put("ok",true).put("report",report)
    private fun list(owner:String,cursor:String?=null)=JSONObject().put("ok",true).put("reviewer",false).put("reports",array(listOf(report(owner)))).put("nextCursor",cursor?:JSONObject.NULL)
    @Test fun realHttpSignsExactUrlPostUtf8BodyAndFreshAuthOnRetry()=runBlocking {
        val signer=Signer();val server=MockWebServer();server.start()
        try {
            val client=BugReportsClient(signer,server.url("/word5/").toString());val draft=BugDraft().apply{title="Unicode 🌻";description="Literal <script> & report"};val mutation=draft.create("1.0.13",20789)
            repeat(2){server.enqueue(MockResponse().setBody(ok(report(signer.owner)).toString()));client.mutate(signer.owner,"create",mutation.body)}
            val first=server.takeRequest();val second=server.takeRequest();assertEquals("POST",first.method);assertEquals("/word5/api/bug-reports/create",first.path);assertEquals(mutation.body,first.body.readUtf8());assertEquals(mutation.body,second.body.readUtf8())
            fun auth(header:String)=Event.parse(JSONObject(String(Base64.getDecoder().decode(header.removePrefix("Nostr ")),Charsets.UTF_8)))
            val a=auth(first.getHeader("Authorization")!!);val b=auth(second.getHeader("Authorization")!!)
            assertTrue(a.verified());assertEquals(27235,a.kind);assertEquals("",a.content);assertEquals(server.url("/word5/api/bug-reports/create").toString(),a.tags.single{it[0]=="u"}[1]);assertEquals("POST",a.tags.single{it[0]=="method"}[1]);assertEquals(sha256(mutation.body),a.tags.single{it[0]=="payload"}[1]);assertNotEquals(a.id,b.id);assertFalse(isPublicRelayPayload(a));assertEquals(mutation,draft.create("changed",20790))
            val context=JSONObject(mutation.body).getJSONObject("context");assertEquals(setOf("client","version","periodId"),context.keys().asSequence().toSet());assertEquals("android",context.getString("client"));assertTrue(context.get("periodId") is Number)
        }finally{server.shutdown()}
    }
    @Test fun httpRejectsRedirectWithoutForwardingPrivateData()=runBlocking {
        val signer=Signer();val server=MockWebServer();server.start()
        try {server.enqueue(MockResponse().setResponseCode(302).setHeader("Location","http://example.invalid/leak").setBody("{}"));try{BugReportsClient(signer,server.url("/").toString()).list(signer.owner);fail()}catch(_:ApiRejection){};assertEquals(1,server.requestCount)}finally{server.shutdown()}
    }
    @Test fun cancellationAndOfflineKeepDraftAndMutationIdUntilAck()=runBlocking {
        val signer=Signer();var online=false;var calls=0;val client=BugReportsClient(signer,transport={_,_,_->calls++;if(!online)throw IOException();ok(report(signer.owner))})
        val draft=BugDraft().apply{title="Problem";description="Steps"};val mutation=draft.create("1",20789)
        signer.cancel=true;try{client.mutate(signer.owner,"create",mutation.body);fail()}catch(_:IllegalStateException){};assertEquals(0,calls);assertEquals("Steps",draft.description)
        signer.cancel=false;try{client.mutate(signer.owner,"create",mutation.body);fail()}catch(_:IOException){};assertEquals(mutation,draft.create("1",20790));assertEquals("Steps",draft.description)
        online=true;client.mutate(signer.owner,"create",mutation.body);draft.acknowledged(mutation);assertEquals("",draft.description);assertNull(draft.pending)
    }
    @Test fun ownerChangeDuringApprovalStopsHttpAndDuringResponseRejectsResult()=runBlocking {
        val signer=Signer();var calls=0;lateinit var client:BugReportsClient
        client=BugReportsClient(signer,transport={_,_,_->calls++;client.invalidate();list(signer.owner)});signer.before={client.invalidate()}
        try{client.list(signer.owner);fail()}catch(_:IllegalStateException){};assertEquals(0,calls)
        signer.before={};try{client.list(signer.owner);fail()}catch(_:IllegalStateException){};assertEquals(1,calls)
    }
    @Test fun mismatchedExpiredSignatureAndForeignOwnerFailClosed()=runBlocking {
        val signer=Signer();var now=1796167000000L;var calls=0;val client=BugReportsClient(signer,transport={_,_,_->calls++;ok(report("a".repeat(64)))},clock={now})
        signer.tamper=true;try{client.get(signer.owner,"report-1");fail()}catch(_:IllegalArgumentException){};assertEquals(0,calls)
        signer.tamper=false;signer.before={now+=61000};try{client.get(signer.owner,"report-1");fail()}catch(_:IllegalStateException){};assertEquals(0,calls)
        signer.before={};try{client.get(signer.owner,"report-1");fail()}catch(_:IllegalArgumentException){};assertEquals(1,calls)
    }
    @Test fun paginatedOwnScopeSupportRefreshAndClosedReportReply()=runBlocking {
        val signer=Signer();var lists=0;var reply=false
        val client=BugReportsClient(signer,transport={url,body,_->val data=JSONObject(body);when(url.substringAfterLast('/')){
            "list"->{lists++;assertEquals("mine",data.getString("scope"));assertEquals(20,data.getInt("limit"));if(lists>1)assertEquals("next",data.getString("cursor"));list(signer.owner,if(lists==1)"next"else null)}
            "get"->ok(report(signer.owner,"closed",if(reply)"Please retry now"else null))
            else->{assertEquals("More information",data.getString("body"));reply=true;ok(report(signer.owner,"closed","Thanks"))}
        }})
        val page=client.list(signer.owner);assertEquals("next",page.nextCursor);assertNull(client.list(signer.owner,page.nextCursor).nextCursor);assertEquals("closed",client.get(signer.owner,"report-1").summary.status)
        val draft=BugDraft();draft.replies["report-1"]="More information";val mutation=draft.reply("report-1");client.mutate(signer.owner,"reply",mutation.body);draft.acknowledged(mutation);assertEquals("Please retry now",client.get(signer.owner,"report-1").messages.single().body);assertEquals("<script>literal title</script>",page.reports.single().title)
    }
    @Test fun stateRetainsFailedDraftUntilAckAndWipesOnAccountChange()=runBlocking {
        val signer=Signer();var account=signer.owner;var fail=true;val scope=CoroutineScope(SupervisorJob()+Dispatchers.Unconfined)
        try {val state=BugReportState(BugReportsClient(signer,transport={_,_,_->if(fail)throw IOException();ok(report(signer.owner))}),scope,{account},{true},{},{})
            state.accountChanged();state.compose();state.title("Issue");state.description("Repro steps");state.submit();assertFalse(state.busy);assertNotNull(state.draft.pending);assertEquals("Repro steps",state.draft.description);assertTrue(state.status.contains("unconfirmed"))
            fail=false;state.submit();assertNull(state.draft.pending);assertEquals("",state.draft.description);assertEquals("report-1",state.selected!!.summary.id);assertTrue(state.status.contains("saved"))
            account="b".repeat(64);state.accountChanged();assertNull(state.selected);assertTrue(state.rows.isEmpty());assertEquals("",state.draft.description)
        }finally{scope.cancel()}
    }
    @Test fun stateCancelDuringAmberKeepsTextAndRejectsLateResult()=runBlocking {
        val signer=Signer();val wait=CompletableDeferred<Unit>();signer.before={wait.await()};var calls=0;val scope=CoroutineScope(SupervisorJob()+Dispatchers.Unconfined)
        try {val state=BugReportState(BugReportsClient(signer,transport={_,_,_->calls++;ok(report(signer.owner))}),scope,{signer.owner},{true},{},{})
            state.accountChanged();state.compose();state.title("Issue");state.description("Keep me");state.submit();assertTrue(state.busy);state.cancel();wait.complete(Unit);assertFalse(state.busy);assertEquals(0,calls);assertEquals("Keep me",state.draft.description);assertNull(state.draft.pending);state.title("Editable");assertEquals("Editable",state.draft.title);assertNull(state.selected)
        }finally{scope.cancel()}
    }
    @Test fun boundsUnexpectedStatusAndRoleFailClosed() {
        val signer=Signer();assertThrows(IllegalArgumentException::class.java){parseBugReport(report(signer.owner,"unknown"),signer.owner)}
        val draft=BugDraft().apply{title="x".repeat(121);description="text"};assertThrows(IllegalArgumentException::class.java){draft.create("1",20789)};draft.title="Title";draft.description="x".repeat(6001);assertThrows(IllegalArgumentException::class.java){draft.create("1",20789)};draft.replies["report-1"]="x".repeat(4001);assertThrows(IllegalArgumentException::class.java){draft.reply("report-1")}
        val data=report(signer.owner,message="hello");data.getJSONArray("messages").getJSONObject(0).put("authorRole","admin");assertThrows(IllegalArgumentException::class.java){parseBugReport(data,signer.owner)}
    }
    @Test fun largeCanonicalUnicodeThreadFitsButResponseOverSixMbIsRejected()=runBlocking {
        val signer=Signer();val server=MockWebServer();server.start()
        try {
            val data=report(signer.owner);val messages=List(200){i->JSONObject().put("id","message-$i").put("authorRole","support").put("body","界".repeat(4000)).put("createdAt",1796167000000L)}
            data.put("messages",array(messages));val body=ok(data).toString();assertTrue(body.toByteArray().size>1_000_000)
            server.enqueue(MockResponse().setBody(body));val client=BugReportsClient(signer,server.url("/").toString())
            assertEquals(200,client.get(signer.owner,"report-1").messages.size)
            server.enqueue(MockResponse().setBody(" ".repeat(6_000_001)))
            try{client.get(signer.owner,"report-1");fail()}catch(_:IllegalArgumentException){}
        }finally{server.shutdown()}
    }
    @Test fun knownSignerCancellationUnlocksDraftButUncertainHttpAndReadFailuresKeepIdentity()=runBlocking {
        val signer=Signer();val scope=CoroutineScope(SupervisorJob()+Dispatchers.Unconfined)
        try {
            var rejectMutation=false
            val client=BugReportsClient(signer,transport={url,_,_->
                if(url.endsWith("list"))throw ApiRejection("Read denied",401)
                if(rejectMutation)throw ApiRejection("Auth rejected after lost ack",401)
                throw IOException("Lost acknowledgement")
            })
            val state=BugReportState(client,scope,{signer.owner},{true},{},{})
            state.accountChanged();state.compose();state.title("Original");state.description("Original steps")
            signer.cancel=true;state.submit();assertNull(state.draft.pending)
            state.title("Edited after cancel");state.description("Edited steps");assertEquals("Edited after cancel",state.draft.title);assertEquals("Edited steps",state.draft.description)
            signer.cancel=false;state.submit();val pending=state.draft.pending!!;assertTrue(state.draft.uncertain)
            state.title("Must not replace");assertEquals("Edited after cancel",state.draft.title)
            state.refresh();assertEquals(pending,state.draft.pending);assertTrue(state.draft.uncertain)
            rejectMutation=true;state.submit();assertEquals(pending,state.draft.pending)
            signer.cancel=true;state.refresh();assertEquals(pending,state.draft.pending)
            state.submit();assertEquals(pending,state.draft.pending)
        }finally{scope.cancel()}
    }

}
