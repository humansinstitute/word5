package ai.otherstuff.word5

import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.ui.semantics.Role
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.OutlinedTextField
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter

private fun bugDate(time:Long)=DateTimeFormatter.ofPattern("d MMM yyyy HH:mm").withZone(ZoneId.systemDefault()).format(Instant.ofEpochMilli(time))
@Composable fun BugReportsScreen(m:GameModel,back:()->Unit) {
    val state=m.bugReports
    LaunchedEffect(m.owner){state.accountChanged();if(m.owner.isNotEmpty())state.refresh()}
    BugReportsView(state,m.owner,{m.login()},back)
}

/** Also used by debug fixtures; all user content is rendered as native plain text. */
@Composable fun BugReportsView(state:BugReportState,owner:String,login:()->Unit,back:()->Unit) {
    state.draftRevision
    val selected=state.selected
    val locked=state.busy||state.draft.pending!=null
    Column(Modifier.fillMaxSize().background(Background).imePadding().verticalScroll(rememberScrollState()).padding(18.dp),verticalArrangement=Arrangement.spacedBy(12.dp)) {
        Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.SpaceBetween){Copy("Report a bug",22,bold=true);WebButton("Close",compact=true){back()}}
        if(owner.isEmpty()) {
            Copy("Sign in with Amber to send a private bug report and see your reports and support replies.",14,Muted)
            Copy("Reports go to Word5 support over HTTPS. Nothing is posted to Nostr relays.",13,Muted)
            WebButton("Login with Amber",primary=true,onClick=login)
        }else if(state.owner!=owner){Copy("Changing account…",14,Muted)}else {
            Copy("Private to you and Word5 support · ${owner.take(8)}…${owner.takeLast(4)}",12,Muted)
            if(state.status.isNotEmpty())Copy(state.status,13,if(state.busy)Orange else Muted)
            if(state.busy)WebButton("Cancel request",compact=true){state.cancel()}
            if(!state.composing)WebButton("Refresh status / replies",Modifier.fillMaxWidth()){if(!state.busy)state.refresh()}
            if(state.composing){
                Copy("New report",18,bold=true)
                Copy("Send only details you choose to share. Included context: Android, version ${BuildConfig.VERSION_NAME}, puzzle period ${Rules.period()}. No guesses, chat, backups or attachments are collected.",13,Muted)
                OutlinedTextField(state.draft.title,{state.title(it)},Modifier.fillMaxWidth(),enabled=!locked,label={Copy("Title (up to 120 characters)",12)},singleLine=true)
                OutlinedTextField(state.draft.description,{state.description(it)},Modifier.fillMaxWidth().heightIn(min=150.dp),enabled=!locked,label={Copy("What happened? (up to 6000 characters)",12)})
                if(state.draft.pending!=null)Copy("This request is unconfirmed. Retry preserves its request ID to avoid a duplicate report. Your draft stays here until Word5 confirms it.",13,Orange)
                WebButton(if(state.draft.pending!=null)"Retry report" else "Send private report",Modifier.fillMaxWidth(),primary=true){if(!state.busy)state.submit()}
                WebButton("My reports",Modifier.fillMaxWidth()){state.back()}
            }else if(selected!=null){
                Copy(selected.summary.title,20,bold=true)
                Copy("${bugStatuses[selected.summary.status]} · Updated ${bugDate(selected.summary.updatedAt)}",13,Purple)
                Copy("You · ${bugDate(selected.summary.createdAt)}",12,Muted)
                Copy(selected.description,14)
                selected.messages.forEach { message->
                    Column(Modifier.fillMaxWidth().background(Panel).padding(12.dp),verticalArrangement=Arrangement.spacedBy(6.dp)) {
                        Copy("${if(message.authorRole=="support")"Word5 support" else "You"} · ${bugDate(message.createdAt)}",12,if(message.authorRole=="support")Purple else Muted)
                        Copy(message.body,14)
                    }
                }
                if(selected.messages.isEmpty())Copy("No replies yet. Refresh to check for updates.",13,Muted)
                Copy("You can reply to any status, including closed reports, to ask support to reopen it.",12,Muted)
                OutlinedTextField(state.draft.replies[selected.summary.id].orEmpty(),{state.reply(it)},Modifier.fillMaxWidth().heightIn(min=100.dp),enabled=!locked,label={Copy("Reply (up to 4000 characters)",12)})
                if(state.draft.pending!=null)Copy("Reply unconfirmed. Retry the same request; your text is kept.",13,Orange)
                WebButton(if(state.draft.pending!=null)"Retry reply" else "Send reply",Modifier.fillMaxWidth(),primary=true){if(!state.busy)state.sendReply()}
                WebButton("My reports",Modifier.fillMaxWidth()){state.back()}
            }else {
                WebButton("New bug report",Modifier.fillMaxWidth(),primary=true){state.compose()}
                Copy("My reports",18,bold=true)
                if(state.rows.isEmpty()&&!state.busy)Copy("No reports loaded. Tap Refresh to check your saved reports.",13,Muted)
                state.rows.forEach { row->
                    Column(Modifier.fillMaxWidth().background(Panel).clickable(enabled=!state.busy,role=Role.Button){state.open(row.id)}.padding(14.dp),verticalArrangement=Arrangement.spacedBy(6.dp)) {
                        Copy(row.title,14,bold=true)
                        Copy("${bugStatuses[row.status]} · ${bugDate(row.updatedAt)}",12,Muted)
                    }
                }
                if(state.cursor!=null)WebButton("Load more",Modifier.fillMaxWidth()){if(!state.busy)state.refresh(true)}
            }
            Copy("Drafts stay in memory while this app is open. Account changes clear this screen and its drafts.",11,Muted)
        }
    }
}
