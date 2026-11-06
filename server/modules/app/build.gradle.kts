plugins {
    application
}

dependencies {
    implementation(project(":application"))
    implementation(project(":adapter-sqlite"))
    implementation(project(":adapter-ludii"))
    implementation(project(":transport-stdio"))

    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-core:1.11.0")
}

application {
    mainClass.set("com.gabdumal.volvelle.app.MainKt")
}
