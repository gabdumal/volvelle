plugins {
    application
}

dependencies {
    implementation(project(":transport"))
    implementation(project(":service"))
    implementation(libs.coroutines.core)
}

application {
    applicationName = "ludii-service"
    mainClass.set("com.gabdumal.volvelle.app.MainKt")
}
