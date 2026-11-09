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
    ":transport-jsonrpc",
    ":app",
)

project(":domain").projectDir = file("modules/domain")
project(":application").projectDir = file("modules/application")
project(":adapter-sqlite").projectDir = file("modules/adapter-sqlite")
project(":adapter-ludii").projectDir = file("modules/adapter-ludii")
project(":ludii-protocol").projectDir = file("modules/ludii-protocol")
project(":ludii-worker").projectDir = file("modules/ludii-worker")
project(":transport-jsonrpc").projectDir = file("modules/transport-jsonrpc")
project(":app").projectDir = file("modules/app")
