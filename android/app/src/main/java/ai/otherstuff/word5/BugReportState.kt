package ai.otherstuff.word5

import androidx.compose.runtime.*
import kotlinx.coroutines.*

/** View-model owned memory only, independent from game files, backup and chat. */
class BugReportState(private val client:BugReportsClient,private val scope:CoroutineScope,private val currentOwner:()->String,private val acquire:()->Boolean,private val release:()->Unit,private val cancelSigner:()->Unit) {
    var owner by mutableStateOf("");private set
    var draft=BugDraft();private set
    var rows by mutableStateOf<List<BugSummary>>(emptyList());private set
    var selected by mutableStateOf<BugReport?>(null);private set
    var composing by mutableStateOf(false);private set
    var cursor by mutableStateOf<String?>(null);private set
    var busy by mutableStateOf(false);private set
    var status by mutableStateOf("");private set
    var draftRevision by mutableIntStateOf(0);private set
    private var job:Job?=null
    private var epoch=0
    fun accountChanged() {
        if(owner==currentOwner())return
        cancel();owner=currentOwner();draft=BugDraft();rows=emptyList();selected=null;cursor=null;composing=false;status="";draftRevision++
    }
    fun title(text:String){if(!busy&&draft.pending==null&&text.length<=120){draft.title=text;status="Draft — not sent.";draftRevision++}}
    fun description(text:String){if(!busy&&draft.pending==null&&text.length<=6000){draft.description=text;status="Draft — not sent.";draftRevision++}}
    fun reply(text:String){selected?.let{if(!busy&&draft.pending==null&&text.length<=4000){draft.replies[it.summary.id]=text;status="Reply draft — not sent.";draftRevision++}}}
    fun compose(){if(!busy){selected=null;composing=true;status=""}}
    fun back(){if(draft.pending!=null){status="Retry the unconfirmed request first. Draft kept.";return};if(!busy){selected=null;composing=false;status=""}}
    fun cancel(){epoch++;client.invalidate();job?.cancel();job=null;draft.cancelBeforeDispatch();draftRevision++;if(busy){cancelSigner();release()};busy=false;status=if(draft.uncertain)"Cancelled. Draft kept; saved status unconfirmed. Retry the same request."else "Cancelled. Draft kept; edit or retry."}
    private fun run(action:suspend(String)->Unit) {
        accountChanged();if(owner.isEmpty()||busy)return
        if(!acquire()){status="Wait for the current Amber action to finish, then retry.";return}
        val account=owner;val token=epoch;busy=true;status="Waiting for Amber / server… Not yet confirmed."
        job=scope.launch {
            try { action(account) }
            catch(e:CancellationException){if(token==epoch)status="Cancelled. Draft kept; retry.";throw e}
            catch(_:Exception){if(token==epoch&&currentOwner()==account)status=if(draft.uncertain)"Request failed. Draft kept; saved status unconfirmed. Retry the same request."else "Request failed or Amber cancelled. Draft kept; edit or retry."}
            finally {if(token==epoch){busy=false;release();draftRevision++}}
        }
    }
    fun refresh(more:Boolean=false)=run { account ->
        val report=selected
        if(report!=null){selected=client.get(account,report.summary.id);status="Saved report refreshed."}
        else {val page=client.list(account,if(more)cursor else null);rows=(if(more)rows+page.reports else page.reports).distinctBy{it.id};cursor=page.nextCursor;status="Reports refreshed."}
    }
    fun open(id:String)=run { account->selected=client.get(account,id);composing=false;status="Saved report loaded." }
    private suspend fun sendMutation(account:String,mutation:BugMutation):BugReport {
        val snapshot=draft
        val previouslyUncertain=snapshot.uncertain
        try{return client.mutate(account,mutation.action,mutation.body){snapshot.dispatched(mutation)}}
        catch(e:Exception){snapshot.failed(mutation,!previouslyUncertain&&e is ApiRejection&&e.status in 400..499);throw e}
    }
    fun submit()=run {account->
        val mutation=draft.create(BuildConfig.VERSION_NAME,Rules.period())
        val result=sendMutation(account,mutation)
        draft.acknowledged(mutation);selected=result;composing=false;rows=(listOf(result.summary)+rows).distinctBy{it.id};status="Report saved. Support replies will appear here; tap Refresh to check."
    }
    fun sendReply()=run {account->
        val id=selected?.summary?.id?:error("Open a report")
        val mutation=draft.reply(id);val result=sendMutation(account,mutation)
        draft.acknowledged(mutation);selected=result;rows=rows.map{if(it.id==id)result.summary else it};status="Reply saved. Tap Refresh to check for support replies."
    }
}
