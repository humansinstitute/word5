package ai.otherstuff.word5

import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.Typeface
import java.io.ByteArrayOutputStream
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext

suspend fun renderRecapCard(recap:YearRecap):ByteArray=withContext(Dispatchers.Default) {
    val bitmap=Bitmap.createBitmap(1200,630,Bitmap.Config.ARGB_8888)
    try {
        val canvas=Canvas(bitmap);val p=Paint(Paint.ANTI_ALIAS_FLAG)
        fun rect(x:Float,y:Float,w:Float,h:Float,color:Int){p.color=color;canvas.drawRect(x,y,x+w,y+h,p)}
        fun text(s:String,x:Float,y:Float,width:Float,size:Float,color:Int=0xFFFFFFFF.toInt(),bold:Boolean=true){p.color=color;p.typeface=Typeface.create("sans-serif",if(bold)Typeface.BOLD else Typeface.NORMAL);p.textSize=size;while(p.measureText(s)>width&&p.textSize>16f)p.textSize-=1f;canvas.drawText(s,x,y,p)}
        rect(0f,0f,1200f,630f,0xFF121213.toInt());rect(0f,0f,12f,630f,0xFF9333EA.toInt())
        text("YOUR YEAR IN WORD5 · 2026",64f,65f,1070f,27f,0xFFC4B5FD.toInt());text(recap.player.name,64f,135f,1070f,46f)
        listOf(recap.common to "most common guesses",recap.almostLost to "almost lost · guess 6",recap.winRate to "win rate").forEachIndexed{i,(value,label)->val x=64f+i*360;rect(x,175f,336f,135f,0xFF25212C.toInt());text(value,x+22,244f,292f,60f,0xFFFB923C.toInt());text(label,x+22,284f,292f,23f,0xFFD4D0DC.toInt(),false)}
        text("YOUR WORD5 TWIN",64f,370f,1070f,23f,0xFFC4B5FD.toInt());text(recap.twin?.name?:"Still waiting for your match",64f,425f,1070f,40f)
        text("One word a day. A year of showing up.",64f,595f,1070f,23f,0xFFC4B5FD.toInt())
        ByteArrayOutputStream().use{bitmap.compress(Bitmap.CompressFormat.PNG,100,it);it.toByteArray()}
    } finally {bitmap.recycle()}
}
