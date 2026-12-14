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

rootProject.name = "ludii-service"

include(
    ":transport",
    ":service",
    ":diagnostics",
    ":runtime",
    ":test-fixtures",
)

project(":transport").projectDir = file("modules/transport")
project(":service").projectDir = file("modules/service")
project(":diagnostics").projectDir = file("modules/diagnostics")
project(":runtime").projectDir = file("modules/runtime")
project(":test-fixtures").projectDir = file("modules/test-fixtures")
