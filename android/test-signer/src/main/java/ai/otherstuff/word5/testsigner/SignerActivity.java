package ai.otherstuff.word5.testsigner;
import android.app.Activity;
import android.os.Bundle;
import android.content.Intent;
import android.widget.*;
import org.json.JSONObject;
/** Actual activity-result transition, no network, secrets or public writes. */
public class SignerActivity extends Activity {
  public static final String OWNER="5be5e9478209674a96e60f1f037f6176540fd001fa1d64694770c56a7709c42c";
  @Override public void onCreate(Bundle state) {
    super.onCreate(state);
    LinearLayout layout=new LinearLayout(this);layout.setOrientation(1);layout.setPadding(30,80,30,30);
    String type=getIntent().getStringExtra("type");
    TextView title=new TextView(this);title.setText("Disposable NIP-55 signer · "+type);layout.addView(title);
    TextView detail=new TextView(this);
    try { JSONObject event=new JSONObject(getIntent().getData().getSchemeSpecificPart());detail.setText("Requested kind "+event.getInt("kind")+"\nAccount "+event.getString("pubkey")); }
    catch(Exception ignored){detail.setText("Disposable identity only");}layout.addView(detail);
    if("get_public_key".equals(type)) {
      Button approve=new Button(this);approve.setText("Connect disposable account");approve.setOnClickListener(v->{setResult(RESULT_OK,new Intent().putExtra("id",getIntent().getStringExtra("id")).putExtra("package",getPackageName()).putExtra("result",OWNER));finish();});layout.addView(approve);
    }
    Button reject=new Button(this);reject.setText("Cancel signer request");reject.setOnClickListener(v->{setResult(RESULT_CANCELED);finish();});layout.addView(reject);
    setContentView(layout);
  }
}
