plugins {
    application
}

val ludiiJar = layout.projectDirectory.file("libs/Ludii-1.3.14.jar").asFile
check(ludiiJar.isFile) {
    """
    Ludii dependency not found: ${ludiiJar.absolutePath}

    Restore Ludii-1.3.14.jar under ludii-service/ludii-worker/libs/ before building.
    """.trimIndent()
}

dependencies {
    implementation(libs.lsp4j.jsonrpc)
    implementation(files(ludiiJar))
}

val installedLibraryDirectory = layout.buildDirectory.dir("install/ludii-worker/lib")
val ticTacToeFixture = layout.projectDirectory.file("src/test/resources/games/Tic-Tac-Toe.lud")

tasks.test {
    dependsOn(tasks.named("installDist"))
    inputs.dir(installedLibraryDirectory).withPathSensitivity(org.gradle.api.tasks.PathSensitivity.RELATIVE)
    inputs.file(ticTacToeFixture)
    systemProperty("volvelle.runtime.libraryDirectory", installedLibraryDirectory.get().asFile.absolutePath)
    systemProperty("volvelle.runtime.fixture", ticTacToeFixture.asFile.absolutePath)
}

application {
    applicationName = "ludii-worker"
    mainClass.set("com.gabdumal.volvelle.runtime.MainKt")
}
