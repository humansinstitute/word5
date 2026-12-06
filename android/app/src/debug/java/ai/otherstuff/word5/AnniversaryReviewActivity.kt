package ai.otherstuff.word5

import android.os.Bundle
import fr.acinq.secp256k1.Secp256k1
import kotlinx.coroutines.*
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp

/** Isolated fixture with synthetic identity and injected transports; never uses Amber or public writes. */
class AnniversaryReviewActivity:ComponentActivity(){
    override fun onCreate(savedInstanceState:Bundle?){super.onCreate(savedInstanceState)
        val key=ByteArray(32){42}
        fun hex(b:ByteArray)=b.joinToString(""){"%02x".format(it)}
        fun sign(e:Event)=e.copy(id=e.hash(),sig=hex(Secp256k1.signSchnorr(unhex(e.hash()),key,ByteArray(32))))
        val r=YearRecap(RecapPerson(hex(Secp256k1.pubkeyCreate(key).copyOfRange(1,33)),"Birthday Player"),20,16,listOf(1,2,5,5,2,1,4),RecapPerson("b".repeat(64),"Twin Name"),"2025-12-06","2026-12-05","Public test fixture")
        setContent{MaterialTheme(colorScheme=darkColorScheme(primary=Purple,background=Background,surface=Panel)){Box(Modifier.fillMaxSize().background(Background).safeDrawingPadding()){if(intent.hasExtra("window")) {
            val window=intent.getStringExtra("window");val status=when(window){"before"->AnniversaryStatus();"week"->AnniversaryStatus(true,true);else->AnniversaryStatus(true,false)}
            var dismissed by remember{mutableStateOf(false)}
            Column(Modifier.padding(20.dp)){Copy("Server window: $window",20,bold=true);BirthdayBanner(status,dismissed,{},{dismissed=true});if(status.available)WebButton("Your year in Word5"){};Copy("Client clock does not decide availability",12,Muted)}
        } else if(intent.getBooleanExtra("stale",false)){
            val m=remember{GameModel(application).apply{
                javaClass.getDeclaredMethod("setOwner",String::class.java).apply{isAccessible=true}.invoke(this,r.player.pubkey)
                javaClass.getDeclaredMethod("setSyncEnabled",Boolean::class.javaPrimitiveType).apply{isAccessible=true}.invoke(this,false)
                javaClass.getDeclaredMethod("setPublicStatus",String::class.java).apply{isAccessible=true}.invoke(this,"Posted to Nostr · daily result")
            }}
            var attempts by remember{mutableIntStateOf(0)}
            val mode=intent.getStringExtra("failure")?:"relay"
            AnniversaryScreen(m,load={r},initialSlide=6,fixture=true,send={_,recap,text,publication->
                attempts++
                publication.publish(recap,text,{m.owner==recap.player.pubkey},{byteArrayOf(1)},
                    {if(attempts==1&&mode=="upload")error("Fixture upload unavailable");"https://example.com/card.png"},
                    {if(attempts==1&&mode=="amber")error("Amber permission declined (fixture)")
                     if(attempts==1&&mode=="timeout")withTimeout(1){delay(1000)}
                     sign(it)},
                    {if(attempts==1&&mode=="relay")error("No relay confirmed publication (fixture)")
                     if(mode=="cancel")delay(60000)},progress={m.recapPublishing.progress(it)})
            },close={finish()})
        } else RecapStory(r,close={finish()},post={_,_,_->android.widget.Toast.makeText(this@AnniversaryReviewActivity,"Fixture confirmation recorded: no upload or post",android.widget.Toast.LENGTH_LONG).show()},initialSlide=intent.getIntExtra("slide",0),fixture=true)}}}
    }
}
