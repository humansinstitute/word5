package ai.otherstuff.word5

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp

/** Isolated public fixture: never creates GameModel, signer, upload or relay client. */
class AnniversaryReviewActivity:ComponentActivity(){
    override fun onCreate(savedInstanceState:Bundle?){super.onCreate(savedInstanceState)
        val r=YearRecap(RecapPerson("a".repeat(64),"Birthday Player"),20,16,listOf(1,2,5,5,2,1,4),RecapPerson("b".repeat(64),"Twin Name"),"2025-12-06","2026-12-05","Public test fixture")
        setContent{MaterialTheme(colorScheme=darkColorScheme(primary=Purple,background=Background,surface=Panel)){Box(Modifier.fillMaxSize().background(Background).safeDrawingPadding()){if(intent.hasExtra("window")) {
            val window=intent.getStringExtra("window");val status=when(window){"before"->AnniversaryStatus();"week"->AnniversaryStatus(true,true);else->AnniversaryStatus(true,false)}
            var dismissed by remember{mutableStateOf(false)}
            Column(Modifier.padding(20.dp)){Copy("Server window: $window",20,bold=true);BirthdayBanner(status,dismissed,{},{dismissed=true});if(status.available)WebButton("Your year in Word5"){};Copy("Client clock does not decide availability",12,Muted)}
        } else RecapStory(r,close={finish()},post={_,_,_->android.widget.Toast.makeText(this@AnniversaryReviewActivity,"Fixture confirmation recorded: no upload or post",android.widget.Toast.LENGTH_LONG).show()},initialSlide=intent.getIntExtra("slide",0),fixture=true)}}}
    }
}
