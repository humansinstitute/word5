package ai.otherstuff.word5

import android.content.Intent
import androidx.core.content.FileProvider
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.verticalScroll
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalFocusManager
import androidx.activity.compose.BackHandler
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.launch
import java.io.File

@Composable fun AnniversaryScreen(m:GameModel,load:suspend(String)->YearRecap={account->
    check(AnniversaryStatus.parse(PublicNostr.get("api/anniversary-status")).available){"Your year opens 6 December 2026 at 00:00 UTC."}
    YearRecap.parse(PublicNostr.get("api/anniversary?player=$account"),account)
},initialSlide:Int=0,fixture:Boolean=false,
    send:suspend(String,YearRecap,String,RecapPublication)->String={owner,r,text,publication->
        publication.publish(r,text,{m.owner==owner},{renderRecapCard(r)},
            {uploadRecapImage(it,owner,{m.owner==owner&&publication.isActive()},{m.amber.sign(it)})},
            {m.amber.sign(it)},{PublicNostr.publish(it)},progress={m.recapPublishing.progress(it)})
    },close:()->Unit) {
    val account=m.owner
    DisposableEffect(account){onDispose{if(m.recapPublishing.busy)m.cancel()}}
    var recap by remember(account){mutableStateOf<YearRecap?>(null)}
    var status by remember(account){mutableStateOf("")}
    var retry by remember(account){mutableIntStateOf(0)}
    LaunchedEffect(account,retry) {
        m.recapPublishing.reset()
        recap=null
        if(account.isEmpty()){status="Sign in with Amber to open your year automatically.";return@LaunchedEffect}
        status="Loading your year…"
        try {recap=load(account);status=""}
        catch(e:CancellationException){throw e}catch(e:Exception){status=e.message?:"Could not load recap; retry"}
    }
    if(recap==null)Column(Modifier.fillMaxSize().padding(20.dp)){ModalHeading("Your year in Word5",close);Copy(status,14,Muted);WebButton(if(account.isEmpty())"Login with Amber" else "Retry",Modifier.padding(top=16.dp)){if(account.isEmpty())m.login() else retry++}}
    else RecapStory(recap!!,m.recapPublishing.busy,m.recapPublishing.status,close,{r,text,publication->m.recapAction{owner->check(owner==r.player.pubkey);send(owner,r,text,publication)}},{m.cancel()},initialSlide=initialSlide,fixture=fixture,failed=m.recapPublishing.failed,edited={m.recapPublishing.reset()})
}

/** Shared by the no-network debug fixture and production. */
@Composable fun RecapStory(recap:YearRecap,busy:Boolean=false,publicStatus:String="",close:()->Unit,post:(YearRecap,String,RecapPublication)->Unit={_,_,_->},cancel:()->Unit={},initialSlide:Int=0,fixture:Boolean=false,failed:Boolean=false,edited:()->Unit={}) {
    var slide by remember(recap){mutableIntStateOf(initialSlide.coerceIn(0,6))}
    var draft by remember(recap){mutableStateOf(recap.draft())}
    var confirm by remember(recap){mutableStateOf(false)}
    val publication=remember(recap){RecapPublication()}
    DisposableEffect(publication){onDispose{publication.invalidate()}}
    val context=LocalContext.current;val scope=rememberCoroutineScope()
    val focus=LocalFocusManager.current
    BackHandler(confirm){confirm=false}
    var image by remember(recap){mutableStateOf<android.graphics.Bitmap?>(null)}
    var shareStatus by remember(recap){mutableStateOf("")}
    LaunchedEffect(recap){val bytes=renderRecapCard(recap);image=android.graphics.BitmapFactory.decodeByteArray(bytes,0,bytes.size)}
    DisposableEffect(recap){onDispose{image?.recycle()}}
    // Own the overlay plane: MainActivity hosts this screen inside a Column.
    Box(Modifier.fillMaxSize()) {
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(20.dp),verticalArrangement=Arrangement.spacedBy(16.dp)) {
        ModalHeading("Your year in Word5",close)
        Copy("${slide+1} / 7",12,Muted)
        when(slide){
            0->{Copy("One word a day.\nYou kept coming back.",30,Purple,true);Avatar(recap.player.picture,recap.player.name,Modifier.size(72.dp),owner=recap.player.pubkey);Copy(recap.player.name,24,bold=true);Copy("A year of small daily challenges. Here’s your part in it.")}
            1->{Copy(recap.wins.toString(),64,Orange,true);Copy("wins shared on Nostr.",24,bold=true);Copy("${recap.games} recorded public games in this recap.");if(recap.games==0)Copy("Playing without sharing is still playing.",14,Muted)}
            2->{Copy("How the words fell into place.",28,Purple,true);recap.counts.forEachIndexed{i,n->Copy("${if(i==6)"X" else i+1} guesses: $n",18)} }
            3->{Copy("Down to the last guess.",28,Purple,true);Copy(recap.counts[5].toString(),64,Orange,true);Copy("sixth-guess escapes.",20);Copy("${recap.almostLost} of all recorded games.",14,Muted)}
            4->{Copy("Your Word5 twin.",28,Purple,true);Copy(recap.twin?.name?:"Still waiting for your match",24,bold=true);if(recap.twin==null)Copy("At least 30 shared puzzles are needed for a match.",14,Muted)}
            5->if(fixture)Copy("Friend comparison uses public follows and recorded results.",14,Muted) else RecapFriends(recap)
            6->{Copy("A small daily ritual. Worth sharing.",28,Purple,true);image?.let{Image(it.asImageBitmap(),"Public Word5 year card",Modifier.fillMaxWidth().aspectRatio(1200f/630))};WebField("Your Nostr post",draft,{if(!busy){draft=it;publication.edited();edited()}},multiline=true,multilineHeight=160);Copy("Posting uploads this public card to Blossom and includes the image, recap link and twin mention. Review before confirming.",13,Muted);WebButton(if(busy)"Sharing recap…" else if(failed)"Retry recap…" else "Post recap to Nostr…",Modifier.fillMaxWidth(),primary=true){if(!busy){focus.clearFocus();confirm=true}};WebButton("Share image + link",Modifier.fillMaxWidth()){
                scope.launch{try{val bytes=renderRecapCard(recap);val dir=File(context.cacheDir,"recap-share").apply{mkdirs()};val file=File(dir,"word5-year.png").apply{writeBytes(bytes)};val uri=FileProvider.getUriForFile(context,context.packageName+".files",file);context.startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).setType("image/png").putExtra(Intent.EXTRA_STREAM,uri).putExtra(Intent.EXTRA_TEXT,draft).addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION).apply{clipData=android.content.ClipData.newRawUri("Word5 recap",uri)},"Share Word5 year"))}catch(e:CancellationException){throw e}catch(_:Exception){shareStatus="Could not share card; retry"}}
            };if(shareStatus.isNotEmpty())Copy(shareStatus,12,Orange);if(publicStatus.isNotEmpty())Copy(publicStatus,13,if(failed)Orange else Muted);publication.confirmedEventId()?.let{id->WebButton("View recap post",Modifier.fillMaxWidth()){runCatching{context.startActivity(Intent(Intent.ACTION_VIEW,android.net.Uri.parse("https://njump.me/${encodeNote(id)}")))}}};if(busy)WebButton("Cancel",onClick=cancel)}
        }
        Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.spacedBy(12.dp)){if(slide>0)WebButton("Previous",Modifier.weight(1f)){if(busy)cancel();slide--};WebButton(if(slide==6)"Replay" else "Next →",Modifier.weight(1f),primary=true){if(busy)cancel();slide=if(slide==6)0 else slide+1}}
        Copy("${recap.source}\n${recap.from.take(10)} through ${recap.cutoff.take(10)}. Public results only; no private synced games or solution words.",11,Muted)
    }
    if(confirm)WebModal({confirm=false}){ModalHeading("Post public recap?",{confirm=false});Copy(draft,14,modifier=Modifier.fillMaxWidth().heightIn(max=180.dp).verticalScroll(rememberScrollState()));Copy("This uploads your public statistics card to Blossom and asks Amber to sign a public Nostr post.",13,Muted,modifier=Modifier.padding(vertical=12.dp));WebButton("Confirm upload and post",Modifier.fillMaxWidth(),primary=true){if(!busy){confirm=false;post(recap,draft,publication)}}}
    }
}

@Composable private fun RecapFriends(recap:YearRecap) {
    var requested by remember(recap){mutableStateOf(false)};var retry by remember{mutableIntStateOf(0)}
    var search by remember(recap){mutableStateOf("")}
    var people by remember(recap){mutableStateOf(emptyList<RecapPerson>())};var status by remember{mutableStateOf("")};var selected by remember{mutableStateOf<RecapPerson?>(null)};var comparison by remember{mutableStateOf<org.json.JSONObject?>(null)}
    LaunchedEffect(requested,retry){if(requested)try{status="Loading public follows…";val keys=PublicNostr.contacts(recap.player.pubkey)?.tags.orEmpty().filter{it.size>1&&it[0]=="p"}.map{it[1]}.toSet();people=PublicNostr.get("api/anniversary/roster").getJSONArray("players").objects().map{RecapPerson.parse(it)}.filter{it.pubkey in keys};status=if(people.isEmpty())"No recorded Word5 players in your public follows." else ""}catch(e:CancellationException){throw e}catch(_:Exception){status="Could not load follows; retry"}}
    LaunchedEffect(selected){comparison=null;selected?.let{try{status="Comparing…";comparison=PublicNostr.get("api/anniversary/compare?player=${recap.player.pubkey}&friend=${it.pubkey}");status=""}catch(e:CancellationException){throw e}catch(_:Exception){status="Could not compare; select again"}}}
    Copy("Compare with a friend.",28,Purple,true);WebButton("Load people I follow"){requested=true;retry++};if(status.isNotEmpty())Copy(status,13,Muted)
    if(people.isNotEmpty())WebField("Search followed players",search,{search=it})
    Column(Modifier.fillMaxWidth().heightIn(max=240.dp).verticalScroll(rememberScrollState())){people.filter{it.name.contains(search,true)||it.npub.contains(search,true)}.forEach{p->WebButton(p.name,Modifier.fillMaxWidth().padding(vertical=3.dp)){selected=p}}}
    comparison?.let{Copy("${recap.player.name} × ${selected?.name}",20,bold=true);Copy("${it.getInt("shared")} shared puzzles\n${it.getInt("ahead")} fewer guesses · ${it.getInt("same")} same result · ${it.getInt("behind")} more guesses",14)}
}

@Composable fun BirthdayBanner(status:AnniversaryStatus,dismissed:Boolean,open:()->Unit,dismiss:()->Unit) {
    if(status.birthday&&!dismissed)Row(Modifier.fillMaxWidth().padding(horizontal=12.dp,vertical=8.dp).background(androidx.compose.ui.graphics.Color(0xFF231C2B),androidx.compose.foundation.shape.RoundedCornerShape(8.dp)).border(1.dp,androidx.compose.ui.graphics.Color(0xFF4D375D),androidx.compose.foundation.shape.RoundedCornerShape(8.dp)),verticalAlignment=androidx.compose.ui.Alignment.CenterVertically) {
        androidx.compose.foundation.layout.Box(Modifier.weight(1f).heightIn(min=44.dp).clickable(onClick=open).padding(horizontal=12.dp),contentAlignment=androidx.compose.ui.Alignment.CenterStart){Copy("Your year in Word5 →",12,androidx.compose.ui.graphics.Color(0xFFFDBA74),true)}
        Copy("Word5 birthday 🎂",12,androidx.compose.ui.graphics.Color(0xFFD8C4E9))
        HeaderControl("×","Dismiss birthday ribbon",onClick=dismiss)
    }
}
