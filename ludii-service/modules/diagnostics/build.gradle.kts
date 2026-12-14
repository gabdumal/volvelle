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

dependencies {
    implementation(project(":service"))
    implementation(project(":transport"))
    implementation(files(jarOfLudii))
    testImplementation(libs.lsp4j.jsonrpc)
    testImplementation(project(":test-fixtures"))
}
