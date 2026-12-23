const { withAndroidManifest, withMainActivity } = require("@expo/config-plugins");

/**
 * Lets other apps hand data to Activities: opening a .json file ("Open with"), and sharing
 * a file or text to it (from a chat app, say). React Native's Linking only sees VIEW intents,
 * so the main activity rewrites a SEND intent into a VIEW of its file or, for shared text,
 * of a cache file holding the text. The app reads either from Linking.
 */

// Shared files: some apps label .json files as octet-stream
const SEND_TYPES = ["application/json", "application/octet-stream", "text/plain"];

const intentFilters = () => [
  {
    action: [{ $: { "android:name": "android.intent.action.VIEW" } }],
    category: [{ $: { "android:name": "android.intent.category.DEFAULT" } }],
    data: [
      { $: { "android:scheme": "content" } },
      { $: { "android:scheme": "file" } },
      // Only JSON: octet-stream would list the app for every file of unknown type
      { $: { "android:mimeType": "application/json" } },
    ],
  },
  {
    action: [{ $: { "android:name": "android.intent.action.SEND" } }],
    category: [{ $: { "android:name": "android.intent.category.DEFAULT" } }],
    data: SEND_TYPES.map((type) => ({ $: { "android:mimeType": type } })),
  },
];

const KOTLIN_HELPER = `
  // Added by WithIncomingData.js: a shared file or text becomes a VIEW intent, which Linking reads
  private fun viewSharedData(intent: android.content.Intent?) {
    if (intent?.action != android.content.Intent.ACTION_SEND) return
    val stream: android.net.Uri? =
      if (android.os.Build.VERSION.SDK_INT >= 33)
        intent.getParcelableExtra(android.content.Intent.EXTRA_STREAM, android.net.Uri::class.java)
      else @Suppress("DEPRECATION") intent.getParcelableExtra(android.content.Intent.EXTRA_STREAM)
    val uri = stream ?: intent.getStringExtra(android.content.Intent.EXTRA_TEXT)?.let { text ->
      val file = java.io.File(cacheDir, "shared-text.txt")
      file.writeText(text)
      android.net.Uri.fromFile(file)
    } ?: return
    intent.action = android.content.Intent.ACTION_VIEW
    intent.setDataAndType(uri, intent.type)
  }

  override fun onNewIntent(intent: android.content.Intent) {
    viewSharedData(intent)
    super.onNewIntent(intent)
  }
`;

const withIncomingData = (config) => {
  config = withAndroidManifest(config, (config) => {
    const app = config.modResults.manifest.application[0];
    const main = app.activity.find((activity) => activity.$["android:name"] === ".MainActivity");
    main["intent-filter"] = [...(main["intent-filter"] ?? []), ...intentFilters()];
    return config;
  });

  config = withMainActivity(config, (config) => {
    let contents = config.modResults.contents;
    if (contents.includes("viewSharedData")) return config;
    if (contents.includes("override fun onNewIntent")) {
      throw new Error("WithIncomingData: MainActivity already overrides onNewIntent");
    }
    const onCreate = /override fun onCreate\(savedInstanceState: Bundle\?\) \{\n/;
    if (!onCreate.test(contents)) {
      throw new Error("WithIncomingData: MainActivity.onCreate not found");
    }
    contents = contents.replace(onCreate, (match) => `${match}    viewSharedData(intent)\n`);
    contents = contents.replace(/\n}\s*$/, `\n${KOTLIN_HELPER}}\n`);
    config.modResults.contents = contents;
    return config;
  });

  return config;
};

module.exports = withIncomingData;
