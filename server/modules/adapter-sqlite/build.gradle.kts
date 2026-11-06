plugins {
    id("app.cash.sqldelight")
}

dependencies {
    implementation(project(":domain"))
    implementation(project(":application"))

    implementation("app.cash.sqldelight:sqlite-driver:2.4.0")
}

sqldelight {
    databases {
        create("VolvelleDatabase") {
            packageName.set("com.gabdumal.volvelle.adapter.sqlite")
            dialect("app.cash.sqldelight:sqlite-3-38-dialect:2.4.0")
        }
    }
}
