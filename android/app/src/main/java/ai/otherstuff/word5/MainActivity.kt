package ai.otherstuff.word5

import android.content.Intent
import android.os.Bundle
import androidx.activity.compose.BackHandler
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.activity.SystemBarStyle
import androidx.activity.result.contract.ActivityResultContracts
import androidx.activity.viewModels
import androidx.compose.foundation.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.input.key.onPreviewKeyEvent
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.buildAnnotatedString
import androidx.compose.ui.text.SpanStyle
import androidx.compose.ui.text.withStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import kotlinx.coroutines.delay
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.tween
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.Role

val WebFont = FontFamily(Font(R.font.arimo_regular), Font(R.font.arimo_bold,FontWeight.Bold))
val Background = Color(0xFF121213)
val Panel = Color(0xFF1A1A1B)
val Border = Color(0xFF3A3A3C)
val Muted = Color(0xFF818384)
val Purple = Color(0xFF9333EA)
val Orange = Color(0xFFF97316)
fun markColor(mark: Int) = listOf(Border, Orange, Purple)[mark]
class MainActivity: ComponentActivity() {
    private val model: GameModel by viewModels()
    private val signerResult = registerForActivityResult(ActivityResultContracts.StartActivityForResult()) { model.amber.result(it) }
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge(statusBarStyle = SystemBarStyle.dark(android.graphics.Color.TRANSPARENT), navigationBarStyle = SystemBarStyle.dark(android.graphics.Color.TRANSPARENT))
        model.amber.launch = { signerResult.launch(it) }
        setContent {
            MaterialTheme(colorScheme = darkColorScheme(primary = Purple, background = Background, surface = Panel)) {
                CompositionLocalProvider(LocalTextStyle provides TextStyle(color = Color.White, fontFamily = WebFont, fontSize = 14.sp, letterSpacing = 0.sp)) {
                    Word5Screen(model) { startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).setType("text/plain").putExtra(Intent.EXTRA_TEXT, model.shareText()), "Share Word5 result")) }
                }
            }
        }
    }
    override fun onDestroy() { model.amber.launch = null; super.onDestroy() }
}

@Composable fun Copy(text: String, size: Int = 14, color: Color = Color.White, bold: Boolean = false, modifier: Modifier = Modifier, align: TextAlign? = null) {
    Text(text, modifier, color = color, fontSize = size.sp, fontWeight = if(bold) FontWeight.Bold else FontWeight.Normal, textAlign = align, lineHeight = (size * 1.2f).sp)
}
@Composable fun WebButton(text: String, modifier: Modifier = Modifier, color: Color = Color(0xFF2A2A2B), primary: Boolean = false, compact: Boolean = false, horizontalPadding: Int = 12, onClick: () -> Unit) {
    val fill = if(primary && color == Color(0xFF2A2A2B)) Purple else color
    val shape = RoundedCornerShape(6.dp)
    Box(modifier.heightIn(min=if(primary)48.dp else 44.dp).background(fill,shape).border(1.dp,if(primary)fill else Border,shape).clickable(role=Role.Button,onClick=onClick).padding(horizontal=horizontalPadding.dp,vertical=if(compact)8.dp else 10.dp),contentAlignment=Alignment.Center) {
        Copy(text,if(primary)16 else 13,color=if(fill==Orange)Color(0xFF17110A) else Color.White,bold=primary,align=TextAlign.Center)
    }
}
@Composable fun RuleLine() { Box(Modifier.fillMaxWidth().height(1.dp).background(Border)) }
@Composable fun WebModal(close: () -> Unit, result: Boolean = false, cardMaxWidth: androidx.compose.ui.unit.Dp = 400.dp, cardPadding: androidx.compose.ui.unit.Dp = if(result)25.dp else 21.dp, cardRadius: androidx.compose.ui.unit.Dp = if(result)8.dp else 10.dp, heightFraction: Float = .9f, darkness: Float = if(result).5f else .6f, content: @Composable ColumnScope.() -> Unit) {
    BoxWithConstraints(Modifier.fillMaxSize().background(Color.Black.copy(alpha = darkness)).clickable(onClick = close), contentAlignment = Alignment.Center) {
        Column(Modifier.width(minOf(if(result) maxWidth * .9f else maxWidth * .92f, cardMaxWidth)).heightIn(max = maxHeight * heightFraction).background(if(result) Background else Panel, RoundedCornerShape(cardRadius)).border(1.dp, Border, RoundedCornerShape(cardRadius)).clickable(enabled = true, onClick = {}).verticalScroll(rememberScrollState()).padding(cardPadding), horizontalAlignment = if(result) Alignment.CenterHorizontally else Alignment.Start, content = content)
    }
}
@Composable fun ModalHeading(title: String, close: () -> Unit, size: Int = 18) {
    Row(Modifier.fillMaxWidth().padding(bottom = 14.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.SpaceBetween) {
        Copy(title, size, bold = true,modifier=Modifier.weight(1f).padding(end=8.dp)); WebButton("Close", compact=true, onClick = close)
    }
}
@Composable fun StatsRow(m: GameModel) {
    val stats = statistics(m.state, m.rules)
    Row(Modifier.fillMaxWidth().padding(vertical = 16.dp), horizontalArrangement = Arrangement.spacedBy(24.dp,Alignment.CenterHorizontally)) {
        listOf(stats.played.toString() to "Played", (if(stats.played == 0) 0 else kotlin.math.round(stats.won * 100.0 / stats.played).toInt()).toString() to "Win %", stats.streak.toString() to "Streak", stats.best.toString() to "Best streak").forEach { (n,label) ->
            Column(horizontalAlignment = Alignment.CenterHorizontally) { Copy(n, 32, bold = true,modifier=Modifier.height(39.dp)); Text(label,fontSize=11.sp,lineHeight=12.sp,color=Muted,modifier=Modifier.height(12.dp)) }
        }
    }
}
@Composable fun Word5Screen(m: GameModel, share: () -> Unit) {
    var anniversaryRefresh by remember { mutableIntStateOf(0) }
    var anniversary by remember { mutableStateOf(AnniversaryStatus()) }
    var dismissedBirthday by remember { mutableStateOf(m.birthdayDismissed()) }
    LaunchedEffect(anniversaryRefresh) { while(true) { try { anniversary=AnniversaryStatus.parse(PublicNostr.get("api/anniversary-status")) } catch(e:kotlinx.coroutines.CancellationException){throw e} catch(_:Exception){anniversary=AnniversaryStatus()}; delay(30000) } }
    var menu by remember { mutableStateOf(false) }; var syncDetails by remember { mutableStateOf(false) }
    var modal by remember { mutableStateOf("") }
    var page by remember { mutableStateOf("Play") }
    var now by remember { mutableLongStateOf(System.currentTimeMillis()) }
    var toast by remember { mutableStateOf("") }
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    DisposableEffect(lifecycle) {
        val observer = LifecycleEventObserver { _, event -> if(event == Lifecycle.Event.ON_RESUME) { anniversary=AnniversaryStatus();anniversaryRefresh++;m.onResume() } }
        lifecycle.addObserver(observer); onDispose { lifecycle.removeObserver(observer) }
    }
    LaunchedEffect(Unit) { while(true) { delay(1000); now = System.currentTimeMillis(); m.chatTick(); if(now / 1000 % 60 == 0L && lifecycle.currentState.isAtLeast(Lifecycle.State.RESUMED)) m.onResume() } }
    LaunchedEffect(m.noticeSerial) { if(m.notice.isNotEmpty()) { toast = m.notice; delay(1500); toast = "" } }
    val game = m.state.games[now / 86400000] ?: Game(now / 86400000, hard = m.state.hard)
    val target = m.rules.answer(game.period)
    val colors = mutableMapOf<Char, Int>()
    game.guesses.take(if(m.revealing) maxOf(0,game.guesses.size-1) else game.guesses.size).forEach { guess -> Rules.evaluate(guess, target).forEachIndexed { i, mark -> colors[guess[i]] = maxOf(colors[guess[i]] ?: 0, mark) } }
    val seconds = (86400000 - now % 86400000) / 1000
    val countdown = "%02d:%02d:%02d".format(seconds / 3600, seconds / 60 % 60, seconds % 60)
    val close = { if(modal.isNotEmpty()) modal = "" else m.resultOpen = false }
    BackHandler(menu || modal.isNotEmpty() || m.resultOpen || page!="Play") { if(menu)menu=false else if(modal.isNotEmpty() || m.resultOpen)close() else page="Play" }
    val focus=remember{FocusRequester()}
    LaunchedEffect(modal,page,menu,m.resultOpen){if(modal.isEmpty() && page=="Play" && !menu && !m.resultOpen)focus.requestFocus()}
    val shake=remember{Animatable(0f)}
    LaunchedEffect(m.noticeSerial){if(page=="Play" && m.notice.isNotEmpty() && !m.completed()){repeat(3){shake.animateTo(-5f,tween(50));shake.animateTo(5f,tween(50))};shake.snapTo(0f)}}
    Box(Modifier.fillMaxSize().background(Background).safeDrawingPadding().focusRequester(focus).onPreviewKeyEvent { event ->
        val key=event.nativeKeyEvent
        if(modal.isNotEmpty() || menu || m.resultOpen || page!="Play" || key.action!=android.view.KeyEvent.ACTION_DOWN || key.isCtrlPressed || key.isAltPressed || key.isMetaPressed)false
        else when(key.keyCode){android.view.KeyEvent.KEYCODE_ENTER->{m.key("ENTER");true};android.view.KeyEvent.KEYCODE_DEL->{m.key("⌫");true};else->{val c=key.unicodeChar.toChar().uppercaseChar();if(c in 'A'..'Z'){m.key(c.toString());true}else false}}
    }.focusable()) {
        BoxWithConstraints(Modifier.fillMaxSize(), contentAlignment = Alignment.TopCenter) {
            val viewportWidth = maxWidth
            val width = minOf(viewportWidth, 500.dp)
            val tile = (maxWidth * .12f).coerceIn(48.dp, 58.dp)
            val keyHeight = (maxWidth * .10f).coerceIn(48.dp, 58.dp)
            val keyGap = (maxWidth * .01f).coerceIn(4.dp, 6.dp)
            Column(Modifier.width(width).fillMaxHeight(), horizontalAlignment = Alignment.CenterHorizontally) {
                if(page!="Chat") {
                Row(Modifier.fillMaxWidth().height(56.dp).padding(horizontal=6.dp),verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.SpaceBetween) {
                    HeaderControl("☰","Menu",true){menu=!menu}
                    Row(verticalAlignment=Alignment.CenterVertically) { Text("WORD5",fontSize=19.sp,fontWeight=FontWeight.Bold,letterSpacing=.8.sp);if(game.hard)Copy("*",10,Orange,true,Modifier.padding(start=4.dp)) }
                    Row(verticalAlignment=Alignment.CenterVertically) {
                        if(page=="Play")HeaderControl("⚡","Donate",color=Orange){menu=false;modal="donate"}
                        HeaderControl("Play",active=page=="Play"){page="Play";menu=false}
                        HeaderControl("Players",active=page=="Social"){page="Social";menu=false}
                        HeaderControl("?","How to play",framed=true){menu=false;modal="help"}
                    }
                }
                RuleLine()
                }
                if(page=="Play") {
                    BirthdayBanner(anniversary,dismissedBirthday,{page="Year"},{dismissedBirthday=true;m.dismissBirthday()})
                    Column(Modifier.weight(1f).padding(top=8.dp).verticalScroll(rememberScrollState()),horizontalAlignment=Alignment.CenterHorizontally) {
                        Column(Modifier.padding(10.dp), verticalArrangement=Arrangement.spacedBy(5.dp)) {
                            repeat(6) { row ->
                                Row(Modifier.offset(x=if(row==game.guesses.size)shake.value.dp else 0.dp),horizontalArrangement=Arrangement.spacedBy(5.dp)) {
                                    val guess=game.guesses.getOrNull(row); val marks=guess?.let { Rules.evaluate(it,target) }
                                    repeat(5) { col ->
                                        val letter=guess?.getOrNull(col) ?: if(row==game.guesses.size && !m.completed()) m.draft.getOrNull(col) else null
                                        BoardTile(letter,marks?.get(col),tile,(viewportWidth.value*.06f).coerceIn(24f,32f),m.revealing && row==game.guesses.lastIndex,col)
                                    }
                                }
                            }
                        }
                        Copy("Next word in: $countdown",14,Muted,modifier=Modifier.padding(vertical=8.dp))
                        if(m.completed()) WebButton("Today’s result · Post / Share",Modifier.padding(bottom=8.dp),color=Purple) { m.reopenResult() }
                        if(m.profileName.isNotBlank()) Copy(m.profileName,14,Muted,modifier=Modifier.padding(bottom=8.dp))
                    }
                    Column(Modifier.fillMaxWidth().padding(start=20.dp,end=20.dp,bottom=16.dp,top=8.dp),verticalArrangement=Arrangement.spacedBy(6.dp)) {
                        listOf("QWERTYUIOP".map { it.toString() },"ASDFGHJKL".map { it.toString() },listOf("ENTER")+"ZXCVBNM".map { it.toString() }+"⌫").forEach { row ->
                            Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.spacedBy(keyGap,Alignment.CenterHorizontally)) {
                                val weightSum=row.sumOf { if(it.length>1)1.5 else 1.0 }.toFloat()
                                val free=maxOf(0f,width.value-40f-keyGap.value*(row.size-1)-4f*row.size)
                                row.forEach { key ->
                                    val keyWidth=minOf(if(key.length>1)65f else 44f,free*(if(key.length>1)1.5f else 1f)/weightSum+4f)
                                    Box(Modifier.width(keyWidth.dp).height(keyHeight).background(if(key.length==1 && colors.containsKey(key[0])) markColor(colors.getValue(key[0])) else Muted,RoundedCornerShape(4.dp)).clickable { m.key(key) },contentAlignment=Alignment.Center) {
                                        Text(key,fontSize=if(key.length>1) (viewportWidth.value*.025f).coerceIn(10f,12f).sp else (viewportWidth.value*.03f).coerceIn(11f,14f).sp,fontWeight=FontWeight.Bold)
                                    }
                                }
                            }
                        }
                    }
                } else if(page=="Year") AnniversaryScreen(m){page="Play"} else if(page=="Reports") BugReportsScreen(m){page="Play"} else if(page=="Chat") ChatScreen(m,{menu=!menu}) { page="Play" } else SocialScreen(m, { modal=it }, share)
            }
            if(menu) {
                Box(Modifier.fillMaxSize().clickable { menu=false })
                Column(Modifier.align(Alignment.TopStart).padding(start=(maxWidth-width)/2+8.dp,top=57.dp).width(240.dp).heightIn(max=maxHeight-65.dp).background(Panel,RoundedCornerShape(8.dp)).border(1.dp,Border,RoundedCornerShape(8.dp)).verticalScroll(rememberScrollState()).padding(13.dp)) {
                    MenuGroup("You")
                    Copy(if(m.owner.isEmpty())"Playing as guest · saved on this device" else "Signed in · ${m.profileName.ifBlank { m.owner.take(8)+"…"+m.owner.takeLast(4) }}",12,Color(0xFFD4CDDD),modifier=Modifier.padding(bottom=10.dp))
                    if(m.owner.isEmpty())WebButton(if(m.syncing)"Cancel sign-in"else"Sign in with Amber",Modifier.fillMaxWidth().padding(bottom=6.dp)){if(m.syncing)m.cancel()else{menu=false;m.login()}}
                    WebButton("Profile & public key",Modifier.fillMaxWidth().padding(bottom=6.dp)){menu=false;modal="profile"}
                    if(m.owner.isNotEmpty())WebButton("Switch account",Modifier.fillMaxWidth().padding(bottom=6.dp)){menu=false;modal="new"}
                    WebButton("Stats",Modifier.fillMaxWidth().padding(bottom=6.dp)){menu=false;modal="stats";m.sync()}
                    MenuGroup("Settings")
                    ToggleRow("Hard Mode",if(game.guesses.isEmpty())"Must use revealed hints" else "Only at puzzle start",m.state.hard,game.guesses.isEmpty()&&!m.completed()){m.toggleHard()}
                    Disclosure("Sync & recovery",syncDetails){syncDetails=!syncDetails}
                    if(syncDetails) {
                        Copy(m.message,12,Color(0xFFBCB8C2),modifier=Modifier.padding(vertical=8.dp))
                        Copy("Signed-in games sync automatically with encryption. Local games and backups are kept if sync fails.",12,Muted,modifier=Modifier.padding(bottom=8.dp))
                        if(m.owner.isNotEmpty()) {
                            ToggleRow("Encrypted sync",if(m.syncEnabled)"On · automatic backup" else "Paused · local save kept",m.syncEnabled,!m.publicBusy){m.toggleSync()}
                            WebButton(if(m.syncing||m.publicBusy)"Cancel current action" else "Sync / restore history",Modifier.fillMaxWidth().padding(bottom=8.dp)){if(m.syncing||m.publicBusy)m.cancel()else m.sync(true)}
                            WebButton("Score & history options",Modifier.fillMaxWidth().padding(bottom=8.dp)){menu=false;modal="score"}
                        }
                    }
                    RuleLine()
                    if(page=="Chat")WebButton("Play",Modifier.fillMaxWidth().padding(bottom=6.dp)){menu=false;page="Play"}
                    if(page=="Chat")WebButton("Players",Modifier.fillMaxWidth().padding(bottom=6.dp)){menu=false;m.resultOpen=false;page="Social"}
                    WebButton("Report a bug",Modifier.fillMaxWidth().padding(bottom=6.dp)){menu=false;m.resultOpen=false;page="Reports"}
                    WebButton("Support Word5 ⚡",Modifier.fillMaxWidth().padding(top=4.dp,bottom=6.dp),color=Orange){menu=false;modal="donate"}
                    Copy("Version ${BuildConfig.VERSION_NAME}",11,Muted,modifier=Modifier.fillMaxWidth().padding(top=8.dp),align=TextAlign.Center)
                    Row(Modifier.fillMaxWidth(),horizontalArrangement=Arrangement.spacedBy(8.dp)) {
                        if(anniversary.available)Box(Modifier.weight(1.6f).heightIn(min=44.dp).clickable{menu=false;m.resultOpen=false;page="Year"},contentAlignment=Alignment.CenterStart){Copy("Your year in Word5 →",11,Color(0xFFFDBA74),true)}
                        Box(Modifier.weight(1f).heightIn(min=44.dp).clickable{menu=false;m.resultOpen=false;page="Chat"},contentAlignment=Alignment.CenterEnd){Copy("Daily chat",11,Muted)}
                    }
                }
            }
        }
        if(m.resultOpen && modal.isEmpty()) {
            WebModal(close,result=true) {
                val result=m.resultCount(); val won=result in 1..6
                Copy(if(won) listOf("Genius!","Magnificent!","Impressive!","Splendid!","Great!","Phew!")[result-1] else "Better luck next time!",20,bold=true,modifier=Modifier.height(25.dp))
                Copy(if(won) "You got it in $result ${if(result==1) "guess" else "guesses"}!" else "The word was:",14,Muted,modifier=Modifier.padding(top=16.dp,bottom=16.dp).height(16.dp))
                Text(target,fontSize=24.sp,fontWeight=FontWeight.Bold,letterSpacing=4.8.sp,color=Purple,modifier=Modifier.height(29.dp))
                StatsRow(m); RuleLine()
                Copy("NEXT WORD",12,Muted,modifier=Modifier.padding(top=16.dp,bottom=4.dp).height(14.dp))
                Text(countdown,color=Color.White,fontSize=28.sp,fontWeight=FontWeight.Bold,lineHeight=34.sp,style=TextStyle(fontFeatureSettings="tnum"),modifier=Modifier.height(34.dp))
                WebButton(m.publicationActionLabel(),Modifier.fillMaxWidth().padding(top=16.dp),primary=true){modal="post"}
                WebButton("Share",Modifier.fillMaxWidth().padding(top=8.dp),color=Color.Transparent,onClick=share)
                WebButton("Chat with today’s finishers",Modifier.fillMaxWidth().padding(top=8.dp),color=Orange,primary=true){m.resultOpen=false;modal="";page="Chat"}
                if(m.donationDue) { Copy("Free to play, kept alive by players. Chip in ⚡",12,Muted,modifier=Modifier.padding(vertical=12.dp),align=TextAlign.Center);WebButton("Donate",Modifier.fillMaxWidth(),color=Orange){modal="donate"} }
                if(m.publicStatus.isNotBlank() && !m.publicStatus.startsWith("Posted to Nostr") && m.publicStatus!="Score recorded publicly" && m.publicationActionLabel()!="Posted to Nostr" && !m.publicBusy)WebButton("Score & retry options",Modifier.fillMaxWidth().padding(top=8.dp),color=Color.Transparent){modal="score"}
                if(m.publicStatus.isNotEmpty()) Copy(m.publicStatus,12,Muted,modifier=Modifier.padding(top=6.dp),align=TextAlign.Center)
                if(m.historyNeedsRefresh)Copy("Some earlier corrected streak details need a history refresh.",11,Orange,modifier=Modifier.padding(top=8.dp),align=TextAlign.Center)
                WebButton("Close",Modifier.fillMaxWidth().padding(top=12.dp)){m.resultOpen=false}
            }
        }
        when(modal) {
            "help" -> WebModal(close,heightFraction=.8f) {
                ModalHeading("How to Play",close,16)
                Text("Guess the 5-letter word in 6 tries. A new word appears every 24 hours. After each guess, the tiles change colour to show how close you are.",fontSize=13.sp,lineHeight=19.5.sp,color=Color(0xFFB0B0B0))
                Spacer(Modifier.height(12.dp))
                listOf(Purple to "Purple — correct letter in the correct spot", Orange to "Orange — correct letter but in the wrong spot", Border to "Grey — letter is not in the word").forEach { (color,text) ->
                    Row(Modifier.padding(bottom=10.dp),verticalAlignment=Alignment.CenterVertically) { Box(Modifier.size(32.dp).background(color,RoundedCornerShape(4.dp)));Text(buildAnnotatedString { val parts=text.split(" — ",limit=2);withStyle(SpanStyle(fontWeight=FontWeight.Bold)){append(parts[0])};append(" — "+parts[1]) },fontSize=13.sp,lineHeight=18.2.sp,modifier=Modifier.padding(start=12.dp)) }
                }
                Text("The keyboard also updates with these colours to help you track which letters you've used.",fontSize=12.sp,lineHeight=18.sp,color=Muted,modifier=Modifier.padding(top=4.dp,bottom=18.dp))
            }
            "stats" -> WebModal(close) {
                ModalHeading("My Stats",close)
                val stats=statistics(m.state,m.rules)
                Row(Modifier.fillMaxWidth().padding(bottom=20.dp),horizontalArrangement=Arrangement.spacedBy(16.dp)) {
                    StatPanel(stats.streak.toString(),"CURRENT STREAK",Purple,Modifier.weight(1f),32)
                    StatPanel(stats.best.toString(),"BEST STREAK",Orange,Modifier.weight(1f),32)
                }
                Row(Modifier.fillMaxWidth().padding(bottom=20.dp),horizontalArrangement=Arrangement.spacedBy(12.dp)) {
                    StatPanel(stats.played.toString(),"Played",Color.White,Modifier.weight(1f),24)
                    StatPanel(stats.won.toString(),"Won",Color.White,Modifier.weight(1f),24)
                    StatPanel("${if(stats.played==0)0 else kotlin.math.round(stats.won*100.0/stats.played).toInt()}%","Win Rate",Color.White,Modifier.weight(1f),24)
                }
                RuleLine();Copy(if(m.historyNeedsRefresh)"Some earlier corrected streak details need a history refresh." else "Complete encrypted history and verified web games",11,if(m.historyNeedsRefresh)Orange else Muted,modifier=Modifier.padding(top=12.dp))
                if(m.historyNeedsRefresh)WebButton("Refresh history",Modifier.fillMaxWidth().padding(top=8.dp)){m.sync(true)}
                var distribution by remember { mutableStateOf(false) }
                Copy("Guess distribution ${if(distribution) "▴" else "▾"}",12,Muted,modifier=Modifier.fillMaxWidth().clickable { distribution=!distribution }.padding(top=12.dp))
                if(distribution)stats.distribution.forEachIndexed { i,n -> Row(Modifier.fillMaxWidth().padding(vertical=3.dp),verticalAlignment=Alignment.CenterVertically) { Copy("${i+1}",12,modifier=Modifier.width(20.dp));Box(Modifier.fillMaxWidth(maxOf(.08f,n.toFloat()/maxOf(1,stats.distribution.maxOrNull()?:1))).background(Purple).padding(horizontal=6.dp,vertical=2.dp)) { Copy(n.toString(),12,bold=true) } } }
                if(m.state.baseline!=null)Copy("Earlier totals are preserved; some older games lack distribution details.",11,Muted,modifier=Modifier.padding(top=12.dp))
            }
            "new" -> WebModal(close) { ModalHeading("Switch account",close);Copy("Your current account's save stays on this device and in its encrypted backup. Choose another account in Amber, or return to offline play.",13,Muted);WebButton("Choose account in Amber",Modifier.fillMaxWidth().padding(top=16.dp),primary=true) { close();m.login() };if(m.owner.isNotEmpty())WebButton("Sign out",Modifier.fillMaxWidth().padding(top=8.dp)) { close();m.signOut() } }

            "post" -> WebModal(close,result=true) { Copy("Post to Nostr?",20,bold=true);Text(m.shareText(),color=Color.White,fontFamily=FontFamily.Monospace,fontSize=12.sp,lineHeight=16.2.sp,modifier=Modifier.fillMaxWidth().padding(top=12.dp).heightIn(max=220.dp).background(Background).border(1.dp,Border,RoundedCornerShape(6.dp)).verticalScroll(rememberScrollState()).padding(13.dp));Copy("Your active Amber account will be used after you confirm. This publishes your result and summary statistics publicly and records today’s score with Word5. Guesses go only to Word5 for score validation, never to public relays.",12,Muted,modifier=Modifier.padding(top=12.dp));Row(Modifier.padding(top=16.dp),horizontalArrangement=Arrangement.spacedBy(10.dp)) { WebButton("Cancel",Modifier.weight(1f),color=Border,primary=true) { modal="" };WebButton("Post",Modifier.weight(1f),primary=true) { modal="";m.postResult() } } }
            "score" -> WebModal(close) { ModalHeading("Score / restore history",close);Copy("Restore is private. Recording a score sends today's guesses and result to Word5's public scoreboard. It happens only if you choose to record it.",13,Muted);WebButton("Restore encrypted history",Modifier.fillMaxWidth().padding(top=12.dp)) { m.sync(true) };if(m.completed())WebButton("Record today's score publicly",Modifier.fillMaxWidth().padding(top=8.dp),primary=true) { modal="";m.recordScore() } }
            "donate" -> DonateModal(close)
            "profile" -> ProfileModal(m,close)
        }
        if(toast.isNotEmpty()) Box(Modifier.align(Alignment.TopCenter).padding(top=80.dp).background(Color.White,RoundedCornerShape(4.dp)).padding(horizontal=24.dp,vertical=14.dp)) { Copy(toast,14,Background,true) }
    }
}
@Composable fun HeaderControl(text:String,description:String=text,framed:Boolean=false,active:Boolean=false,color:Color=if(active)Color(0xFFD8B4FE)else Color(0xFFBCB8C2),onClick:()->Unit) {
    Box(Modifier.heightIn(min=44.dp).widthIn(min=44.dp).then(if(framed)Modifier.background(Color(0xFF262329),RoundedCornerShape(6.dp)).border(1.dp,Color(0xFF4B4352),RoundedCornerShape(6.dp))else Modifier).semantics{contentDescription=description}.clickable(onClick=onClick).padding(horizontal=6.dp),contentAlignment=Alignment.Center){Copy(text,if(text=="☰")20 else if(text=="⚡")16 else 12,color)}
}
@Composable fun MenuGroup(label:String){Copy(label.uppercase(),10,Color(0xFFA99BB3),true,Modifier.padding(top=12.dp,bottom=6.dp))}
@Composable fun Disclosure(label:String,expanded:Boolean,onClick:()->Unit){Row(Modifier.fillMaxWidth().heightIn(min=44.dp).clickable(onClick=onClick),verticalAlignment=Alignment.CenterVertically){Copy(if(expanded)"▾"else"▸",14,Muted,modifier=Modifier.padding(end=8.dp));Copy(label,13,Color(0xFFE2D9EB))}}
@Composable fun ToggleRow(label: String, sublabel: String, checked: Boolean, enabled: Boolean, statusClick: (() -> Unit)? = null, click: () -> Unit) {
    Row(Modifier.fillMaxWidth().heightIn(min=56.dp).padding(vertical=6.dp),verticalAlignment=Alignment.CenterVertically,horizontalArrangement=Arrangement.SpaceBetween) {
        Column(Modifier.weight(1f).then(if(statusClick!=null)Modifier.clickable(onClick=statusClick)else Modifier).padding(end=6.dp)){Copy(label,13,bold=true);Copy(sublabel,11,Muted,modifier=Modifier.padding(top=3.dp))}
        Box(Modifier.size(48.dp).semantics{contentDescription="$label: ${if(checked)"on"else"off"}"}.clickable(enabled=enabled,onClick=click),contentAlignment=Alignment.Center){Box(Modifier.size(40.dp,24.dp).background(if(checked)Purple.copy(alpha=if(enabled)1f else .5f)else Border,RoundedCornerShape(24.dp))){Box(Modifier.align(if(checked)Alignment.CenterEnd else Alignment.CenterStart).padding(horizontal=3.dp).size(18.dp).background(Color.White.copy(alpha=if(enabled)1f else .5f),RoundedCornerShape(50)))}}
    }
}
@Composable fun StatPanel(value:String,label:String,color:Color,modifier:Modifier,size:Int) {
    Column(modifier.background(Color(0xFF2A2A2B),RoundedCornerShape(8.dp)).padding(if(size==32)16.dp else 12.dp),horizontalAlignment=Alignment.CenterHorizontally) { Copy(value,size,color,true);Copy(label,if(size==32)11 else 10,Muted) }
}
@Composable fun BoardTile(letter:Char?,mark:Int?,size:androidx.compose.ui.unit.Dp,fontSize:Float,reveal:Boolean,column:Int) {
    val rotation=remember{Animatable(0f)};val scale=remember{Animatable(1f)};var shown by remember(mark,reveal){mutableStateOf(!reveal)}
    LaunchedEffect(reveal,mark) { if(reveal && mark!=null) { shown=false;delay(column*300L);rotation.animateTo(90f,tween(250));shown=true;rotation.snapTo(-90f);rotation.animateTo(0f,tween(250)) } else { shown=true;rotation.snapTo(0f) } }
    LaunchedEffect(letter) { if(letter!=null && mark==null){scale.animateTo(1.1f,tween(50));scale.animateTo(1f,tween(50))} }
    val color=if(shown)mark?.let{markColor(it)} else null
    Box(Modifier.size(size).graphicsLayer{rotationX=rotation.value;scaleX=scale.value;scaleY=scale.value;cameraDistance=8*density}.background(color?:Background).border(2.dp,color?:if(letter==null)Border else Color(0xFF565758)),contentAlignment=Alignment.Center) {Text(letter?.toString()?:"",fontSize=fontSize.sp,fontWeight=FontWeight.Bold)}
}
