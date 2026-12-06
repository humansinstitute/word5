package ai.otherstuff.word5.testsigner;
import android.content.*;
import android.database.Cursor;
import android.net.Uri;
/** No remembered grants: explicit requests must travel through the real activity bridge. */
public class SignerProvider extends ContentProvider {
  public boolean onCreate(){return true;}
  public Cursor query(Uri uri,String[] projection,String selection,String[] args,String order){return null;}
  public String getType(Uri uri){return null;}
  public Uri insert(Uri uri,ContentValues values){throw new UnsupportedOperationException();}
  public int delete(Uri uri,String selection,String[] args){throw new UnsupportedOperationException();}
  public int update(Uri uri,ContentValues values,String selection,String[] args){throw new UnsupportedOperationException();}
}
