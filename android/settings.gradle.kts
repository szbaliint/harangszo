// Harangszó for Android: the public site in a WebView, plus home-screen widgets fed by the site.
// Built with a pinned Gradle (no wrapper jar in the repo): `gradle -p android assembleRelease` (see .github/workflows/android.yml).
pluginManagement {
    repositories {
        google()
        mavenCentral()
        gradlePluginPortal()
    }
}
dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)
    repositories {
        google()
        mavenCentral()
    }
}
rootProject.name = "Harangszo"
include(":app")
