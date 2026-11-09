plugins {
    application
}

dependencies {
    implementation(project(":transport"))
    implementation(project(":adapter"))
    implementation(libs.coroutines.core)
}

application {
    applicationName = "ludii-adapter"
    mainClass.set("com.gabdumal.volvelle.app.MainKt")
}
