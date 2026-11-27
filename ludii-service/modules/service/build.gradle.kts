val ludiiJar =
    layout.projectDirectory
        .file("libs/Ludii-1.3.14.jar")
        .asFile

check(ludiiJar.isFile) {
    """
    Ludii dependency not found:
    ${ludiiJar.absolutePath}

    Expected location:
    modules/service/libs/Ludii-1.3.14.jar

    Restore the project-owned Ludii 1.3.14 JAR before building the service.
    """.trimIndent()
}

dependencies {
    implementation(project(":transport"))
    implementation(libs.lsp4j.jsonrpc)
    implementation(files(ludiiJar))
}
