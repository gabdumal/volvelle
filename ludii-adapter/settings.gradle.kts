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

rootProject.name = "adapter"

include(":app", ":transport", ":adapter")

project(":app").projectDir = file("modules/app")
project(":transport").projectDir = file("modules/transport")
project(":adapter").projectDir = file("modules/adapter")
