pluginManagement { repositories { google(); mavenCentral(); gradlePluginPortal() } }
dependencyResolutionManagement { repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS); repositories { google(); mavenCentral() } }
rootProject.name = "Word5"
include(":app")
// Deliberately opt-in: excluded from normal/release builds and store artifacts.
if (providers.gradleProperty("word5TestSigner").orNull == "true") include(":test-signer")
