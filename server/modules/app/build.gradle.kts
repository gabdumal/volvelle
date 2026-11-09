plugins {
    application
}

dependencies {
    implementation(project(":application"))
    implementation(project(":domain"))
    implementation(project(":transport-jsonrpc"))

    implementation(
        "org.jetbrains.kotlinx:kotlinx-coroutines-core:1.11.0",
    )
}

application {
    mainClass.set("com.gabdumal.volvelle.app.MainKt")
}
