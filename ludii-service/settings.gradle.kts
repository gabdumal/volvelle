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
    ":sidecar",
    ":simulation-worker",
)

project(":transport").projectDir = file("modules/transport")
project(":service").projectDir = file("modules/service")
project(":diagnostics").projectDir = file("modules/diagnostics")
project(":sidecar").projectDir = file("modules/sidecar")
project(":simulation-worker").projectDir = file("modules/simulation-worker")
