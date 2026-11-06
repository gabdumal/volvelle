pluginManagement {
    repositories {
        gradlePluginPortal()
        mavenCentral()
    }
}

dependencyResolutionManagement {
    repositoriesMode.set(RepositoriesMode.FAIL_ON_PROJECT_REPOS)

    repositories {
        mavenCentral()
    }
}

rootProject.name = "server"

include(
    ":domain",
    ":application",
    ":adapter-sqlite",
    ":ludii-protocol",
    ":adapter-ludii",
    ":ludii-worker",
    ":transport-stdio",
    ":app"
)
