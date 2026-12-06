// Opt-in disposable NIP-55 app. Never install alongside a real Amber account.
plugins { id("com.android.application") }
android {
    namespace = "ai.otherstuff.word5.testsigner"
    compileSdk { version = release(37) { minorApiLevel = 2 } }
    defaultConfig { applicationId = "com.greenart7c3.nostrsigner"; minSdk = 26; targetSdk = 36; versionCode = 1; versionName = "fixture" }
}
