package ai.otherstuff.word5

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.SystemBarStyle
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import fr.acinq.secp256k1.Secp256k1
import kotlinx.coroutines.delay
import org.json.JSONObject

/** Disposable debug identity and simulated HTTP only; never calls Amber or any network. */
class BugReportReviewActivity:ComponentActivity() {
    override fun onCreate(savedInstanceState:Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge(statusBarStyle=SystemBarStyle.dark(android.graphics.Color.TRANSPARENT),navigationBarStyle=SystemBarStyle.dark(android.graphics.Color.TRANSPARENT))
        setContent {
            MaterialTheme(colorScheme=darkColorScheme(primary=Purple,background=Background,surface=Panel)) {
                val scope=rememberCoroutineScope()
                var identity by remember{mutableIntStateOf(0)}
                var mode by remember{mutableIntStateOf(0)}
                var support by remember{mutableStateOf(false)}
                val owner=if(identity==2)""else if(identity==0)"a".repeat(64)else"b".repeat(64)
                val signer=remember{object:NativeSigner {
                    override suspend fun sign(event:Event):Event {
                        delay(350)
                        if(mode==1)error("Simulated Amber cancellation")
                        // Client's strict signature verifier needs this disposable fixture key's public key.
                        val key=ByteArray(32){if(identity==1)14 else 13}
                        return event.copy(id=event.hash(),sig=Secp256k1.signSchnorr(unhex(event.hash()),key,ByteArray(32)).joinToString(""){"%02x".format(it)})
                    }
                    override suspend fun encrypt(owner:String,text:String):String=error("Unused")
                    override suspend fun decrypt(owner:String,text:String):String=error("Unused")
                }}
                val fixtureKey=remember(identity){Secp256k1.pubkeyCreate(ByteArray(32){if(identity==1)14 else 13}).copyOfRange(1,33).joinToString(""){"%02x".format(it)}}
                val actualOwner=if(owner.isEmpty())""else fixtureKey
                val account=rememberUpdatedState(actualOwner)
                val savedReplies=remember{mutableMapOf<String,String>()}
                val state=remember {
                    val client=BugReportsClient(signer,transport={url,body,_->
                        delay(if(mode==3)5000 else 200)
                        if(mode==2)throw java.io.IOException("Simulated offline")
                        val input=JSONObject(body)
                        val report=JSONObject().put("id","fixture-1").put("title","A long report title that should wrap clearly on a narrow Android screen without clipping the status underneath").put("description","The keyboard did not respond after I returned to the game. This report includes only text I chose to share.\n<script>Literal safe text & symbols</script>").put("ownerPubkey",account.value).put("status",if(support)"needs_info"else"open").put("revision",if(support)2 else 1).put("createdAt",1796167000000L).put("updatedAt",1796167200000L).put("context",JSONObject().put("client","android").put("version",BuildConfig.VERSION_NAME).put("periodId",Rules.period()))
                        val messages=mutableListOf<JSONObject>()
                        if(support)messages+=JSONObject().put("id","support-1").put("authorRole","support").put("body","Thanks for reporting this. Which screen were you on? Please add the steps so we can investigate.").put("createdAt",1796167100000L)
                        if(url.endsWith("reply"))savedReplies[account.value]=input.getString("body")
                        savedReplies[account.value]?.let { reply->messages+=JSONObject().put("id","reply-1").put("authorRole","player").put("body",reply).put("createdAt",1796167200000L) }
                        report.put("messages",array(messages))
                        if(url.endsWith("list"))JSONObject().put("ok",true).put("reports",array(listOf(report))).put("nextCursor",JSONObject.NULL).put("reviewer",false)
                        else JSONObject().put("ok",true).put("report",report)
                    })
                    BugReportState(client,scope,{account.value},{true},{},{})
                }
                LaunchedEffect(identity){state.cancel();state.accountChanged();if(actualOwner.isNotEmpty())state.refresh()}
                Column(Modifier.fillMaxSize().background(Background).safeDrawingPadding()) {
                    Copy("DEBUG · simulated HTTP/signing · no real data",10,Orange,modifier=Modifier.padding(8.dp))
                    Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.SpaceEvenly){
                        WebButton("Mode $mode",compact=true){mode=(mode+1)%4}
                        WebButton("Account",compact=true){state.cancel();identity=(identity+1)%3;state.accountChanged()}
                        WebButton("Support",compact=true){support=!support}
                    }
                    BugReportsView(state,actualOwner,{identity=0},{finish()})
                }
            }
        }
    }
}
