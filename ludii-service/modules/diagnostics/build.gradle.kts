plugins {
    application
}

val jarOfLudii =
    rootProject.layout.projectDirectory
        .file("modules/service/libs/Ludii-1.3.14.jar")
        .asFile

check(jarOfLudii.isFile) {
    """
    Ludii dependency not found:
    ${jarOfLudii.absolutePath}

    Expected location:
    modules/service/libs/Ludii-1.3.14.jar
    """.trimIndent()
}

application {
    mainClass.set("com.gabdumal.volvelle.diagnostics.ludii.BenchmarkOfLudiiBaselineKt")
}

tasks.named<JavaExec>("run") {
    workingDir(rootProject.projectDir)
}

sourceSets {
    test {
        resources.srcDir(rootProject.file("modules/service/src/test/resources"))
    }
}

dependencies {
    implementation(project(":service"))
    implementation(project(":transport"))
    implementation(libs.lsp4j.jsonrpc)
    implementation(files(jarOfLudii))
    testImplementation(libs.lsp4j.jsonrpc)
}
