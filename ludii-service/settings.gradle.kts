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

include(":app", ":transport", ":service")

project(":app").projectDir = file("modules/app")
project(":transport").projectDir = file("modules/transport")
project(":service").projectDir = file("modules/service")
