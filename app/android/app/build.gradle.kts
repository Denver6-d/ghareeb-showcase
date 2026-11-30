import java.net.URI
import java.util.Base64
import java.util.Properties

plugins {
    id("com.android.application")
    // The Flutter Gradle Plugin must be applied after the Android and Kotlin Gradle plugins.
    id("dev.flutter.flutter-gradle-plugin")
}

// ---------- Release signing (see docs/release.md) ----------
// The upload key is described in android/key.properties: storeFile, storePassword, keyAlias,
// keyPassword. That file and the keystore are git-ignored and never committed. A release build
// without them fails in checkReleaseConfig below: it never falls back to the debug key.
val keystorePropertiesFile: File = rootProject.file("key.properties")
val keystoreProperties = Properties().apply {
    if (keystorePropertiesFile.isFile) keystorePropertiesFile.inputStream().use { load(it) }
}
val signingPropertyNames = listOf("storeFile", "storePassword", "keyAlias", "keyPassword")

/** A --dart-define value. The Flutter tool passes them base64-encoded, comma-separated, in -Pdart-defines. */
fun dartDefine(name: String): String? =
    (findProperty("dart-defines") as String?)
        ?.split(',')
        ?.filter { it.isNotEmpty() }
        ?.map { String(Base64.getDecoder().decode(it), Charsets.UTF_8) }
        ?.lastOrNull { it.startsWith("$name=") }
        ?.substringAfter('=')

fun isHttpsUrl(value: String): Boolean {
    val uri = runCatching { URI(value.trim()) }.getOrNull() ?: return false
    return uri.scheme.equals("https", ignoreCase = true) && !uri.host.isNullOrEmpty()
}

/** Everything that would make a release build unusable or wrongly signed. Never prints a value from key.properties. */
fun releaseConfigProblems(): List<String> {
    val problems = mutableListOf<String>()
    if (!keystorePropertiesFile.isFile) {
        problems += "android/key.properties is missing, so the release cannot be signed with the upload key. " +
            "Create it as described in docs/release.md (release builds never use the debug key)."
    } else {
        for (name in signingPropertyNames) {
            if (keystoreProperties.getProperty(name).isNullOrBlank()) problems += "android/key.properties has no $name."
        }
        val storeFile = keystoreProperties.getProperty("storeFile")
        if (!storeFile.isNullOrBlank() && !file(storeFile).isFile) {
            problems += "The storeFile in android/key.properties is not an existing file. " +
                "Use an absolute path with forward slashes, e.g. C:/Users/<you>/keys/ghareeb-upload.jks."
        }
    }
    val serverUrl = dartDefine("SERVER_URL")
    if (serverUrl == null) {
        problems += "SERVER_URL is missing. Add --dart-define=SERVER_URL=https://ghareeb.example.com"
    } else if (!isHttpsUrl(serverUrl)) {
        problems += "SERVER_URL must be an https:// address in a release build, got \"$serverUrl\"."
    }
    return problems
}

android {
    namespace = "io.github.denver6d.ghareeb"
    compileSdk = flutter.compileSdkVersion
    ndkVersion = flutter.ndkVersion

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    defaultConfig {
        applicationId = "io.github.denver6d.ghareeb"
        // You can update the following values to match your application needs.
        // For more information, see: https://flutter.dev/to/review-gradle-config.
        minSdk = flutter.minSdkVersion
        targetSdk = flutter.targetSdkVersion
        // Uses the version code from pubspec.yaml. When using split APKs, 1000 * ABI_VERSION
        // is added automatically by Flutter. (https://developer.android.com/studio/build/configure-apk-splits#configure-APK-versions)
        // You can force using the value of versionCode by specifying the `-P force-version-code-ignoring-abi=true`
        // flag during build.
        versionCode = flutter.versionCode
        versionName = flutter.versionName
    }

    signingConfigs {
        create("release") {
            keystoreProperties.getProperty("storeFile")?.takeIf { it.isNotBlank() }?.let { storeFile = file(it) }
            storePassword = keystoreProperties.getProperty("storePassword")
            keyAlias = keystoreProperties.getProperty("keyAlias")
            keyPassword = keystoreProperties.getProperty("keyPassword")
        }
    }

    buildTypes {
        release {
            // Always the upload key. Without key.properties the build stops (checkReleaseConfig).
            signingConfig = signingConfigs.getByName("release")
        }
    }
}

// Runs before anything of a release build (and only then): debug and profile builds never need
// key.properties. The problems are worked out when the task is set up and reported when it runs.
val checkReleaseConfig = tasks.register("checkReleaseConfig") {
    group = "verification"
    description = "Checks the upload key (android/key.properties) and SERVER_URL (https) for a release build."
    val problems = releaseConfigProblems()
    doLast {
        if (problems.isNotEmpty()) {
            throw GradleException(
                "This release build cannot go on:\n" + problems.joinToString("\n") { "  - $it" } +
                    "\nSee docs/release.md.",
            )
        }
    }
}
// The same check for both release artifacts: the APK (flutter build apk) and the app bundle for
// Google Play (flutter build appbundle). preReleaseBuild and compileFlutterBuildRelease run for
// both; validateSigningRelease belongs to the APK, signReleaseBundle and bundleRelease to the bundle.
tasks.configureEach {
    if (name in setOf(
            "preReleaseBuild",
            "validateSigningRelease",
            "compileFlutterBuildRelease",
            "signReleaseBundle",
            "bundleRelease",
        )
    ) {
        dependsOn(checkReleaseConfig)
    }
}

kotlin {
    compilerOptions {
        jvmTarget = org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17
    }
}

flutter {
    source = "../.."
}
